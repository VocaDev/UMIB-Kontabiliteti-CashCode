export const APP_URL = "http://127.0.0.1:3300";
export const API_URL = "http://127.0.0.1:55321";
export const MAIL_URL = "http://127.0.0.1:55324";
export const DB_PORT = "55322";

/** Today in Kosovo, as the app dates its documents. The UTC date is a day behind after midnight here. */
export const kosovoToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Belgrade" }).format(new Date());

export const ROLE_EMAILS = {
  companyAdmin: "company-admin@kontix.test",
  accountant: "accountant@kontix.test",
  owner: "owner@kontix.test",
  platformAdmin: "platform-admin@kontix.test",
} as const;
