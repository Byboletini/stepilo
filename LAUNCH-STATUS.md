# Hirlo launch verification

## Independent hosting — 2 December 2026

- The standalone Cloudflare build is deployed to the closed `hirlo-production` Worker. It has its own migrated D1 database and private R2 bucket. The public domain still points to the existing service.
- Hirlo has an isolated WorkOS project. A real staging email code opened a protected local workspace through Hirlo's callback. Sign-out revoked access. The new WorkOS Production environment is connected to the closed Worker through a Cloudflare secret. WorkOS accepted the configured callback and displayed the production sign-in page. The full production sign-in still needs to be exercised through a protected HTTPS address.
- Cloudflare's 15-minute health check wrote a verified record in the production D1 database on 2 December 2026 at 04:00 UTC. Automated job search, sending and checkout are still gated. The GitHub deployment credential is scoped to the `hirlo-production` Worker and expires in one year.
- Miku AS's live Stripe account can accept payments. Both products, all four prices and the customer portal exist. The live account showed zero active tax registrations and no enabled Hirlo webhook. Keep checkout gated until the applicable tax setup and signed production webhook are verified. The earlier Stripe test payment and cancellation remain sandbox evidence.
- The local HTTP application test passed with the exact synthetic PDF, a durable receipt and duplicate prevention after restart. The built SmartRecruiters actor passed its synthetic form checks. Real unattended delivery across launch markets remains unverified.
- All 57 local checks passed. Live read checks also imported 12 NAV matches for a synthetic profile using experimental access, and public employer feeds returned current vacancies. These reads do not certify unrestricted commercial job-feed access or actual employer submissions.

## Pilot verification — 25 November 2026

## Release decision

The application is suitable for a controlled pilot. A paid public launch promising unattended applications across all eight target markets is **not yet verified**. Public adverts in a country are not proof of a working application connector in that country.

## Implemented and checked

- Existing email login, explicit account linking and operator-only support access retain the original owner's workspace. Automated WorkOS SDK/session and cross-account tests pass; the configured hosted identity environment is still staging.
- Basis is USD 14.99 with 10 confirmed submissions per monthly window; Pro is USD 24.99 with 50 confirmed submissions. Roles are limited to 3 and 10 respectively. Billing remains disabled until live merchant, tax, webhook and price configuration has been verified.
- Local CV reading and factual application templates require no OpenAI API key or AI credits.
- Direct submission preparation and sending enforce subscription access, including a final check before dispatch. Expired users retain their data.
- Duplicate checks use complete job-specific history rather than the latest 100 records. A manual report remains distinct from an employer-confirmed receipt; either prevents another automatic submission. Uncertain delivery is never automatically retried.
- Actual dispatch attempts count against the daily limit even when a provider rejects them. Unknown mandatory answers and legal choices remain queued for review.
- A durable due queue contains explicit enabled mandates. Paused and not-yet-due users do not consume the dispatch batch. Conditional leases protect overlapping ticks and reactivation. The scheduler visits up to 50 due profiles per bounded invocation and retains due backlog. Activation also requires APPLICATION_SCHEDULE_ENABLED after the linked cloud schedule has actually been enabled and verified; until then the UI explicitly says planning is unavailable.
- Candidate scans use 250-record keyset pages, filter expiry before paging, and persist their position. Unchanged blocked decisions survive midnight and do not repeatedly hide older eligible jobs. Unsupported automatic portals do not consume the application-preparation allowance.
- New browser sessions have a durable per-period budget of 12 for Basis and 60 for Pro, including ambiguous creation attempts. Each session is limited to five minutes. Closing a session does not replenish the budget; rejected budget requests do not generate extra PDFs.
- SmartRecruiters verifies employer, numeric posting and publication UUID before opening. Same-origin navigation to another employer or posting cannot authorize autofill or an account action. Observed open-shadow fields support factual names, email confirmation, hiring message and the actual resume attachment. The autocomplete/parser and profile-photo uploads are not mistaken for the resume. City, phone country code, screening answers and consent are not guessed.

## Eight-market evidence

Public anonymous listing/detail reads confirmed adverts in Switzerland, Germany, England, USA, China, France, Dubai and Singapore. England evidence excludes Scotland; Dubai evidence excludes other UAE cities. Controlled shadow-form fixtures use those verified publication identities. No personal data was entered into these real employer forms, no real CV was uploaded and no application was submitted during this validation.

The unattended runner implements the public Recruitee adapter. Real unattended sending is disabled by default behind APPLICATION_SENDING_ENABLED; only draft mode can be activated while that flag is absent or false. The checked eight-market registry primarily uses SmartRecruiters. Its multi-step screening, location/phone controls, consent and final receipt still need a complete connector and authorized end-to-end validation. The new factual autofill is not a certification of unattended SmartRecruiters submission.

