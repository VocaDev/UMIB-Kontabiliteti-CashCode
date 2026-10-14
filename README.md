# CashCode — Sistemi i Kontabilitetit

Projekt grupor për lëndën **Kontabiliteti në IT & ERP**, UMIB, semestri i 5-të (2026/27).

> **Ideja e projektit dhe teknologjia:** vendosen në Sprint 1.

## Ekipi

| Roli | Emri |
|---|---|
| TeamLead | Gentian Voca ([@VocaDev](https://github.com/VocaDev)) |
| Anëtar | Albert |
| Anëtar | Edonik |
| Anëtar | Albatrit |
| Anëtar | Arianit |
| Anëtar | Leart |
| Asistenti i lëndës | Lorent |

## Tabela e punës

[GitHub Project](https://github.com/users/VocaDev/projects/3). Sprintet dhe afatet ende nuk janë caktuar.

Kolonat: **Backlog → Për t'u bërë → Në punë → Në shqyrtim → Kryer**

## Rregullat

1. **Asnjë push në `main`.** Çdo ndryshim hyn vetëm me Pull Request (PR).
2. **Çdo PR e shqyrton dhe e bashkon TeamLead-i.**
3. **Asnjë punë pa issue.** Një issue = një degë = një PR, me `Closes #12` në përshkrimin e PR-së.
4. **Emri i degës:** `feat/12-fatura-e-shitjes`, `fix/31-tvsh` (me shkronja të vogla, pa ë/ç).
5. **Commit-et shkruhen anglisht:** `feat(sales): add VAT to invoice (#12)`.
6. **Kodi shkruhet anglisht, ndërfaqja shqip.**
7. **Mos e prek modulin e tjetrit** pa folur me të.
8. **`.env` dhe sekretet nuk hyjnë kurrë në repo.**
9. **AI lejohet, por autori je ti.** Duhet ta kuptosh çdo rresht, sepse Lorenti mund të pyesë. Agjenti yt duhet ta ndjekë [AGENTS.md](AGENTS.md). Nëse nuk e lexon vetë (p.sh. Claude Code), thuaji: "lexo AGENTS.md".
10. **Vendimet shkruhen në issue**, jo vetëm në grup.

## Hapat e punës

```bash
git checkout main
git pull
git checkout -b feat/12-fatura-e-shitjes
# punon dhe bën commit
git push -u origin feat/12-fatura-e-shitjes
```

Pastaj hap PR-në në GitHub dhe kaloje kartën në "Në shqyrtim".
