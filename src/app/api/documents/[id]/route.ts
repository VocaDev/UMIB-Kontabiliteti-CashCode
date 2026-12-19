import { documentFile } from "@/modules/documents/file";

// GET: a document's file, for the side-by-side view of Për miratim (#181).
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return documentFile((await params).id);
}