## Remaining launch gates

1. Complete and validate the SmartRecruiters multi-step application path, with a provider test vacancy or explicitly authorized named real application; maintain fail-closed behavior for new questions, legal terms and challenges. Verify representative supported portals in each launch market.
2. Complete production email-auth configuration and live new-member, two-account isolation, session renewal and logout checks. Staging tests do not prove production readiness.
3. Configure and validate live Stripe prices, webhook, customer portal, tax and cancellation/refund handling under the intended Miku AS account before enabling paid checkout. No new paid service or charge was activated during this work.
4. Verify the independent Cloudflare cron through a persisted health heartbeat, then separately complete the supported-provider and operational execution checks. The old hourly ChatGPT application task stays paused because repeated automatic safety reviews rejected the live writer. Do not resume it or use the new scheduler to bypass that rejection. Health mode performs no application processing. All production execution/sending flags remain false; deployment alone does not activate customer applications.
5. Measure real provider/hosting usage against the cost assumptions before increasing limits. Login cookies can expire; persistent, verified portal connections and account-creation onboarding remain deferred requirements.

## Scope and handling

Keep the project separate from byboletini.com. Back up source only to the private Byboletini/stepilo repository. Never commit real keys, tokens, candidate documents, `.env` values or private runtime records. Do not opt the existing owner or any member into applications by deployment. Do not infer work rights, sponsorship, relocation, salary or new legal consent.

The country-specific portal onboarding requirement is retained in AUTOMATION.md and is explicitly deferred by the owner.

## Owned synthetic HTTP application test — 25 November 2026

The owner chose an owned test vacancy with no real CV. `tests/owned-application-fixture.mjs` runs a loopback-only receiver, five fixed test scenarios and an isolated SQLite/blob workspace. It uses the unchanged application agent, quick-apply, PDF packet, saved-answer and submission modules. A test-only fetch transport sends the Recruitee-shaped requests to the owned HTTP receiver; all other network destinations are blocked. Production credentials, bindings and release flags are not loaded or changed. Live source discovery is outside this test.

`npm run test:owned-application` checks actual multipart HTTP delivery, the exact generated PDF bytes, stored receipt, repeated ticks, restart deduplication, new required consent, rejection consuming the daily attempt, ambiguous acknowledgement without retry, expired access, strict synthetic input and same-origin control actions. This is stronger than a mocked POST response but is not a live Recruitee/SmartRecruiters certification, TLS test or real employer submission. The remaining external-provider and production launch gates above still apply.

## Expanded discovery and source-access audit — 25 November 2026

Implemented Personio XML and Teamtailor RSS plus durable Recruitee XML discovery; five new verified company boards expand the registry from24 to29 and listing systems from five to seven. The live public-feed check found278 raw records and259 normalisable specific vacancies; explicit locations included China6 and Singapore15. UAE evidence from Crimson was Abu Dhabi, not Dubai. These are source records before personal matching, not a promise of259 relevant jobs per member. Earlier source observations retain their original audit dates; five new checks have a separate incremental timestamp.

Jooble's read-only listing adapter, pagination, cache, hard100-requests/day/key UTC budget and credential-safe failures are implemented and tested with synthetic responses. It remains disabled until country-specific keys, regional endpoints and usage permissions are verified. No key or paid data entitlement was provisioned. Reed, USAJOBS, Careerjet, Adzuna and restricted government/partner sources are disclosed as pending requirements, not active feeds. France Travail, Job-Room and Bundesagentur access differ materially from the owner's supplied checklist; see README primary sources. No general Workday feed or universal automatic application connector is claimed.

This increases discovery coverage. The production authentication, billing, schedule and real multi-step submission gates above are unchanged. Country-specific portal account onboarding remains deferred as requested.


## Employer discovery, public explanation and annual prices — 25 November 2026

Implemented profile/country/sector directory discovery, real corporate career-link traversal, public JobPosting and paginated Teamtailor RSS ingestion, shared daily snapshots, durable frontiers, owner-scoped matching and status. Real code-level GET checks discovered20Swedish banks and20German hospitals on the first directory pages; the research keyset verified all26Swedish banks in two pages. The app crawler read60Swedbank vacancies and18GrantThornton vacancies, plus one structured German health-employer advert; these are public inventories before personal matching. Some German sites were rate-limited, TLS-unavailable or required further integration. No exhaustive country or universal portal support is claimed.

The anonymous root page now explains the product, four-step setup/search/CV/application flow, Sweden-finance and Germany-nursing examples, costs/limits and FAQs. Signed-in root still opens the original workspace; /about remains publicly accessible to review the explanation. All new copy is translated for the six existing languages. Monthly and annual pricing show exact yearly totals at40%off with finite monthly quota renewal. Exact prices/annual access/calendar boundaries and UI are tested without real Stripe requests.

