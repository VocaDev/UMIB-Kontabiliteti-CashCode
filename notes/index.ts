// Albanian is the default language. Formal "ju".
export const sq = {
  meta: {
    homeTitle: "Kontix — Kontabiliteti ku AI bën punën rutinë",
    homeDescription:
      "Kontix është sistem kontabiliteti në ueb ku AI bën punën rutinë, që librat t'i mbajë një person i vetëm.",
  },
  common: {
    signIn: "Kyçu",
    language: "Gjuha",
    themeToLight: "Kalo në temën e çelët",
    themeToDark: "Kalo në temën e errët",
    footer: "Kontix · Ndërtuar nga ekipi CashCode",
  },
  modes: {
    accountant: "Jam kontabilist",
    business: "E mbaj vetë biznesin tim",
    accountantHint: "Mbani librat e shumë kompanive, vetëm.",
    businessHint: "Mbani librat e biznesit tuaj, pa punësuar askënd.",
  },
  home: {
    eyebrow: "Kontabilitet në ueb",
    title: "AI bën punën rutinë. Një person mjafton.",
    lead: "Kontix lexon dokumentet, zgjedh kontin dhe TVSH-në, përputh bankën dhe kontrollon muajin. Ju vetëm miratoni.",
    choose: "Si punoni?",
    haveAccount: "Keni llogari?",
    whoTitle: "Për kë është",
    whoLead: "E njëjta bazë e kontabilitetit me hyrje të dyfishtë. Ndryshojnë vetëm ekranet dhe gjuha.",
    accountantTitle: "Kontabilist i pavarur",
    accountantText:
      "Mbani librat e shumë klientëve pa ekip asistentësh. AI përgatit punën rutinë për çdo klient, ju miratoni në grup.",
    accountantPoints: [
      "Të gjithë klientët dhe afatet e tyre në një vend",
      "Konto, regjistrime, debi dhe kredi",
      "Ftoni pronarin të shohë përmbledhjen e kompanisë",
    ],
    businessTitle: "Pronar biznesi",
    businessText:
      "Mbani librat e biznesit tuaj pa qenë kontabilist. AI bën kontabilitetin, ju u përgjigjeni pyetjeve të shkurtra.",
    businessPoints: [
      "Para që hyjnë, para që dalin, kush ju ka borxh, çfarë keni borxh",
      "Përmbledhja e biznesit, e menduar për telefon",
      "Ftoni kontabilistin ta kontrollojë muajin",
    ],
    aiTitle: "Çfarë bën AI",
    aiLead: "AI punon brenda ekraneve. Nuk është chatbot, gjithmonë thotë pse dhe nuk regjistron asgjë vetë.",
    aiItems: [
      { title: "Lexon dokumentet", text: "Faturat dhe kuponat lexohen pa i rishtypur me dorë." },
      { title: "Zgjedh kontin dhe TVSH-në", text: "Me arsyen pse, që ta kontrolloni me një shikim." },
      { title: "Përputh bankën", text: "Lëvizjet e bankës lidhen me faturat që u përkasin." },
      {
        title: "Kontrollon muajin",
        text: "Gjen faturë të dyfishtë, TVSH të gabuar ose NUI që mungon, para deklarimit.",
      },
    ],
    howTitle: "Si funksionon",
    howSteps: [
      { title: "Zgjidhni si punoni", text: "Kontabilist ose pronar biznesi. Mund ta ndryshoni më vonë te cilësimet." },
      { title: "Dërgoni dokumentet", text: "Ngarkoni faturat, kuponat dhe ekstraktin e bankës." },
      { title: "Miratoni", text: "AI përgatit regjistrimet. Ju i kontrolloni dhe i miratoni." },
    ],
    ctaTitle: "Filloni sot",
  },
};

export type Messages = typeof sq;
