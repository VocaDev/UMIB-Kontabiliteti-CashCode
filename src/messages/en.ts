import type { Messages } from "./sq";

export const en: Messages = {
  meta: {
    homeTitle: "Kontix — Accounting where AI does the routine work",
    homeDescription:
      "Kontix is a web accounting system where AI does the routine work, so one person can keep the books.",
  },
  common: {
    signIn: "Sign in",
    language: "Language",
    themeToLight: "Switch to light theme",
    themeToDark: "Switch to dark theme",
    footer: "Kontix · Built by team CashCode",
  },
  modes: {
    accountant: "I'm an accountant",
    business: "I run my own business",
    accountantHint: "Keep the books of many companies, on your own.",
    businessHint: "Keep your own books, without hiring anyone.",
  },
  home: {
    eyebrow: "Web accounting",
    title: "AI does the routine work. One person is enough.",
    lead: "Kontix reads your documents, picks the account and VAT, matches the bank and checks the month. You only approve.",
    choose: "How do you work?",
    haveAccount: "Already have an account?",
    whoTitle: "Who it is for",
    whoLead: "The same real double-entry books underneath. Only the screens and the language differ.",
    accountantTitle: "Freelance accountant",
    accountantText:
      "Keep the books of many clients without a team of assistants. AI prepares the routine work for every client, and you approve in bulk.",
    accountantPoints: [
      "All clients and their deadlines in one place",
      "Accounts, entries, debit and credit",
      "Invite the owner to see their company summary",
    ],
    businessTitle: "Business owner",
    businessText:
      "Keep your own books without being an accountant. AI does the accounting, and you answer short questions.",
    businessPoints: [
      "Money in, money out, who owes you, what you owe",
      "A business summary designed for your phone",
      "Invite an accountant to check the month",
    ],
    aiTitle: "What the AI does",
    aiLead: "AI works inside the screens. It is never a chatbot, always says why, and never posts by itself.",
    aiItems: [
      { title: "Reads documents", text: "Invoices and receipts are read, with no retyping." },
      { title: "Picks the account and VAT", text: "With the reason why, so you can check it at a glance." },
      { title: "Matches the bank", text: "Bank lines are linked to the invoices they belong to." },
      {
        title: "Checks the month",
        text: "Finds a duplicate invoice, a wrong VAT rate or a missing NUI before filing.",
      },
    ],
    howTitle: "How it works",
    howSteps: [
      { title: "Choose how you work", text: "Accountant or business owner. You can change it later in the settings." },
      { title: "Send your documents", text: "Upload invoices, receipts and the bank statement." },
      { title: "Approve", text: "AI prepares the entries. You check them and approve." },
    ],
    ctaTitle: "Start today",
  },
};