The existing authentication, tax/payment, live submission and paused application-task launch gates remain. Do not enable real sending or paid checkout as part of this source/discovery release.

## Delivery allowance and independent scheduler — 25 November 2026

The owner approved confirmed-receipt quotas. Drafts and rejected attempts consume no success allowance; pending/unknown submissions reserve capacity with no automatic timeout/retry. The existing owned HTTP suite now verifies this settlement together with exact PDF bytes, rejection, ambiguity and restart deduplication. Browser delivery polls for delayed receipts without another click. Temporary quota/access/provider failures are eligible for later-day reconsideration rather than permanent profile-only suppression.

A thin standalone Cloudflare scheduler and HMAC-authenticated application callback are implemented and tested. Health mode processes no profiles, CVs, drafts or applications. It verifies signed communication and returns aggregate diagnostics; strict payload, freshness, replay, size and explicit execution gates apply. The public scheduler HTTP route cannot execute jobs. Admins can inspect runtime status without running applications. Real submission and machine execution remain disabled pending actual provider and operational verification.

The existing hourly ChatGPT task remains paused. Its history confirms repeated safety-review rejection, so resuming it alone is not a reliable product scheduler. A fresh published-writer call was likewise rejected; no alternative dispatch path was used. The new machine scheduler must be provisioned, connected and proved in health mode first. No security challenge or employer authentication has been bypassed. SmartRecruiters direct API requires employer/partner authorization, and its later screening/consent/receipt flow remains unverified; public posting access is insufficient.


## Hosted health-only scheduler verification — 26 November 2026

The separate Workers Free scheduler is deployed under the owner-approved Cloudflare account with cron */5 * * * *, workers.dev disabled, no custom domains and no paid upgrade. Production observation found that Workers does not support fetch redirect:error. The caller now uses redirect:manual and fails on redirects without forwarding either secret. Its fixed callback also requires the supported Sites service-access header as well as its independent HMAC. Both credentials are stored as service secrets, never source. The isolated contract test covers the exact header and refuses redirected/duplicate requests without a second call.

A real cron invocation persisted a health heartbeat at 2026-11-26T11:05:20.168Z (12:05 Europe/Oslo). This was not the earlier manual connectivity probe. Aggregate readback confirmed zero enrolled mandates, queued profiles, pending deliveries and confirmed deliveries; schedule, machine execution and sending gates remain false. This proves the health-only connection, not real application processing or employer delivery. The old hourly ChatGPT task stays paused and the separate daily source task remains active.


## Stripe catalog and sandbox lifecycle — 26 November 2026

The dedicated Stepilo Basis/Pro products, four monthly/yearly prices and customer-portal configuration now exist under the intended live Miku AS account, with no live customer, subscription or charge created. Owner-authorized sandbox tests verified exact inclusive totals, simulated Norwegian tax, actual hosted Checkout payment with a fictional customer/test card, plan/cadence choices and period-end cancellation. The observed flexible-billing cancel_at response exposed and fixed an app renewal-status defect; signed real-SDK fixtures and annual billing tests pass. Live price/portal IDs are stored separately from source in Sites configuration.

Live server credentials, signature-verified public webhook delivery, live tax and production customer entitlement/renewal/cancellation delivery remain incomplete. Paid checkout stays disabled. Production WorkOS configuration/new-account/isolation checks and actual supported ATS submission verification remain launch gates. This release is not a paid worldwide unattended-application launch sign-off.


## Bounded background queue and synthetic SmartRecruiters flow — 27 November 2026

Added an operator-only queue for at most three explicitly named, reviewed application packets. It is separate from the general member mandates and broad dispatcher. Exact employer/posting/publication, profile and saved document bytes are immutable. Expiry, revocation, changed profile and prior sent/uncertain history prevent dispatch. The UI separates confirmed employer receipt, unknown outcome and blocked questions; the application list and detail label use portal receipts as well as API receipts.

Synthetic tests exercised the real queue through three complete multi-step shadow-DOM applications, actual generated PDF bytes, documented sponsorship answers, persisted receipts, confirmed-only allowance and a subsequent non-repeating tick. Separate failure tests cover tenant changes on the same origin, altered documents/contact, required custom fields, terms, challenges, cancellation and uncertain delivery. No real candidate data or external provider calls are used in these tests. Local UI review checked maximum selection, explicit approval, queue and cancellation.

A real SmartRecruiters application and the hosted approved-mode cron still require verification. This implementation does not claim universal unattended portal coverage, production email login or paid launch readiness. The prior broad flag activation was rejected by native automatic review and rolled back. This source is not permission to bypass that decision; the new queue is a materially narrower operator-only, immutable named-packet proposal.
