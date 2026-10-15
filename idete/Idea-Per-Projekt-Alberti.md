# Ideja për projektin: CashCode për bizneset e vogla

**Autori:** _[Albert Begu]_

## Për kë është

Për **pronarët e bizneseve të vogla në Kosovë**: dyqane, kafiteri, sallone, punëtori, freelancerë. Këto biznese kanë zakonisht 1 deri në 10 punëtorë dhe nuk kanë kontabilist të brendshëm.

Përdoruesi i dytë është **kontabilisti i jashtëm**, i cili mban librat për disa biznese të tilla njëkohësisht.

## Çfarë problemi zgjidh

- Shënimet mbahen në fletore, në Excel ose në kokë. Faturat grumbullohen në një qese dhe i dorëzohen kontabilistit në fund të muajit.
- Pronari nuk e di sa fitim ka realisht deri sa të mbyllet muaji.
- Paratë personale dhe ato të biznesit përzihen.
- TVSH-ja llogaritet me dorë, prandaj ka rrezik gabimesh, vonesash dhe gjobash.
- Kontabilisti humb orë të tëra duke rishkruar të dhënat nga letra.

## Si e zgjidh

**CashCode** është një aplikacion ueb i thjeshtë, që punon mirë edhe në telefon. Me të:

- pronari regjistron çdo hyrje dhe dalje parash për pak sekonda;
- e lidh transaksionin me foton e faturës;
- sistemi e kategorizon transaksionin dhe e llogarit TVSH-në (18% / 8%) automatikisht;
- në çdo moment shihet gjendja e biznesit: sa ka hyrë, sa ka dalë dhe sa ka mbetur.

Në fund të muajit, kontabilisti nuk merr më një qese me letra, por një raport të gatshëm.

## Përdoruesit dhe rolet

| Roli | Çfarë mund të bëjë |
|------|--------------------|
| **Pronari** | Regjistron transaksione, sheh panelin dhe raportet, fton kontabilistin |
| **Kontabilisti** | Sheh dhe korrigjon transaksionet, eksporton raportet |
| **Punëtori** (opsional) | Regjistron vetëm shitjet ditore |

## Funksionalitetet kryesore (versioni i parë)

1. **Regjistrimi i transaksioneve:** hyrje ose dalje, shuma, data, kategoria, mënyra e pagesës (cash ose bankë) dhe shënim.
2. **Ngarkimi i faturës:** foto ose PDF, e lidhur me transaksionin.
3. **Kategoritë:** të gatshme (qiraja, rryma, furnizimi, pagat...) dhe mundësi për të krijuar të reja.
4. **Llogaritja automatike e TVSH-së** për çdo transaksion dhe për muajin.
5. **Paneli (dashboard):** të hyrat, shpenzimet, fitimi dhe gjendja e arkës për muajin aktual.
6. **Raportet** mujore dhe vjetore, me eksport në PDF ose Excel për kontabilistin.
7. **Llogaritë dhe rolet:** hyrje me email dhe fjalëkalim, me qasje sipas rolit.

## Më vonë (nëse ka kohë)

- Kujtesa për afatet e deklarimit të tatimeve
- Ndjekja e borxheve dhe e faturave të papaguara
- Leximi automatik i faturës nga fotoja (OCR)
- Një kontabilist që menaxhon shumë biznese nga një llogari
- Grafikë që krahasojnë muajt me njëri-tjetrin

## Një skenar i shkurtër

Agroni ka një market të vogël. Në mbrëmje, për dy minuta, e shënon shitjen e ditës dhe e fotografon faturën e furnitorit. Të shtunën sheh në panel se shpenzimet për rrymë janë rritur 30% krahasuar me muajin e kaluar. Në fund të muajit, kontabilistja e tij hap CashCode, i gjen të gjitha transaksionet me faturat bashkë dhe e eksporton raportin. Kështu e përgatit deklaratën për një orë, në vend të një dite.

## Pse ka vlerë

- **Kursen kohë** si për pronarin, ashtu edhe për kontabilistin.
- **Ul gabimet** te TVSH-ja dhe te deklaratat.
- **Pronari vendos me të dhëna**, jo me hamendje.
- **Është realist për një semestër:** bazën e përbëjnë regjistrimet, raportet dhe rolet, dhe mund të zgjerohet hap pas hapi.

## Qasja

Ndërfaqja është në shqip, e thjeshtë dhe e përshtatur për telefon. Synimi është që edhe dikush pa njohuri kontabiliteti ta përdorë pa trajnim.
