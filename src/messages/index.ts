import { en } from "./en";
import { sq, type Messages } from "./sq";

export type Lang = "sq" | "en";
export const messages: Record<Lang, Messages> = { sq, en };
export type { Messages };
