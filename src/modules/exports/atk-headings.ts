// The three heading rows of ATK's own Excel templates of the VAT books ("Libri i shitjeve", "Libri i blerjeve"), word
// for word, with the cells it joins. The Excel file Kontix makes has the same layout, so its rows can be put next to
// ATK's. ATK's words, always in Albanian, so they aren't in the translation files.
import type { VatBook } from "./books";

export const ATK_HEADINGS: Record<VatBook, { rows: string[][]; merges: string[] }> = {
  sales: {
    rows: [
      ["Nr.", "Fatura", "", "Blerësi", "", "", "Shitjet e liruara nga TVSH", "", "", "", "", "",
        "Shitjet e tatueshme me normën 18%", "", "", "", "", "", "Shitjet e tatueshme me normën 8%", "", "", "", "",
        "Totali i TVSH-së së llogaritur me 18% dhe 8%"],
      ["", "Data", "Numri i faturës", "Emri i blerësit", "Numri Fiskal i blerësit", "Numri i TVSH-së së blerësit",
        "Shitjet e liruara pa të drejtë kreditimi", "Shitjet e shërbimeve jashtë vendit",
        "Shitjet brenda vendit me ngarkesë të kundërt të TVSH-së", "Shitjet tjera të liruara me të drejtë kreditimi",
        "Totali i shitjeve të liruara me të drejtë kreditimi", "Eksportet", "Shitjet e tatueshme",
        "Nota debitore e lëshuar, nota kreditore e pranuar", "Fatura e borxhit të keq e pranuar",
        "Rregullimet për të rritur TVSH-në", "Blerjet që i nënshtrohen ngarkesës së kundërt",
        "Totali i TVSH-së së llogaritur me normën 18%", "Shitjet e tatueshme",
        "Nota debitore e lëshuar, nota kreditore e pranuar", "Fatura e borxhit të keq e pranuar",
        "Rregullimet për të rritur TVSH-në", "Totali i TVSH-së së llogaritur me normën 8%", ""],
      ["Numri i kutisë në Deklaratën e TVSH-së", "", "", "", "", "", "[9]", "[10a]", "[10b]", "[10c]",
        "[10] = [10a]+[10b]+[10c]", "[11]", "[12]", "[16]", "[20]", "[24]", "[28]", "[K1]", "[14]", "[18]", "[22]",
        "[26]", "[K2]", "[30]"],
    ],
    merges: ["A3:F3", "X1:X2", "B1:C1", "D1:F1", "M1:R1", "S1:W1", "G1:L1", "A1:A2"],
  },
  purchases: {
    rows: [
      ["Nr.", "Fatura", "", "Shitësi", "", "", "Blerjet dhe Importet e liruara dhe me TVSH jo të zbritshme", "", "",
        "", "Blerjet dhe Importet e tatushme me 18%, si dhe rregullimet e zbritjeve", "", "", "", "", "", "", "", "",
        "Blerjet dhe Importet e tatushme me 8%, si dhe rregullimet e zbritjeve", "", "", "", "", "", "", "", "",
        "Totali i TVSH-së së zbritshme me 18% dhe 8%"],
      ["", "Data", "Numri i faturës", "Emri i shitësit", "Numri Fiskal i shitësit", "Numri i TVSH-së së shitësit",
        "Blerjet dhe importet pa TVSH", "Blerjet dhe importet investive pa TVSH",
        "Blerjet dhe importet me TVSH jo të zbritshme", "Blerjet dhe importet investive me TVSH jo të zbritshme",
        "Importet", "Importet investive", "Blerjet vendore", "Blerjet investive vendore",
        "Nota debitore e pranuar, nota kreditore e lëshuar", "Fatura e borxhit të keq e lëshuar",
        "Rregullimet për të ulur TVSH-në për pagesë",
        "E drejta e kreditimit të TVSH-së në lidhje me Ngarkesën e Kundërt", "Totali i TVSH-së së zbritshme me 18%",
        "Importet", "Importet investive", "Blerjet vendore", "Blerjet investive vendore",
        "Blerjet nga fermerët (aplikimi i normës së sheshtë)", "Nota debitore e pranuar, nota kreditore e lëshuar",
        "Fatura e borxhit të keq e lëshuar", "Rregullimet për të ulur TVSH-në për pagesë",
        "Totali i TVSH-së së zbritshme me 8%", ""],
      ["Numri i kutisë në Deklaratën e TVSH-së", "", "", "", "", "", "[31]", "[32]", "[33]", "[34]", "[35]", "[39]",
        "[43]", "[47]", "[53]", "[57]", "[61]", "[65]", "[K1]", "[37]", "[41]", "[45]", "[49]", "[51]", "[55]",
        "[59]", "[63]", "[K2]", "[67]"],
    ],
    merges: ["G1:J1", "K1:S1", "T1:AB1", "AC1:AC2", "A3:F3", "A1:A2", "B1:C1", "D1:F1"],
  },
};
