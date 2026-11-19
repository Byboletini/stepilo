# Stepilo source backup

Captured on 2026-11-19 from the existing ChatGPT Sites source repository.

- Project: Stepilo (formerly GetHired / Jobelai)
- Site ID: `appgprj_6af3a11b9bf48191b7a2d2b49b9a48d7`
- Published URL: https://gethired-jobbagent.kushtrim-peci.chatgpt.site
- Latest saved Sites version at capture: 28
- Source branch: `main`
- Original source commit: `a723d76bfe0e24d0573a4d330539df311293840c`
- Original tracked source: 289 files, 3,661,164 bytes

The original backup is preserved in GitHub commit `b5af8cfa4e5c8ebec65e10ce2f3859f5c9f738f2`. At that baseline, all 289 source files are byte-for-byte identical to the original Sites commit; `SOURCE_MANIFEST.sha256` records their SHA-256 hashes. Later commits contain separately tested application fixes. The baseline added only this `backup/` directory; pre-backup Sites Git history was not imported.

## Included

- React/TypeScript frontend, pages, components, styles, translations and public assets.
- Cloudflare Worker backend, authentication and 31 `app/api/` route handlers, plus the MCP route.
- AI writing and generation, CV import, job search/matching, source adapters, browser/portal automation and submission logic.
- D1/Drizzle database schema and seven SQL migrations, migration metadata and R2 binding configuration.
- Existing payment integration source, dependency manifests and lockfile, build/install scripts, tests, licenses and project documentation.
- The original `.openai/hosting.json` Site ID, D1/R2 bindings and MCP capability declaration.
- The original `.env.example` and a separate template and metadata listing the four runtime variables registered in Sites (revision 3), with all runtime values omitted.

## Secrets and live data

No real API keys, tokens, private keys, `.env` files with real values, database rows or private uploaded documents are part of this backup. The tracked code was checked for common credential formats and literal credential assignments; the six matches were reviewed and are synthetic test fixtures only. Registered runtime secrets are not readable from the Sites configuration API and are not copied.

This is a source/configuration backup. Live D1 records, encrypted user/service credentials and R2 document contents remain in their existing services and are not exported into Git. To restore outside the existing Site, securely provide runtime secrets and separately arrange any required live-data migration.

## Restore and verify

Use the original root README, AUTOMATION.md, BILLING.md and package scripts for setup. To check the original snapshot, check out GitHub commit `b5af8cfa4e5c8ebec65e10ce2f3859f5c9f738f2` separately and run `shasum -a 256 -c backup/SOURCE_MANIFEST.sha256` there. The manifest describes the original backup, rather than subsequent application fixes. This backup does not change production code, deployment, domain, access policy or live database state. It is separate from byboletini.com.
