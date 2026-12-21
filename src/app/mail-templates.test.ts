import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The auth mails (#247): Supabase refuses to start when a file of config.toml is missing, and a mail with a second
// button, a picture or somebody's name is worse than the plain one it replaces.
const root = join(__dirname, "../..");
const folder = join(root, "supabase/templates");
const read = (path: string) => readFileSync(path, "utf8");

it("has every file that config.toml names, and the same subjects in the note for the dashboard", () => {
  const config = read(join(root, "supabase/config.toml")).replace(/^\s*#.*$/gm, "");
  const note = read(join(root, "notes/mail-templates.md"));
  const paths = [...config.matchAll(/content_path = "\.\/supabase\/templates\/(\w+\.html)"/g)].map(([, name]) => name);
  expect(paths.toSorted()).toEqual(["confirmation.html", "email_change.html", "invite.html", "recovery.html"]);
  for (const name of paths) expect(existsSync(join(folder, name)), name).toBe(true);
  for (const [, subject] of config.matchAll(/^subject = '(.*)'/gm)) expect(note).toContain(subject);
});

describe.each(readdirSync(folder))("%s", (name) => {
  const html = read(join(folder, name));
  it("has one button, no picture and no name from the sender", () => {
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).not.toMatch(/<img|url\(|full_name|<script/i);
  });
  it("speaks both languages", () => {
    expect(html).toMatch(/shtypni butonin/i);
    expect(html).toMatch(/press the button/i);
    expect(html.match(/\{\{ if /g)?.length ?? 0).toBe(html.match(/\{\{ end \}\}/g)?.length ?? 0);
  });
});
