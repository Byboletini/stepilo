# Stepilo

Stepilo is a job-seeking workspace with email and ChatGPT sign-in, built with React, TypeScript, Vinext and a Cloudflare Worker. D1 stores private, owner-scoped records. The public landing page explains the current pilot; billing and production application sending remain disabled. See LAUNCH-STATUS.md for current release gates. Older version notes below describe the product's development history.

## Employer discovery and annual subscriptions (2026-11-25)

- Saved target countries and role families select employer-directory queries. Public employer websites lead to observed career links, supported ATS feeds and structured JobPosting adverts. Results use the existing country checks, personal matching and deduplication.
- Public crawls are shared and cached; private matches stay owner scoped. Robots rules, public HTTPS/DNS checks, rate limits, bounded reads and durable queues apply. Large directories continue across rounds; this is not exhaustive daily coverage of every company. See AUTOMATION.md.
- The public landing page includes the workflow, finance/Sweden and nursing/Germany examples, six-language FAQs and clear pilot limitations.
- Monthly Basis/Pro prices remain $14.99/$24.99. Annual prices are $107.93/$179.93, rounded to cents after a 40% reduction against twelve monthly payments. Annual subscribers retain finite monthly quotas of 10/50 confirmed submissions. No live charges were enabled. See BILLING.md for assumptions and activation gates.

## Implemented

- Structured profile and job preferences, protected per authenticated user.
- CV creation from scratch, live preview, editable experience and education.
- Print/PDF export and Word-compatible HTML `.doc` export. PDF uses the browser print dialog; Word export is not a native `.docx` file.
- Manually saved job adverts, local search, editable application drafts.
- Approval stores a snapshot of the saved profile and exact application text. Editing resets approval. Approval does not mean submission.
- Export and deletion of workspace records.
- Server-only OpenAI text generation routes with bounded inputs, daily usage limit, and explicit errors when credentials are missing. AI output is proposed for review, never silently adopted.

## Search and application generation (v0.2)

- NAV feed ingestion, incremental cursor/ETag handling, bounded batches, deduplication and removal of inactive records.
- A three-day initial update window, then incremental updates. The candidate pool is bounded to the latest 3,000 cached active headers; this is not a complete archive of all active NAV jobs.
- Rule-based matching of roles, locations and requested workplace/employment filters, with visible reasons. No fabricated match probability.
- Verify NAV status again before opening a matched job for application drafting.
- Opt-in monitoring and opt-in automatic application drafts, at most two new drafts per profile per run and 30 AI requests per profile per day. Existing drafts are never regenerated automatically. All applications remain unsent.
- User-supplied OpenAI key connection through the signed-in app. Keys are checked with OpenAI and stored using AES-GCM with a server-side secret and owner ID as authenticated additional data. No plaintext key is returned, exported or logged.
- Tone selection, requirement/evidence mapping, unresolved questions, explicit review and profile snapshots.
- Private Site MCP tools `refresh_jobs` and `job_search_status` for connected visitors, plus a dedicated authenticated REST updater for unattended execution. See AUTOMATION.md. Hosting access must remain owner-private. Scheduling is linked through Sites after hosted writer verification.

## Writing and geography (v0.3)

- Field-level AI proposals for CV headlines, experience, education, skills, rewriting, shortening, proofreading, translation and application-form questions, with Norwegian/English output and tone selection. Proposals are reviewed before insertion, and insertion is blocked if the original text changed during generation.
- Additional application questions/answers are stored in the same owner-scoped application snapshot and included in text download. No automatic delivery is introduced.
- Structured country, Norwegian county/municipality and approximate radius preferences. Radius uses municipality reference points rather than addresses or driving distance. Unknown or ambiguous municipalities are excluded from a radius match.
- Geographic reference data: Kartverket Administrative units API, fetched 2026-11-11 from `https://ws.geonorge.no/kommuneinfo/v1/fylkerkommuner`. The compact snapshot in `lib/norway-geography.json` contains 357 municipality records with county IDs and EPSG:4258 reference points. Refresh it from the same source after administrative boundary changes.
- FINN/LinkedIn external searches seeded with role and location, manual advert import, source labels and canonical-URL deduplication. These are **not automatic FINN/LinkedIn feeds**. NAV alone supplies the unattended search.
- FINN's normal API only grants access to ads owned/managed by the client; broad discovery requires a separate arrangement. LinkedIn's documented Talent Solutions APIs require approval and are not an open job-search feed. No scraping, portal credentials, or undisclosed third-party providers were added.

