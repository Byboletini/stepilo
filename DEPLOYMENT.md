# Publiser Hirlo fra GitHub

Åpne Hirlos private repository `Byboletini/stepilo` og velg **Actions → Publiser Hirlo til testmiljø → Run workflow**. Velg `main`, og kryss av for publisering for å oppdatere Cloudflare. Uten avkryssingen bygger og tester GitHub koden. Jobben kjører også testene på pull requests.

## Første oppsett

Opprett D1-databasen `hirlo-staging` i den godkjente Cloudflare-kontoen til Miku AS. I **Settings → Secrets and variables → Actions** legger du til kildeverdiene fra Cloudflare som følger.

| Navn i GitHub | Type | Verdi |
|---|---|---|
| `HIRLO_CLOUDFLARE_ACCOUNT_ID` | Variabel | ID for Cloudflare-kontoen til Miku AS |
| `HIRLO_STAGING_DATABASE_ID` | Variabel | ID for den dedikerte D1-databasen `hirlo-staging` |
| `HIRLO_CLOUDFLARE_API_TOKEN` | Hemmelighet | Redaktørtilgang til bare Cloudflare-arbeideren `hirlo-staging` |

Publiseringsjobben oppdaterer bare `hirlo-staging`. Databasemigreringer kjøres med egen autorisasjon når skjemaet endres. Cloudflare oppgir testadressen i den ferdige GitHub-jobben. Testmiljøet har separat database. E-postinnlogging, betaling og søknadsutsending er deaktivert.

## Selvstendig produksjonsmiljø

Det nye miljøet starter med tom brukerbase. Bruk en egen `hirlo-production` Worker, D1-databasen `hirlo-production` og den private R2-bøtten `hirlo-production-documents` i den godkjente Cloudflare-kontoen. Fjern kontoomfattende D1-tilgang fra testmiljøets GitHub-nøkkel før produksjonsdatabasen opprettes. De to publiseringsjobbene trenger redaktørtilgang til hver sin Worker.

Kjør migreringene i `drizzle` i rekkefølge på den nye databasen. Jobben **Publiser Hirlo-produksjonsbygget** bruker `HIRLO_PRODUCTION_DATABASE_ID`, `HIRLO_PRODUCTION_API_TOKEN` og `HIRLO_CLOUDFLARE_ACCOUNT_ID` fra det private GitHub-repoet. Uten avkryssingen for publisering bygger den med en fiktiv database. Jobben laster opp en Worker-versjon uten å endre ruter.

Sett `HIRLO_PRODUCTION_ORIGIN` til den dedikerte Cloudflare-adressen under testing. Bruk den samme adressen i WorkOS. Den endelige adressen er `https://hirlo.work`. Arbeideren må ha egne verdier for `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, `WORKOS_ISSUER`, `WORKOS_COOKIE_PASSWORD` og `CREDENTIAL_ENCRYPTION_KEY`. Aktiver `WORKOS_AUTH_ENABLED` etter at disse er konfigurert. Opprett første administratorkonto med den verifiserte Miku AS-eierens e-post og bind `APP_ADMIN_USER_ID` og `APP_ADMIN_EMAIL` til den kontoen.

Produksjonsbygget definerer Cloudflare-kjøring hvert kvarter og daglig kl. 03.07 UTC. Versjonspublisering og tidsplanen lagres separat. Bruk `wrangler triggers deploy` med `dist/server/wrangler.hirlo-production.json` etter at den lukkede versjonen er publisert. Kontroller tidsstempelet i **Drift og automatikk**. Sett `HIRLO_SCHEDULED_SEARCH_ENABLED=true` når kildene er verifisert. Da oppdateres medlemmenes stillinger etter lagrede søkevalg, og verdenskatalogen oppdateres daglig.

Verifiser Stripe Checkout og signerte webhooks i Miku AS sitt testmiljø. Bruk fire priser for Basis og Pro, månedlig og årlig. Bruk et eget OpenAI-prosjekt for Hirlo dersom Miku AS skal dekke AI-kostnadene. Appen kan også bruke medlemmenes egne nøkler. CV-import uten AI kan testes separat.

## Gratis brukertest

Den publiserte pilotens registrering er på `https://hirlo-production.kushtrim-peci.workers.dev/register`. Domenet `hirlo.work` bruker en midlertidig 302-videresending hos Spaceship. Behold pilotadressen som `HIRLO_PRODUCTION_ORIGIN` og i WorkOS under testen. Bruk den dedikerte produksjonskonfigurasjonen ved publisering.

La `BILLING_ENABLED` og `BILLING_PUBLIC_WEBHOOK` være avslått under piloten. `HIRLO_COMPLIMENTARY_EMAIL` settes privat på arbeideren. Ved bekreftet WorkOS-innlogging lagrer Hirlo betalingsunntaket på brukerens konto-ID. Kontoen beholder gratis tilgang når ordinær betaling aktiveres. Administrator krever både `APP_ADMIN_EMAIL` og `APP_ADMIN_USER_ID` fra riktig WorkOS-miljø. Sett `APP_OPERATOR_USER_ID` til samme verifiserbare konto for operatørfunksjonene.
