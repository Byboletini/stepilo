# Stepilo authentication and subscription billing

## Shipped app behavior

- `/login`, `/register`, and `/pricing` provide branded pages in Norwegian, English, German, French, Spanish and Albanian. Hosted identity remains Sites' trusted ChatGPT sign-in; no separate password store or imitation email/password form.
- Monthly USD pricing includes applicable VAT: Basic $9.99 (3 roles, 1 country, 10 new applications), Plus $19.99 (10 roles, 5 countries, 50 new applications), Unlimited $24.99 (40 saved roles, all 50 country choices, no monthly application quota). Frequency choices and notifications remain subject to saved preferences. AI generation currently uses the visitor's connected OpenAI account; API charges are additional and disclosed.
- A one-time 14-day Basic trial starts on the first authenticated billing/workspace visit after billing is enabled. No card is collected for the app trial. No automatic charge occurs when it ends: the user must explicitly choose a paid subscription.
- Quotas count newly prepared applications once per saved job and billing period, with atomic reservations. Existing draft edits and retries do not consume another slot. Failed generation releases the reservation. Expiry stops generation and scheduled searches while preserving profile, jobs and drafts.
- The operator account is exempt. With `BILLING_ENABLED` unset/false, users retain explicitly labeled pilot access, no trial clock starts, and payments are unavailable.
- Submission still requires job-specific approval and a supported destination. Background maintenance must never create portal accounts, read portal passwords, open application/login forms or submit applications.

## Current deployment state

Miku AS was selected as merchant, prices were confirmed inclusive of VAT, existing Norwegian VAT registration was confirmed, and the product class was confirmed as browser SaaS for consumers (`txcd_10103000`). Stripe Tax settings reported an active Norwegian head office but no active tax registrations. Attempts to record the existing Norwegian VAT registration failed twice with repeated authentication requests. **No Stepilo Stripe products, prices, portal configuration or webhook have been created; no tax registration change succeeded. No customer, charge or subscription has been created.**

The Site remains owner-private. Stripe cannot deliver webhooks through a private Sites sign-in gate. Runtime billing keys and activation flags are not configured, so real Checkout is disabled. The app must not present billing as activated until the following setup has been completed and verified.

## Activation requirements

1. Restore authenticated Stripe write access. Use Miku AS consistently; do not reuse products or credentials from another account. Create separate Stepilo products for the three plans, exact monthly USD amounts 999/1999/2499 cents, inclusive tax behavior, and personal-use SaaS tax code `txcd_10103000`. Record the already-existing Norwegian VAT registration without changing other business products or tax defaults. Configure the Billing customer portal for these products and cancellation/plan changes.
2. Add a restricted server-side Stripe key and webhook signing secret through secure runtime environment settings. Never put secrets in Git, browser bundles or chat. Verify sandbox behavior before activating live payments. Use separate sandbox objects/keys, then verify live IDs and `STRIPE_EXPECT_LIVE=true` together.
3. Obtain explicit audience approval before a public launch. Before changing this Site from owner-private, protect maintenance REST/MCP operations with an independent operator/service authorization boundary; existing maintenance currently depends on private hosting. Retain trusted visitor identity isolation on user APIs. Do not weaken the Site gate just to make webhooks work. An alternative is a separately secured public webhook receiver with authenticated delivery to this app.
4. Configure the public signature-verified endpoint `/api/billing/webhook` with the events in `lib/stripe-billing.ts`: subscription lifecycle, Checkout completion, invoice paid/failed/action-required, refund, dispute and early-fraud-warning events. Risk events are recorded in `billing_events.requires_review` for operator review; add operational alerting/review before live launch.
5. Preview a Norwegian consumer invoice with automatic tax enabled and inspect actual tax amounts and line taxability reasons. Check the active registration and SaaS tax code rather than assuming a successful preview means tax was applied. Verify required markets before advertising checkout there. Verify webhook retries, customer ownership, renewal, failed payment, cancellation, and portal changes with the exact configured prices.
6. Only after successful verification set `STRIPE_TAX_READY=true`, `BILLING_PUBLIC_WEBHOOK=true`, and `BILLING_ENABLED=true`. The readiness check also requires all three price IDs, both secrets and a portal configuration. The browser cannot set amounts, entitlement or billing status.

## Implementation and verification

`lib/billing.ts` contains access and quota policy; `lib/stripe-billing.ts` uses the official Stripe SDK with hosted Checkout, flexible subscriptions, automatic tax and the customer portal. Price details and live/sandbox mode are checked server-side before checkout. Checkout creation uses persisted attempts, owner locks and Stripe idempotency. Subscription state is read fresh under a lock when processing signed events, making duplicate and out-of-order deliveries safe. Ownership comes from locally stored Stripe customer IDs, not caller-supplied user IDs, metadata, or success-page query parameters. Risk review resolves the first-class charge → payment intent → invoice payment → invoice → subscription graph.

Billing/trial records are deliberately retained when the user clears their workspace, so clearing a profile cannot restart a trial or evade quotas. Workspace clearing does not cancel a paid subscription; cancellation is an explicit customer-portal action. Offer a separate reviewed account-erasure workflow before public launch.

Run `node tests/billing.mjs` for synthetic SQLite and real-SDK signature tests; no network request or charge is made. Run the existing core, scheduling, internationalization and submission tests after relevant edits. Build through the supported Sites build helper, which includes schema migrations.