## In-app applications and alerts (v0.4)

- Server-side, Unicode-capable PDF generation for an application-specific CV and letter. Private R2 document vault, protected previews and reuse of uploaded PDF/PNG/JPEG attachments.
- Recruitee Careers API adapter: discover actual questions, collect explicit answers, prepare an immutable application package, verify its hash and the current form, and submit only on a same-origin authenticated approval request. A 201 response with candidate reference records a provider-confirmed receipt. Timeouts/ambiguous responses retain a submission lock and are never replayed automatically. Unknown required fields, required location selection, auth requirements and unsupported form types block sending explicitly.
- Recruitee's announced Careers token requirement applies from 10 February 2027. `RECRUITEE_TOKENS` is an optional server-side JSON map from tenant host to an employer-authorized token; this is not universal access to employer accounts.
- Optional Browserbase portal browser: a separate 15-minute browser session per application, embedded interactive live view, user-controlled login/final submission, explicit consent before contact/letter/CV autofill, and no automatic acceptance of terms or invented answers. The autofill helper fills recognized visible fields on the original approved origin only, skips password forms, leaves existing values intact, and never clicks Submit. Standard session recording, logs, automatic CAPTCHA handling and stealth features are disabled. Keep-alive requires a provider plan supporting it.
- The site operator alone connects Browserbase under Settings. `APP_OPERATOR_USER_ID` identifies that operator; the shared service key is encrypted in `service_credentials` and never returned. CDP URLs are encrypted per visitor. Live view URLs are short-lived bearer access and are returned only to the owning visitor, never included in workspace export. No Browserbase key has been connected by the developer; live portal sessions remain unverified until the operator connects their account.
- Manual completion in the portal is recorded as `reported` (confirmed by the user), separate from an API provider receipt. No generic success-page heuristic is used to fabricate a confirmed submission.
- Persistent match inbox and opt-in Web Push, delivered by the existing unattended NAV writer. Alerts are deduplicated by owner and source job ID. VAPID keys are server-side runtime configuration; messages are encrypted using RFC 8291 and signed using RFC 8292. Push endpoints are restricted to recognized browser push providers. The service worker caches no private data. Push delivery to an actual user device requires that visitor to opt in.
- Browser support is a domain allowlist (Webcruiter, Jobbnorge, Recruitee, Teamtailor, ReachMee, Greenhouse, Lever, Workday, Workable, SmartRecruiters, Ashby and EasyCruit), not a claim of successful end-to-end testing for every provider. Custom domains and unsupported fields need additional adapters.

### Validation of this release

`node tests/core.mjs`, `node tests/submissions.mjs`, `node tests/portal.mjs`, `npx tsc --noEmit`, a read-only live NAV probe and visual inspection of one-page and multi-page PDFs. Submission and Browserbase tests use synthetic candidates and simulated provider/transport responses; no application has been sent to a real employer. The portal test executes the actual autofill code against a synthetic DOM and verifies that unknown answers and consent are left untouched. Hosted visitor login, a live provider receipt and device push delivery remain separate checks.

## Remaining integrations

The user must connect their real OpenAI key in the app before live generation can be verified. NAV public experimental access is used for this private pilot; a registered consumer token is required before broader launch. FINN vacancies are not included in this feed. FINN and LinkedIn adverts can be added manually; automated access to those sources remains unconnected. Universal application automation is not implemented. Direct Recruitee submission has bounded form coverage; Browserbase must be connected before portal sessions can be used. Subscriptions and email notifications remain unimplemented.

