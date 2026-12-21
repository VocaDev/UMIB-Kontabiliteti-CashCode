import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { API_URL, APP_URL, DB_PORT, MAIL_URL, ROLE_EMAILS } from "./environment";

const SUPABASE_CLI = process.env.SUPABASE_CLI ?? "supabase";
const EXCLUDED_SERVICES = "studio,realtime,imgproxy,postgres-meta,edge-runtime,logflare,vector,supavisor";
const LOCAL_PORTS = [3300, 55320, 55321, 55322, 55323, 55324, 55327, 55329];

function run(command: string, args: string[], label: string, input?: string): string {
  const result = spawnSync(command, args, { encoding: "utf8", input, windowsHide: true, timeout: 240_000 });
  // CLI output can contain local API keys. Keep it in memory.
  if (result.error || result.status !== 0) {
    const reason = (result.error as NodeJS.ErrnoException | undefined)?.code ?? result.status ?? result.signal;
    throw new Error(`${label} failed (${reason}). Check Docker, the pinned Supabase CLI and the E2E ports.`);
  }
  return result.stdout;
}

function requireFreePort(port: number) {
  return new Promise<void>((resolve, reject) => {
    const server = createServer();
    server.on("error", () => reject(new Error(`E2E port ${port} is in use. Stop the process using this port first.`)));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve()));
  });
}

async function waitFor(url: string) {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const ready = await fetch(url, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);
    if (ready) return;
    await delay(250);
  }
  throw new Error(`The local E2E service at ${url} did not become healthy.`);
}

async function seedRoles(apiKey: string, project: string) {
  const password = randomBytes(24).toString("base64url");
  const admin = createClient(API_URL, apiKey, { auth: { persistSession: false, autoRefreshToken: false } });
  for (const [role, email] of Object.entries(ROLE_EMAILS)) {
    const { error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { full_name: `E2E ${role}`, account_type: role === "accountant" ? "accountant" : "business" },
    });
    if (error) throw new Error(`Could not provision local E2E role: ${role} (${error.code ?? error.status}).`);
  }
  run("docker", ["exec", "-i", `supabase_db_${project}`, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1"],
    "Seeding local role memberships", `
      insert into public.company_members (company_id, user_id, role)
      select c.id, u.id, fixture.role
      from (values ('${ROLE_EMAILS.companyAdmin}', 'admin'), ('${ROLE_EMAILS.accountant}', 'accountant'),
                   ('${ROLE_EMAILS.owner}', 'owner')) as fixture(email, role)
      join auth.users u on u.email = fixture.email
      join public.companies c on c.nui = '300123456';
      update public.profiles set is_platform_admin = true
      where id = (select id from auth.users where email = '${ROLE_EMAILS.platformAdmin}');
    `);
  process.env.KONTIX_E2E_ROLE_PASSWORD = password;
}

export default async function setup() {
  run("docker", ["info", "--format", "{{.ServerVersion}}"], "Connecting to Docker");
  run(SUPABASE_CLI, ["--version"], "Finding the Supabase CLI (set SUPABASE_CLI to its executable if needed)");
  await Promise.all(LOCAL_PORTS.map(requireFreePort));

  const root = await mkdtemp(join(tmpdir(), "kontix-e2e-"));
  const project = `kontix_e2e_${randomBytes(6).toString("hex")}`;
  const supabase = (args: string[], label: string) => run(SUPABASE_CLI, ["--workdir", root, ...args], label);
  let started = false;
  let app: ReturnType<typeof spawn> | undefined;
  async function cleanup() {
    app?.kill();
    if (started) supabase(["stop", "--no-backup"], "Stopping the isolated Supabase project");
    await rm(root, { recursive: true, force: true });
  }

  try {
    const target = join(root, "supabase");
    await mkdir(target);
    await cp("supabase/migrations", join(target, "migrations"), { recursive: true });
    await cp("supabase/seed.sql", join(target, "seed.sql"));
    await cp("supabase/templates", join(target, "templates"), { recursive: true });
    const config = (await readFile("supabase/config.toml", "utf8"))
      .replace(/^project_id\s*=.*$/m, `project_id = "${project}"`)
      .replace(/\b5432([0-9])\b/g, "5532$1")
      .replace(/(localhost|127\.0\.0\.1):3000/g, "$1:3300");
    await writeFile(join(target, "config.toml"), config);

    started = true;
    supabase(["start", "-x", EXCLUDED_SERVICES], "Starting the isolated Supabase project");
    const status = JSON.parse(supabase(["status", "-o", "json"], "Reading isolated Supabase configuration"));
    const db = new URL(status.DB_URL);
    if (status.API_URL !== API_URL || db.hostname !== "127.0.0.1" || db.port !== DB_PORT) {
      throw new Error("Refusing to reset a database outside the isolated loopback stack.");
    }
    supabase(["db", "reset", "--local"], "Resetting and seeding the isolated database");
    await waitFor(`${MAIL_URL}/api/v1/messages`);
    const publicKey = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
    const adminKey = status.SERVICE_ROLE_KEY ?? status.SECRET_KEY;
    if (!publicKey || !adminKey) throw new Error("Local Supabase did not provide API keys.");
    await seedRoles(adminKey, project);
    process.env.KONTIX_E2E_PUBLISHABLE_KEY = publicKey;
    // e2e/worker.ts does what the AI and import jobs would do, in this database (CI starts no Python service).
    process.env.KONTIX_E2E_DB_CONTAINER = `supabase_db_${project}`;

    const env: NodeJS.ProcessEnv = {
      ...process.env, NEXT_PUBLIC_SUPABASE_URL: API_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publicKey,
      NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_SENTRY_DSN: "", SENTRY_DSN: "",
    };
    delete env.KONTIX_E2E_ROLE_PASSWORD;
    const next = join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
    const build = spawnSync(process.execPath, [next, "build"], { env, stdio: "inherit", timeout: 180_000 });
    if (build.error || build.status !== 0) throw new Error("Building the local E2E app failed.");
    app = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", "3300"], { env, stdio: "ignore" });
    app.on("error", () => { /* The health probe reports startup failure. */ });
    await waitFor(`${APP_URL}/api/health`);
    return cleanup;
  } catch (error) {
    await cleanup().catch(() => console.error("Could not clean up the isolated E2E stack."));
    throw error;
  }
}
