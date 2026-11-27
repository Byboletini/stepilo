# Stepilo independent scheduler

This separate Cloudflare Worker calls only the fixed Stepilo application callback every five minutes. It sends no CV, profile, contact details, ATS credentials or letter. The public HTTP handler cannot trigger a run. It defaults to health mode.

## Deployment and verification

Use the owner-approved Cloudflare account, preserve every other Worker and domain, and use Workers Free without a paid upgrade. The runtime secret STEPILO_SCHEDULER_SIGNING_KEY must match APPLICATION_SCHEDULER_SIGNING_KEY in Sites. Set STEPILO_SITE_SERVICE_TOKEN to the supported service-access token returned by native Sites get_site for this exact Site; it is sent only to the fixed Stepilo callback as OAI-Sites-Authorization. This grants no visitor identity or connected-app consent. Keep the independent HMAC checks and execution gates. Provide both secrets through secure stdin, never arguments, source, logs or committed environment files. Deploy only scheduler/wrangler.jsonc; workers.dev and preview URLs stay disabled.

Confirm the saved cron and STEPILO_SCHEDULER_MODE=health. Inspect the private admin runtime panel for a persisted health heartbeat and unchanged application counts. A local or mock signature test does not prove a hosted cron ran. Do not infer scheduling readiness from a Worker deployment URL.

## Execution gates

Real processing requires STEPILO_SCHEDULER_MODE=execute on the Worker, APPLICATION_MACHINE_SCHEDULER_ENABLED=true and APPLICATION_SCHEDULE_ENABLED=true in Stepilo. Automatic employer dispatch separately requires APPLICATION_SENDING_ENABLED=true, a complete reviewed member profile, an enabled unchanged mandate, supported form access, documented facts, exact recipient/packet checks, remaining attempt/confirmed-delivery allowance and no prior uncertain/sent history.

Keep these gates disabled until the operational and supported-provider checks pass. This source is not permission to work around a rejected live agent action, a portal challenge, missing employer API authorization, new consent or unknown candidate facts. The old hourly ChatGPT application task stays paused while this separate health-only path is tested. The existing daily source task is unchanged.

Cloudflare Workers Free has finite limits. Cron timing is UTC; per-member due calculations use each member’s saved timezone and account for DST. A delayed invocation keeps the due queue. The Worker makes one signed request with no automatic transport retry; Stepilo’s durable queue, delivery locks and replay protection handle overlap and uncertain outcomes.

Run node tests/machine-scheduler.mjs for the actual signed Worker-to-callback contract in isolated storage with synthetic keys and zero external requests. Run npm run test:owned-application for the separate real loopback HTTP/PDF/receipt test with fictional candidate data. Neither certifies a live employer integration.


## Operator-only approved packet queue — 27 November 2026

The separate `approved` mode processes only the configured operator's immutable, explicitly approved run of at most three named jobs. It requires `APPROVED_APPLICATION_RUNS_ENABLED=true` plus `APP_OPERATOR_USER_ID` in Sites. It does not activate the legacy execute/schedule/sending gates, discover recipients, search jobs, generate AI drafts or enroll member accounts. UI previews alone authorize no disclosures. Each packet freezes the saved profile, job, letter, exact private PDF bytes and recipient; all are rechecked before employer disclosure and final submission. Cancellation, expiry and changed facts revoke the remaining actions. Unknown delivery is never retried. Unknown required fields, legal choices, login and challenges block the item.

`node tests/approved-runs.mjs`, `node tests/smartrecruiters-flow.mjs` and `node tests/approved-run-integration.mjs` check the three-packet queue, owner isolation, immutable documents, late revocation, full synthetic shadow-DOM flow, observed receipt, confirmed-only allowance and deduplication. The integration test uses the real queue, private PDF, encrypted service configuration and portal code, replacing only provider transport/browser pages with owned fakes. It is not live employer certification.

Production activation and an actual persisted hosted tick must be verified separately. Keep the general flags off. A native approval rejection must not be worked around by changing transport or calling another writer; only a genuinely narrower, reviewable action may be considered.
