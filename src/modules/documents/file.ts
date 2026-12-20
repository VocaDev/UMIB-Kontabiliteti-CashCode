// GET /api/documents/<id> (#181): the file of a document, served from this site so the side-by-side
// view can show a photo under the app's CSP (img-src 'self'). Read as the user: row security on
// documents and on the storage bucket decides, so another company's document is simply "not found".
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { unstable_rethrow } from "next/navigation";
import { createClient } from "../../lib/supabase/server";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function documentFile(documentId: string, { client = createClient } = {}): Promise<Response> {
  if (!ID.test(documentId)) return new Response(null, { status: 404 });
  try {
    const db = await client();
    const { data: user } = await db.auth.getUser();
    if (!user.user) return new Response(null, { status: 401 });
    const { data: doc, error } = await db.from("documents").select("id, company_id, mime_type").eq("id", documentId).maybeSingle();
    if (error || !doc) return new Response(null, { status: 404 });
    const file = await db.storage.from("documents").download(`${doc.company_id}/${doc.id}`);
    if (file.error || !file.data) return new Response(null, { status: 404 });
    return new Response(file.data, {
      headers: {
        // The type the upload check stored (images and PDF only), never the browser's guess.
        "Content-Type": doc.mime_type,
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    unstable_rethrow(error);
    console.error("Could not read the document file", typeof error === "object" && error && "code" in error ? error.code : undefined);
    return new Response(null, { status: 500 });
  }
}
