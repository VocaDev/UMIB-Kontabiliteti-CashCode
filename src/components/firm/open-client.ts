// The client the freelance accountant has open, as the server pages need it.
import { CLIENTS, COMPANY } from "@/components/shell/mock-data";
import { readClientId } from "@/components/shell/server";
import { booksCompanyOf } from "@/lib/demo";

/** The open client, and the seed company whose books it shows. */
export async function readOpenClient() {
  const id = await readClientId();
  return { client: CLIENTS.find((c) => c.id === id) ?? COMPANY, companyId: booksCompanyOf(id) };
}
