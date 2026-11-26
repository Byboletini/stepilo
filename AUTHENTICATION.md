# Independent customer login

WorkOS AuthKit email login uses the pinned official Worker SDK. On 2026-11-24 the owner approved the free test environment and provider terms, completed Stripe browser authorization, and the separate Stepilo WorkOS staging environment was provisioned and configured. Runtime email login is enabled for testing. On 2026-11-25 (Europe/Oslo), the owner completed email-code authentication and explicit linking to the existing workspace. Email-only access and the owner's audited support dashboard were then verified after signing out of the ChatGPT session. This is not a production launch sign-off.

## Customer journey and existing accounts

When enabled, `/login` and `/register` open AuthKit's hosted email authentication. WorkOS handles confirmation, email codes/password policy and recovery. Stepilo never receives or stores customer passwords. The login and account-link screens support the six existing interface languages.

Existing Sites ChatGPT identity remains supported and retains precedence, including operator MCP maintenance. An existing user signs in as before and chooses **Innstillinger → Innlogging til Stepilo → Koble til e-postinnlogging**. The link requires a same-origin POST, browser-bound one-use OAuth state, S256 PKCE, a still-authenticated original owner, and the same email independently verified by WorkOS. Existing owner IDs, encryption contexts, CVs, documents, applications, billing records and agent mandates stay unchanged.

Matching email strings or editable CV contact addresses never grant ownership. A separate email workspace is not automatically merged. Existing customers must use the explicit linking flow before changing login method.

## Security boundaries

Pending OAuth verifiers and link context are encrypted in D1 and expire after thirty minutes. Callback state is consumed atomically once. Only the configured app origin and bounded local return paths are accepted. The real SDK validates JWT signatures and expiry; Stepilo additionally requires the exact configured issuer, application `client_id`, matching subject/session and verified email. Impersonation sessions are rejected.

The browser receives an opaque random HttpOnly, SameSite=Lax, host-only cookie (Secure on HTTPS). Only its SHA-256 hash is stored. Access and refresh tokens remain inside WorkOS-encrypted server-side session data. Atomic refresh leases prevent parallel renewal. Temporary provider failures preserve sessions and fail closed. Same-origin POST logout revokes the local session immediately and follows provider sign-out. Migration `0008_email_auth` adds only identities, pending flows and sessions.

Workspace clearing is still workspace clearing; it does not claim to erase a provider account or cancel a paid subscription.

## Provisioning and activation record

1. The initial automatic permission rejection was resolved by the owner's explicit approval. Stripe browser authorization completed successfully, and CLI initialization confirms the Miku AS account. The separate `stepilo-services` project contains only the `stepilo-auth-test` WorkOS authentication resource, configured with `environment: sandbox`; no paid plan was added. Do not initialize another project or duplicate the resource when resuming.
2. The authenticated WorkOS dashboard was configured for Stepilo in its staging environment. Email/password and email-code authentication are enabled. Stepilo itself still requires the provider's verified-email result. Production pricing, quotas and any billable change need review before customer launch. Other projects and domains remain separate.
3. These exact app URLs are registered:
   - Redirect: `https://gethired-jobbagent.kushtrim-peci.chatgpt.site/auth/callback`
   - Initiate login: `https://gethired-jobbagent.kushtrim-peci.chatgpt.site/auth/start`
   - Sign out: `https://gethired-jobbagent.kushtrim-peci.chatgpt.site/auth/signed-out`
4. The exact expected issuer was read from the client's official OpenID discovery document. This integration uses WorkOS' default `api.workos.com` service domain. Never infer the issuer from an unverified token.
5. The existing staging credentials were transferred from the authenticated WorkOS dashboard without printing their values or inspecting the CLI-managed `.env`. `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, `WORKOS_ISSUER`, a generated `WORKOS_COOKIE_PASSWORD`, `APP_URL` and `WORKOS_AUTH_ENABLED=true` are stored as Sites runtime secrets. `CREDENTIAL_ENCRYPTION_KEY` was preserved. Version 42 was redeployed with environment revision 5. No credentials are included in source control.
6. Live owner validation passed on 2026-11-25 (Europe/Oslo), using version 44: the owner entered a fresh email code directly in AuthKit; `/api/auth/status` reported `linked: true`. After platform-only ChatGPT sign-out, the endpoint reported `provider: workos`, still linked. The original workspace loaded its completed CV profile and four saved applications. The pinned owner could open the admin directory and their own support profile with email-only authentication; the purpose, administrator, member and timestamp appeared in the access log. New-account registration, isolation between two real test accounts, renewal and full logout still require live verification beyond the simulated security tests. Keep tokens, codes and personal files out of source control.

## Evidence and launch readiness

`tests/email-auth.mjs` uses the real SDK, synthetic signed tokens, mocked provider responses and SQLite. It covers issuer/application/email checks, encrypted PKCE, replay/expiry/rate limits, account linking, owner/operator isolation, renewal/outage handling and logout. `tests/email-auth-ui.mjs` covers enabled/disabled states, six-language labels, account guidance and private settings. These checks do not prove actual email delivery or production provider access.

Independent login alone does not make Stepilo ready for paying customers. Runtime inspection found no central OpenAI key or Stripe billing configuration. The runner sends only supported public Recruitee forms; other portals need follow-up. The application queue now visits up to 50 due profiles per bounded invocation. Its old hourly ChatGPT task remains paused after safety-review rejection. A separate Cloudflare scheduler is being verified in health mode only, with production processing and sending disabled; a health heartbeat is not an application submission. Setup help is a local topic guide and the new onboarding remains Norwegian. Dedicated legal/privacy content and full account erasure still need completion/review before broad launch.

Official references: https://workos.com/docs/authkit/vanilla/nodejs , https://workos.com/docs/authkit/sessions , https://workos.com/docs/email , https://workos.com/docs/authkit/environments .

The pending-flow window is thirty minutes to allow email verification without losing browser state. Provider-issued codes still obey their own expiry. The per-IP/global start-rate window remains ten minutes. Invalid or expired browser state fails closed and returns a translated restart screen; an already authenticated ChatGPT owner can explicitly restart linking with a same-origin POST.
