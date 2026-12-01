# Publiser Hirlo fra GitHub

Åpne Hirlos private repository `Byboletini/stepilo` og velg **Actions → Publiser Hirlo til testmiljø → Run workflow**. Velg `main`, og kryss av for publisering for å oppdatere Cloudflare. Uten avkryssingen bygger og tester GitHub koden. Jobben kjører også testene på pull requests.

## Første oppsett

Opprett D1-databasen `hirlo-staging` i den godkjente Cloudflare-kontoen til Miku AS. I **Settings → Secrets and variables → Actions** legger du til kildeverdiene fra Cloudflare som følger.

| Navn i GitHub | Type | Verdi |
|---|---|---|
| `HIRLO_CLOUDFLARE_ACCOUNT_ID` | Variabel | ID for Cloudflare-kontoen til Miku AS |
| `HIRLO_STAGING_DATABASE_ID` | Variabel | ID for den dedikerte D1-databasen `hirlo-staging` |
| `HIRLO_CLOUDFLARE_API_TOKEN` | Hemmelighet | Cloudflare-token begrenset til den valgte kontoen med tilgang til å publisere Workers og oppdatere D1 |

Publiseringsjobben kjører databasemigreringene og oppdaterer bare `hirlo-staging`. Cloudflare oppgir testadressen i den ferdige GitHub-jobben. Besøk forsiden og sjekk at innloggingssiden lastes. Testmiljøet har separat database og e-postinnlogging, betaling og søknadsutsending er deaktivert.

## Før hirlo.work flyttes

Kjør `npm run build:hirlo -- --production --local` for å klargjøre en pakke med fiktiv database. Den skriver `dist/server/wrangler.hirlo-production.json` med `hirlo.work` som innloggingsadresse og egen binding for private dokumenter. En pakke for den ekte produksjonsdatabasen bygges med `--production` og `HIRLO_PRODUCTION_DATABASE_ID` satt. Pakken har ingen offentlig rute. Verifiser innlogging, betaling og utsending i produksjonsmiljøet før aktivering.

1. Sikre en fullstendig kopi av databasen og de private dokumentene fra Sites. En lastet side i databasemenyen viser bare et utsnitt. Behold konto-ID-er, tilgangsgrenser og krypteringsinnstillinger i gjenopprettingen. Sammenlign antall rader per tabell og sjekksummer for dokumentene, og prøv å åpne et eget testdokument etter gjenoppretting.
2. Fjern den kontoomfattende D1-tilgangen fra GitHub-nøkkelen til testmiljøet før det opprettes en produksjonsdatabase i samme konto. Bruk egen autorisasjon for databasemigreringer. Klargjør `hirlo-production` som egen D1-database og `hirlo-production-documents` som privat R2-lagring. Kontroller at testmiljøet bruker sin egen database.
3. Verifiser pålogging med den nye WorkOS-produksjonsklienten. Knytt nye identiteter til eksisterende konto-ID-er med en verifisert kobling. En e-postadresse som er skrevet inn i profilen gir aldri tilgang til en eksisterende konto.
4. Kontroller Stripe og planleggeren mot den nye driften. Flytt domenet først etter at innlogging, gjenoppretting og tilbakeføring er prøvd. Behold den gamle driften som returpunkt under overgangen.