## Configuration

Runtime secrets belong in the hosting service, never in source or client code. See `.env.example` for names only. `OPENAI_API_KEY` is server-only. `OPENAI_MODEL` can select a supported model. Do not put keys in chat, screenshots or ordinary logs. CREDENTIAL_ENCRYPTION_KEY is a stable secret in the hosting environment. Do not rotate it without re-encrypting stored user keys. Users connect their own existing OpenAI keys in the private app; the checkbox and save action explicitly authorize storage and API usage.

## Validation

- `npx tsc --noEmit`
- `node tests/core.mjs` exercises actual API handlers against in-memory SQLite with test-only auth and environment boundaries. It checks authentication, owner isolation, cross-origin protection, input validation, approval snapshots and reset, missing credentials and deletion. It also checks new writing actions, saved additional answers, geography, legacy profile compatibility and source deduplication. It makes no provider calls.
- Build via the Sites build helper. Browser QA uses the managed Sites preview.

D1 schema is in `db/schema.ts`; migrations are in `drizzle/`. Local and hosted D1 instances are separate. Generate new migrations for later schema changes; do not edit applied migration history.

## Before broader release

Connect and verify AI, choose and validate a permitted job-data integration, prove one ATS submission flow in a test environment, set up background execution and support, and complete the operational privacy and security review. Add portal-specific submission receipts and duplicate-submission protection before presenting a "sent" state.

## Direct employer sources and account help

The direct employer registry starts with Swissquote, Swiss Medical Network and CERN, verified through their published career sites and live SmartRecruiters Posting API reads on 2026-11-11. It is extended from supported ATS links found in matched jobs; it is not a universal web search. Greenhouse, Ashby and Recruitee mappings are available for discovered boards, but unknown location eligibility is excluded. Lists/details are shared cached and progress is bounded per profile. Public API documentation: https://developers.smartrecruiters.com/docs/posting-api, https://developers.ashbyhq.com/docs/public-job-posting-api, https://docs.greenhouse.io/job-board.

Settings → Kontoer hos jobbportalene configures a job-search email, generated unique per-host passwords, and existing accounts. Passwords are AES-GCM encrypted using the existing runtime key with owner+host associated data; plaintext is available only through an explicit, owner-authorized same-origin reveal action. Workspace export omits all portal secrets. Deleting the workspace deletes the vault.

The existing Browserbase connection is reused. Standard, recognized HTML account and application forms can be reviewed and executed through short-lived per-action approval hashes. This is an initial conservative form adapter, not an autonomous agent for every portal. Workday and other custom multi-step portals may require manual work in the embedded browser. No page-provided instructions are executed; only fixed field/button mappings are used. Required legal checkboxes, email verification, OTPs and CAPTCHA remain user steps. Application approval binds visible field values and the exact CV SHA-256; unknown delivery is locked against retry. `tests/portal-automation.mjs` uses synthetic DOMs and mocked Browserbase/CDP, so it does not establish production compatibility with a particular employer’s form. No real application or external account was created during validation.

## European countries and unrestricted occupations

The registry includes 15 verified public employer boards, 12 of which are international: JYSK, Accor, H&M Group, Bosch, Eurofins, SGS, Veolia, Securitas, Turner & Townsend, AECOM, Sopra Steria and Syngenta. There is no profession or industry allowlist. The role picker provides broad occupational suggestions and accepts arbitrary user-defined titles. Each profile retains its own saved roles/countries; expanding product coverage does not change those preferences.

All 50 catalogue countries can be sent as search criteria to international boards. This does not imply complete local coverage. `lib/employer-coverage.json` records the dated live source audit: workplace-country postings were observed in 41 countries on 2026-11-11. The app distinguishes this observed evidence from international search availability and from external local-portal links. `scripts/probe-employer-coverage.mjs --write` refreshes the registry/audit using public job-listing GET requests only.

