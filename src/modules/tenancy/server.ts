import "server-only";

// The server half of the module's public API (#340). index.ts has the constants and the schemas, which the
// forms load in the browser too; what reads cookies or the database is here, so it never ends up in a client
// component: importing this file from one fails the build.
export {
  getBusinessSession,
  getFirmWorkload,
  resolveCompany,
  type CompanyContext,
  type FirmWorkload,
} from "./queries";
