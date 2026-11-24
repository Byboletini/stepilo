# Independent customer login

WorkOS AuthKit email login is implemented using the pinned official Worker SDK. It remains **disabled until provisioning, configuration and live verification are complete**. A prepared integration is not a working registration service.

## Customer journey and existing accounts

When enabled, `/login` and `/register` open AuthKit's hosted email authentication. WorkOS handles confirmation, email codes/password policy and recovery. Stepilo never receives or stores customer passwords. The login and account-link screens support the six existing interface languages.

Existing Sites ChatGPT identity remains supported and retains precedence, including operator MCP maintenance. An existing user signs in as before and chooses **Innstillinger → Innlogging til Stepilo → Koble til e-postinnlogging**. The link requires a same-origin POST, browser-bound one-use OAuth state, S256 PKCE, a still-authenticated original owner, and the same email independently verified by WorkOS. Existing owner IDs, encryption contexts, CVs, documents, applications, billing records and agent mandates stay unchanged.

Matching email strings or editable CV contact addresses never grant ownership. A separate email workspace is not automatically merged. Existing customers must use the explicit linking flow before changing login method.

## Security boundaries

Pending OAuth verifiers and link context are encrypted in D1 and expire after ten minutes. Callback state is consumed atomically once. Only the configured app origin and bounded local return paths are accepted. The real SDK validates JWT signatures and expiry; Stepilo additionally requires the exact configured issuer, application `client_id`, matching subject/session and verified email. Impersonation sessions are rejected.

The browser receives an opaque random HttpOnly, SameSite=Lax, host-only cookie (Secure on HTTPS). Only its SHA-256 hash is stored. Access and refresh tokens remain inside WorkOS-encrypted server-side session data. Atomic refresh leases prevent parallel renewal. Temporary provider failures preserve sessions and fail closed. Same-origin POST logout revokes the local session immediately and follows provider sign-out. Migration `0008_email_auth` adds only identities, pending flows and sessions.

Workspace clearing is still workspace clearing; it does not claim to erase a provider account or cancel a paid subscription.

## Activation after owner approval

1. Obtain explicit permission to create the separate Stepilo service project and accept the Stripe Projects/WorkOS terms. Automatic permission review rejected initialization before execution. CLI preflight also reports that its own browser sign-in is required; Stripe MCP access does not authenticate that CLI. Do not repeat provisioning until approved.
2. Use the separate `stepilo-services` directory, Miku AS account and WorkOS' free sandbox for initial verification. Inspect production pricing/quotas and obtain any required approval before enabling a billable service or paid custom domain. Keep other projects and domains separate.
3. Configure email authentication, verified-email enforcement and Stepilo branding. Register these exact production URLs:
   - Redirect: `https://gethired-jobbagent.kushtrim-peci.chatgpt.site/auth/callback`
   - Initiate login: `https://gethired-jobbagent.kushtrim-peci.chatgpt.site/auth/start`
   - Sign out: `https://gethired-jobbagent.kushtrim-peci.chatgpt.site/auth/signed-out`
4. Fetch the client's official OpenID discovery document and copy the exact expected issuer. This integration supports WorkOS' default `api.workos.com` service domain. Never infer the issuer from an unverified token.
5. Store `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, `WORKOS_ISSUER` and a generated `WORKOS_COOKIE_PASSWORD` of at least 32 characters as Sites runtime secrets. Set `APP_URL` to this Site's exact HTTPS origin. Preserve `CREDENTIAL_ENCRYPTION_KEY`. Set `WORKOS_AUTH_ENABLED=true` when configuration is ready and deploy to apply the environment revision.
6. Verify real email receipt, new-account registration without ChatGPT, saved profile, isolation between two test accounts, session renewal and logout. Separately verify explicit linking to an existing account without changing its records. Recheck operator maintenance. Keep tokens, codes and personal files out of source control.

## Evidence and launch readiness

`tests/email-auth.mjs` uses the real SDK, synthetic signed tokens, mocked provider responses and SQLite. It covers issuer/application/email checks, encrypted PKCE, replay/expiry/rate limits, account linking, owner/operator isolation, renewal/outage handling and logout. `tests/email-auth-ui.mjs` covers enabled/disabled states, six-language labels, account guidance and private settings. These checks do not prove actual email delivery or production provider access.

Independent login alone does not make Stepilo ready for paying customers. Runtime inspection found no central OpenAI key or Stripe billing configuration. The runner sends only supported public Recruitee forms; other portals need follow-up. Its hourly task examines at most three completed profiles per invocation, so customer-scale scheduling still needs work. A production aggregate status has now confirmed a successful background tick with zero enrolled profiles; no real application was sent in this validation. Setup help is a local topic guide and the new onboarding remains Norwegian. Dedicated legal/privacy content and full account erasure still need completion/review before broad launch.

Official references: https://workos.com/docs/authkit/vanilla/nodejs , https://workos.com/docs/authkit/sessions , https://workos.com/docs/email , https://workos.com/docs/authkit/environments .
