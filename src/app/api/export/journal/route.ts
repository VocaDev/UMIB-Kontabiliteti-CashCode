import { exportJournal } from "@/modules/exports/routes";

// GET ?period=YYYY-MM: the journal of one month as CSV (#125).
export const GET = exportJournal;
