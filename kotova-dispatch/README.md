# Kotova Dispatch – Päivittäisen työnjohdon minidemo

Selaimessa toimiva minidemo kotisiivousyrityksen päivittäiseen työnjohtoon ja poikkeustilanteiden hallintaan.

- **Demolinkki:** [Lisää Vercel-osoite tähän] (ei vaadi kirjautumista)
- **Lähdekoodi:** [Lisää GitHub-osoite tähän]

## Ratkaistu ongelma

Kotisiivousyrityksen arjessa työnjohdon suurin pullonkaula ovat äkilliset poikkeustilanteet, kuten siivoojan sairastuminen tai aikataulujen venyminen. Tällöin vapautuvat keikat on sijoitettava uudelleen huomioiden kovat rajoitteet (lemmikkiallergiat, auton tarve, päällekkäisyydet) sekä käytännön tekijät (siirtymäajat alueiden välillä, avainten nouto toimistolta ja asiakkaalle ilmoittaminen aikataulumuutoksista).

## Toteutetut työnkulut ja keskeiset valinnat

1. **Reaaliaikainen sääntövalidointi (`src/scheduler.ts`):**
   - Erottaa **kovat esteet** (sairausloma, kissa-/koira-allergia, auton puute, päällekkäiset vuorot) ja **pehmeät varoitukset** (alle 30 min siirtymäaika eri alueelle, avaimen nouto toimistolta tiukalla välillä, työntekijän myöhästyminen).
2. **Poikkeustilanteiden hallinta ja automaattinen uudelleensijoittelu:**
   - Työntekijän sairastuminen on päiväkohtaista (`Ma–Pe`), jolloin sairausloma vapauttaa vain kyseisen päivän vuorot.
   - _Ehdota jakoa_ -toiminto etsii peruuttavalla haulla (backtracking) laillisen ja alueellisesti järkevän vuorojaon, joka minimoi varoitukset ja tasaa työkuormaa.
3. **Aikataulumuutokset ja asiakasviestinnän varmistus:**
   - Avoimia vuoroja voi siirtää joko kellonajan mukaan tai toiselle arkipäivälle.
   - Järjestelmä kokoaa muutetut vuorot julkaisemattomien muutosten listalle valmiilla asiakasviestipohjalla ja estää muutosten julkaisemisen ennen kuin asiakkaalle ilmoittaminen on kuitattu.

## Kokeiltavat skenaariot demossa

- **Sairastapaus ja optimointi:** Merkitse maanantaina työntekijä _Sairastuneeksi_ ja klikkaa **Ehdota jakoa** → tarkastele ehdotuksia ja hyväksy sijoitukset.
- **Kovat rajoitteet:** Tarkastele avoimen keikan kortilta _Näytä estetyt tekijät_, miksi allergia- tai autovaatimus estää tietyn tekijän valinnan.
- **Kellonajan/päivän siirto ja asiakaskuittaus:** Muuta avoimen keikan kellonaikaa tai siirrä se toiselle päivälle → kopioi valmis viestipohja asiakkaalle ja vahvista muutos _Tallenna ja julkaise muutokset_ -painikkeella.

## Teknologiat ja arkkitehtuuri

- **React + TypeScript + Vite + Tailwind CSS**
- Liiketoimintalogiikka ja validointisäännöt on eristetty käyttöliittymästä puhtaiksi funktioiksi (`src/scheduler.ts`), jotta sääntöjä on helppo testata yksikkötesteillä (**Vitest**).
- Sovellus toimii täysin selaimessa kuvitteellisella testiaineistolla (`src/mockData.ts`) ilman ulkoisia rajapintoja tai tietokantaa.

## Testaus

Yksikkötestit (`src/scheduler.test.ts`) kattavat aikojen muotoilun, kovat esteet, siirtymäaika- ja avainvaroitukset, kaupunkivyöhykepisteytyksen sekä uudelleenjärjestelyn laillisuuden.

