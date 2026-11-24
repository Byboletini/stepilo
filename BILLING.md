# Stepilo authentication and subscription billing

## Shipped app behavior

- `/login`, `/register`, and `/pricing` provide branded pages in Norwegian, English, German, French, Spanish and Albanian. Sites' trusted ChatGPT sign-in remains supported. Independent WorkOS email login is enabled against its separate free staging environment for live testing; see `AUTHENTICATION.md` for verification status. Stepilo has no customer password store.
- Monthly USD pricing includes applicable VAT: Basis $14.99 (3 roles, 10 new applications) and Pro $24.99 (10 roles, 50 new applications). Both plans retain all available country choices and have finite monthly application quotas. The internal Pro ID remains `plus` for compatibility; the retired `unlimited` ID is not accepted by checkout or entitlement checks. Frequency choices and notifications remain subject to saved preferences. AI generation currently uses the visitor's connected OpenAI account; API charges are additional and disclosed.
- A one-time 14-day Basic trial starts on the first authenticated billing/workspace visit after billing is enabled. No card is collected for the app trial. No automatic charge occurs when it ends: the user must explicitly choose a paid subscription.
- Quotas count newly prepared applications once per saved job and billing period, with atomic reservations. Existing draft edits and retries do not consume another slot. Failed generation releases the reservation. Expiry stops generation and scheduled searches while preserving profile, jobs and drafts.
- The operator account is exempt. With `BILLING_ENABLED` unset/false, users retain explicitly labeled pilot access, no trial clock starts, and payments are unavailable.
- Submission still requires job-specific approval and a supported destination. Background maintenance must never create portal accounts, read portal passwords, open application/login forms or submit applications.

## Current deployment state

Miku AS was selected as merchant, prices were confirmed inclusive of VAT, existing Norwegian VAT registration was confirmed, and the product class was confirmed as browser SaaS for consumers (`txcd_10103000`). Stripe Tax settings reported an active Norwegian head office but no active tax registrations. Attempts to record the existing Norwegian VAT registration failed twice with repeated authentication requests. **No Stepilo Stripe products, prices, portal configuration or webhook have been created; no tax registration change succeeded. No customer, charge or subscription has been created.**

The Site is now public, with owner authorization on private records and an independent operator check on maintenance. Runtime inspection on 2026-11-24 still found no billing keys or activation flags, so real Checkout remains disabled. Public reachability alone does not validate payment delivery. The app must not present billing as activated until setup and verification are complete. Reconcile the historical access-change instructions below with the current public audience and preserve that audience.

## Activation requirements

1. Restore authenticated Stripe write access. Use Miku AS consistently; do not reuse products or credentials from another account. Create separate Stepilo products for the two plans, exact monthly USD amounts 1499/2499 cents, inclusive tax behavior, and personal-use SaaS tax code `txcd_10103000`. Record the already-existing Norwegian VAT registration without changing other business products or tax defaults. Configure the Billing customer portal for these products and cancellation/plan changes.
2. Add a restricted server-side Stripe key and webhook signing secret through secure runtime environment settings. Never put secrets in Git, browser bundles or chat. Verify sandbox behavior before activating live payments. Use separate sandbox objects/keys, then verify live IDs and `STRIPE_EXPECT_LIVE=true` together.
3. Obtain explicit audience approval before a public launch. Before changing this Site from owner-private, protect maintenance REST/MCP operations with an independent operator/service authorization boundary; existing maintenance currently depends on private hosting. Retain trusted visitor identity isolation on user APIs. Do not weaken the Site gate just to make webhooks work. An alternative is a separately secured public webhook receiver with authenticated delivery to this app.
4. Configure the public signature-verified endpoint `/api/billing/webhook` with the events in `lib/stripe-billing.ts`: subscription lifecycle, Checkout completion, invoice paid/failed/action-required, refund, dispute and early-fraud-warning events. Risk events are recorded in `billing_events.requires_review` for operator review; add operational alerting/review before live launch.
5. Preview a Norwegian consumer invoice with automatic tax enabled and inspect actual tax amounts and line taxability reasons. Check the active registration and SaaS tax code rather than assuming a successful preview means tax was applied. Verify required markets before advertising checkout there. Verify webhook retries, customer ownership, renewal, failed payment, cancellation, and portal changes with the exact configured prices.
6. Only after successful verification set `STRIPE_TAX_READY=true`, `BILLING_PUBLIC_WEBHOOK=true`, and `BILLING_ENABLED=true`. The readiness check also requires both price IDs (`STRIPE_PRICE_BASIC` and `STRIPE_PRICE_PLUS`), both secrets and a portal configuration. The browser cannot set amounts, entitlement or billing status.

