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

Produksjonsflytting må bevare databasen, private dokumenter, konto-ID-ene og nødvendige krypteringsinnstillinger. Kontroller gjenoppretting, e-postinnlogging, Stripe og planleggeren på den nye driften før domenet pekes om. Eksisterende kontoer som bruker ChatGPT må ha en bekreftet e-postkobling, slik at de beholder dataene sine. Hold tidligere drift tilgjengelig frem til gjenoppretting og en reverserbar domeneflytting er verifisert.