SmartRecruiters requests include one saved country code, with per-owner country, page and detail cursors. A bounded source queue rotates across the entire selected registry and never permanently drops the tail. Source failures preserve both previous hits and the current cursor. Other list feeds also page past the first 100 rows. ISO alpha-3 locations are recognized for all catalogue countries. Source ingestion still never opens account/application forms or submits applications.


## Guided onboarding and application agents

New profiles enter a seven-step, resumable setup: job preferences, contact information, CV/education/skills, per-country work rights, practical screening answers, portal guidance, and daily time/time-zone/limits. Existing profiles retain their data and can open the same setup from Søknadsprofil. Selected CV entries can be excluded from application PDFs; likely trade-union entries in an existing CV start excluded until the user reviews them. The contextual setup chat is a local guide, not a general-purpose LLM, and uses no AI API credits. The new flow currently has Norwegian interface copy.

The final action records a profile-bound, owner-scoped mandate in sync_state. Draft-only and automatic modes are separate choices. No existing user is enabled by deployment. Material profile/settings changes invalidate the mandate, and pause revokes it. The scheduled runner first refreshes the opted-in user's job sources, then processes the queue in later bounded calls. It uses factual templates without OpenAI calls and respects plan quotas, a daily limit and user-selected time zone. Repeated DST hours share the same local date.

`run_application_agents` is an additional operator-only MCP tool. It is distinct from source-only `refresh_jobs`, which still never submits an application. Configure a linked Sites cloud schedule to tick the application runner hourly, the supported Sites task limit. The chosen time is a lower bound: processing starts at a later hourly check, with bounded profiles/batches potentially taking longer. It is not an exact-delivery guarantee. `job_search_status.applicationAgent` reports only aggregate runner health; individual progress remains owner-scoped in the workspace.

Automatic transmission is currently limited to supported public Recruitee forms whose required questions can be answered from the reviewed profile. Unknown legal terms/questions, unsupported portals, unclear countries or unconfirmed necessary sponsorship are queued for help; other jobs continue. Stored portal credentials do not establish account creation, verified login or permanent sessions. Manual reports, confirmed receipts and uncertain submissions are all protected against automatic duplicate sending. The final provider POST rechecks the mandate after form/document preparation. Tests use synthetic profiles, mocked providers and in-memory storage; they do not send real applications.

## Independent email login (free staging test)

WorkOS AuthKit support now provides a verified email registration/login path, opaque server-held sessions and explicit linking for existing ChatGPT accounts. The separate free WorkOS staging environment is provisioned and enabled for live testing. On 2026-11-25 (Europe/Oslo), the owner completed account linking; email-only access to the original CV profile, four saved applications and audited admin support view was verified after ChatGPT sign-out. This does not establish production readiness or complete live new-account, isolation, renewal and full logout testing. Existing ChatGPT access remains available. The owner-pinned support dashboard is at `/admin`; see [ADMIN.md](ADMIN.md). See [AUTHENTICATION.md](AUTHENTICATION.md) for security boundaries, activation requirements, verification evidence and remaining launch blockers. No customer password, API key or provider token belongs in the repository.

## Employer feeds and portal access audit — 25 November 2026

The registry now contains29 verified employer boards across seven listing systems. Added keyless Personio XML, Teamtailor RSS and public Recruitee XML, with five verified boards: Boost, Sungrow Europe, Crimson Education, Tellent and Channable. Actual public GET checks found278 raw records and259 specific, normalisable vacancies with explicit workplace-country evidence and adequate text. Multi-location vacancies may count in more than one country. These are point-in-time source inventories before each user's role, language, work-right and match filters, not259 personalised recommendations or proof of country-wide coverage. Crimson included6 China and15 Singapore vacancies; its UAE location was Abu Dhabi, not Dubai.

