# Propozimi i UI/UX për Prototipin Kontix (CashCode)

**Autori:** Edoniki  
**Detyra:** Issue #32 (Pjesë e #27)

---

## 1. Përmbledhje e Ndryshimeve të Bëra në `index.html`

Në këtë propozim janë bërë përmirësime me fokus te **kontrasti, aksesueshmëria, lexueshmëria e të dhënave financiare dhe mikronderveprimet (transitions & hovers)** në të tre modalitetet e përdoruesve (*Zyrë Kontabiliteti*, *Kontabilist i Kompanisë*, dhe *Pronar*).

### A. Përmirësimet Visuale dhe të Kontrastit (Light & Dark Theme)
- **Kontrasti në Dark Mode:** Janë përmirësuar ngjyrat e teksteve me rol dytësor (`--ink-3` nga `#8D9097` në `#9BA0A8`) dhe linjat ndarëse, duke siguruar që numrat dhe kodi i kontove të jenë lehtësisht të lexueshëm.
- **Ngjyrat e Alertit/Statusit:** Statuset si "Pa dorëzuar" apo vonesat janë përshtatur me ngjyra më pak agresive por me kontrast më të lartë (`#F87171` për gabime/vonesa dhe `#FBBF24` për paralajmërime) për t'u përshtatur më mirë me standardet moderne të UI/UX.
- **Hierarkia Visuale te Kartat ditor/Dashboard:** Kartat kryesore (`.dl`, `.box`, `.chartbox`, `.tw`) kanë marrë hije subtele (`box-shadow: 0 1px 3px rgba(0,0,0,0.03)`), duke i ndarë më qartë nga sfondi i faqes.

### B. Ndërfaqja e Navigimit dhe Sidebar-it
- **Kategoritë e Menysë (`.grp`):** Grupet në menynë anësore janë bërë me shkronja kapitale (UPPERCASE) me `letter-spacing: 0.04em`, duke lehtësuar ndarjen vizuale midis modulit të Zyrës dhe Klientit të Hapur.
- **Inspektimi i Badges:** Badges me numra te menya anësore tani kanë një prapavijë të lehtë me `border-radius: 10px` që pikon qartë numrin e detyrave pa marrë vëmendjen kryesore.
- **Butoni i Fiksimit (Pin):** Mikronderveprimi gjatë kalimit me maus mbi elementet e menysë dhe kërkimit është bërë me `transition: 0.12s` për përvojë më rrjedhëse (smooth).

### C. Forma dhe Inputet Kontabël
- **Ndërfaqja e Formave (Forms & Inputs):** Janë rritur lartësitë e butonave dhe inputeve (`height: 34px`) me rreze më të butë këndore (`border-radius: 6px`) për t'u klikuar më lehtë në ekrane me prekje.
- **Fokusimi (Focus States):** `:focus-visible` ka marrë offset prej `2px` për t'u dalluar qartë gjatë navigimit me tastierë.
- **Modali Pop-up (Dialogs):** Dritaret pezull (`.ov`) tani përdorin efekti `backdrop-filter: blur(2px)`, duke e përqendruar vëmendjen e përdoruesit plotësisht mbi veprimin e radhës (si plotesimi i arsyes për vulosjen e muajit).

---

## 2. Ide dhe Propozime UI/UX për të Ardhmen (Që nuk janë ndërtuar ende)

Gjatë shqyrtimit të prototipit në të tre modalitetet, vërehen disa mundësi shtesë për zhvillim që do të përmirësonin drastikisht përvojën e përdoruesve:

### A. Për Modalitetin "Zyrë Kontabiliteti" (Firm Mode)
1. **Filtra Dinamikë te Klientët:** Shtimi i mundësisë për filtrim sipas përgjegjësit të klientit (p.sh. vetëm klientët e Genti V. ose Arta K.) me një menu zbritëse (dropdown) me 1-kliko.
2. **Karta Përmbledhëse për Statuse:** Një mini-widget në krye të faqes që tregon se sa %, për shembull, e totalit të deklaratave të TVSH-së për të gjithë klientët janë dorëzuar në ATK.

### B. Për Modalitetin "Kontabilist i Kompanisë" & "Pronar" (Single & Owner Mode)
1. **Drag-and-Drop te Upload e Dokumenteve:** Përmirësimi i zonës së ngarkimit të faturave me mundësi parapamjeje (thumbnail preview) për foto/PDF para se të dërgohen te kontabilisti.
2. **Grafikë Interaktivë për Pronarin:** Grafiku i fitimit në `V.own` të bëhet me opsion ndërrimi (Të ardhurat vs Shpenzimet vs Fitimi Neto) dhe me "hover tooltip" që tregon vlerat e saktë në euro kur kalon mausi mbi secilin muaj.
3. **Quick Action Floating Bar:** Një buton lundrues (Floating Action Button) në cepin e poshtëm të djathtë për krijimin e shpejtë të një fature të re ose ngarkimin e një dokumenti pa pasur nevojë të shkohet në menynë kryesore.