## Implementation and verification

`lib/billing.ts` contains access and quota policy; `lib/stripe-billing.ts` uses the official Stripe SDK with hosted Checkout, flexible subscriptions, automatic tax and the customer portal. Price details and live/sandbox mode are checked server-side before checkout. Checkout creation uses persisted attempts, owner locks and Stripe idempotency. Subscription state is read fresh under a lock when processing signed events, making duplicate and out-of-order deliveries safe. Ownership comes from locally stored Stripe customer IDs, not caller-supplied user IDs, metadata, or success-page query parameters. Risk review resolves the first-class charge → payment intent → invoice payment → invoice → subscription graph.

Billing/trial records are deliberately retained when the user clears their workspace, so clearing a profile cannot restart a trial or evade quotas. Workspace clearing does not cancel a paid subscription; cancellation is an explicit customer-portal action. Offer a separate reviewed account-erasure workflow before public launch.

Run `node tests/billing.mjs` for synthetic SQLite and real-SDK signature tests; no network request or charge is made. Run the existing core, scheduling, internationalization and submission tests after relevant edits. Build through the supported Sites build helper, which includes schema migrations.

## Two-plan catalog update — 2026-11-25

The owner selected Basis at $14.99 and Pro at $24.99 per month, with 10 and 50 new applications. No uncapped plan is offered. A live read before the change found one inactive billing row with no Stripe subscription; no existing paid customer was migrated, canceled or repriced. Pilot and operator exemptions remain explicitly labeled non-paid access. Checkout readiness no longer requires a third price. The 14-day trial remains on Basis. Public registration copy derives its post-trial price from the same catalog, and both cards and quota explanations support the six interface languages. No Stripe products/prices were created and payments remain disabled pending the activation work above.

## Operating cost planning — 2026-11-25

The initial validation markets are Switzerland, Germany, England (GB with an England location filter), USA, China and France. This does not restrict existing customer country choices.

An illustrative cohort of 100 paying customers (60 Basis, 40 Pro), using all 10/50 application allowances, plus 50 trial accounts using 10 applications each, yields 3,100 application preparations/attempt scenarios. Assuming five browser minutes per attempt plus 20% extra time, no paid AI and no paid proxy traffic, the estimate is 310 browser hours. Browserbase Developer's published $20/100-hour allowance plus $0.12 per additional hour gives $45.20; a separate worker reference of $5 and an unquoted operations reserve of $15 bring modelled technology spending to $65.20/month. The actual Sites hosting tariff and employer/data-access fees are not verified.

Using conservative international card processing, optional currency conversion, Billing and Tax Basic fees, direct technology plus payment cost is approximately $1.70/Basis and $2.64/Pro per month at this cohort size. An assumed $1/customer support allowance brings these to $2.70/$3.64. These are planning estimates, not measured costs or guaranteed margins. At only ten paying customers the fixed-cost share is higher. Paid proxy traffic and retries must be measured per portal before launch. Internal design targets are at most $2/Basis and $4/Pro for technology plus payments at 100 payers; no hidden customer usage limits are introduced.

Public price references: https://www.browserbase.com/pricing , https://developers.cloudflare.com/workers/platform/pricing/ , https://stripe.com/en-no/pricing , https://workos.com/pricing .