```bash
npm install
npm run dev      # Käynnistää kehityspalvelimen (http://localhost:5173)
npx vitest run   # Ajaa yksikkötestit
npm run build    # Tarkistaa tyypit ja rakentaa tuotantoversion

```

## Rajaukset ja jatkokehitysideat

- **Ei pysyvää tallennusta:** Demoversiossa muutokset elävät selaimen tilassa (Palauta alkutilaan nollaa tilanteen). Tuotantoversiossa tila kytkettäisiin taustajärjestelmään ja asiakasviestit lähetettäisiin suoraan tekstiviesti-/sähköpostirajapinnan kautta.

- **Reittiaikojen tarkkuus:** Siirtymäajat perustuvat nyt kiinteään 30 minuutin puskuriin ja kaupunkivyöhykkeisiin dynaamisen karttareitityksen sijaan.

- **Työaikalainsäädäntö ja työehtosopimukset (TES):** Demo valvoo päivän sisäisiä päällekkäisyyksiä ja siirtymäaikoja, mutta ei vielä estä enimmäistyöajan ylittymistä (esim. yli 8–10 h työpäivät tai 37,5–40 h viikkotunnit) tai laske vuorojen välisiä lakisääteisiä lepoaikoja. Tuotantoversiossa nämä lisättäisiin koviksi tai pehmeiksi säännöiksi validateAssignment-funktioon.

- **Skaalautuvuus isommille tiimeille (heuristiikat):** Nykyinen backtracking-algoritmi toimii salamannopeasti pienen tiimin (3–8 tekijää, 5–15 keikkaa/päivä) mittakaavassa. Jos tiimissä olisi 50 siivoojaa ja 150 keikkaa päivässä, täydellinen peruuttava haku korvattaisiin esimerkiksi rajoitetulla syvyyshaulla tai paikallisella haulla (esim. simulated annealing / constraint solver), jotta vasteaika pysyy alle 100 millisekunnissa.

- **Hallintanäkymä (Admin / CRUD):** Demossa käytetään kiinteää testiaineistoa (`src/mockData.ts`). Tuotantoversiossa sovellukseen lisättäisiin erillinen ylläpitonäkymä uusien siivouskeikkojen, toistuvien sopimusvuorojen ja työntekijäprofiilien (allergiat, ajoneuvotiedot, kotialueet) lisäämistä ja hallintaa varten.

- **Tarkempi myöhästymisen hallinta (`availableFromHour`):** Demossa myöhästyminen on mallinnettu kiinteänä varoituksena (`+30 min`). Jatkokehityksessä työnjohtaja voisi syöttää arvioidun saapumisajan, jolloin validointimoottori estäisi automaattisesti vain ennen saapumisaikaa alkavat aamuvuorot ja optimointi ehdottaisi niille sijaista tai aloituksen siirtoa.

- **Laajempi aikaväli ja toistuvat kuukausisopimukset:** Demossa näkymä on rajattu yhteen työviikkoon (`Ma–Pe`). Tuotantoversiossa aikajänne laajennettaisiin kuukausi- ja kalenterinäkymään, jolloin toistuvat kotisiivousvuorot (esim. joka toinen viikko tai kerran kuukaudessa) generoituisivat automaattisesti ja viikkotuntien tasaus sekä lomasuunnittelu ulottuisivat pidemmälle ajanjaksolle.

- **Kattavampi testiautomaatio (UI-integraatio ja E2E):** Yksikkötestit (`Vitest`) kattavat nyt keskeisen validointi- ja optimointilogiikan. Tuotantokäytössä testipatteristoa laajennettaisiin React-komponenttien integraatiotesteillä (esim. React Testing Library) sekä end-to-end-testeillä (esim. Playwright), jotka varmistavat kriittiset käyttäjäpolut (sairastuminen → ehdotusten hyväksyntä → asiakaskuittaus ja julkaisu) suoraan selaimessa.