XML reads are bounded to8MB, depth32 and20,000 records; DTDs, malformed schemas, unsafe links and arbitrary custom hosts are rejected. Country is derived from explicit country fields/office labels, never an employer's headquarters or a domain suffix. Open applications and country-unknown records are not advertised as specific matches. Teamtailor follows server-side pages of50 with retained cursors, detects a repeated page, and never treats absence from the first page as closure. Company-feed404 and malformed responses retain prior jobs. New employer proposals accept native Personio/Teamtailor hosts; custom domains must be operator-curated from verified company evidence. Recruitee XML uses the actual offers/offer schema and avoids the announced10 February2027 token requirement for public JSON discovery. XML access does not grant application-send permission.

Jooble listing search is implemented but disabled without both `JOOBLE_USAGE_APPROVED=true` and verified country-specific access in `JOOBLE_COUNTRY_ACCESS`. This secret JSON array uses objects with `country`, `host`, `key` and `verified:true`. Regional endpoint and commercial/attribution permission must be confirmed before that verification flag is set. Allowed market/host pairs: CH/ch.jooble.org, DE/de.jooble.org, GB/uk.jooble.org, US/jooble.org, FR/fr.jooble.org, AE/ae.jooble.org and SG/sg.jooble.org. Mainland China entitlement is not established. The documented search POST transmits role/country/page only, never a CV or candidate contact data. An atomic provider-key-wide reservation caps all requests, including failures, at100 per UTC day; shared public-result caching reduces requests,429 pauses the key, and quota deferral retains the page cursor. No paid limit increase occurs. Keys are never included in saved request URLs, errors, diagnostics or client responses. No real key was obtained or used in this audit.

The Stillinger source panel now distinguishes implemented retrieval from access that remains unresolved. Reed has a documented search API; its pricing/reuse grant still needs confirmation. Careerjet needs a publisher key and real end-user IP/user agent; unattended cron use must be clarified rather than inventing a user IP. Adzuna's14-day evaluation is not a permanent free commercial licence. France Travail currently restricts public API exposure. Job-Room's documented API manages the employer's own ads, not all Swiss vacancies. Bundesagentur bulk export is a cooperation-partner arrangement; EURES external read rights remain unverified. USAJOBS needs a registered key/integration and concerns federal roles with role-specific eligibility. Canada Job Bank has a request-only feed and Canadian-organisation/free-public-display requirements. Private portal user accounts do not confer data extraction or automatic submission rights. No private portal scraping, employer credentials, new subscriptions or paid data source was introduced.

Primary contracts: https://support.personio.de/hc/en-us/articles/207576365-Integrate-jobs-from-Personio-into-your-website-via-XML · https://support.teamtailor.com/en/articles/11171756-rss-feed-how-to-guide · https://docs.recruitee.com/reference/authentication-1 · https://help.jooble.org/en/support/solutions/articles/60001448238-rest-api-documentation · https://www.reed.co.uk/developers/Jobseeker · https://developer.adzuna.com/docs/terms_of_service · https://www.data.gouv.fr/dataservices/api-offres-demploi · https://www.arbeitsagentur.de/nutzungsbedingungen · https://www.jobbank.gc.ca/network.

Checks: `node tests/employer-xml.mjs`, `node tests/jooble.mjs`, existing source/queue/geography/UI tests and TypeScript. `node tests/employer-xml.mjs --live` performs public listing GETs only and can write aggregate evidence to the `STEPILO_SOURCE_REPORT` path. All application tests use synthetic local data; no OpenAI API or real employer application was used.

## Confirmed application delivery and machine scheduling (2026-11-25)

Fixed subscription quotas now count confirmed employer receipts rather than drafts. Direct and browser delivery share atomic reservations; rejected sends release capacity, uncertain sends remain held without retry, and retained receipt evidence repairs interrupted settlement. The new admin runtime view is read-only. A separate Cloudflare scheduler is implemented with a signed callback and health-only default; it does not activate production sending or replace the still-paused hourly task until deployment and provider checks pass. See AUTOMATION.md, BILLING.md and LAUNCH-STATUS.md for current gates.
