# Stepilo support administration

The owner requested support access for the verified login `kushtrim.peci@hotmail.com`. The administrator signs in normally and opens `/admin` or **Administrasjon** in their workspace menu. Customer profiles open in a separate read-only support view; the administrator remains their own authenticated identity.

## Authorization and configuration

Configure `APP_ADMIN_EMAIL` (the verified login email) as an owner-managed Sites runtime setting. The stable owner ID is pinned by `APP_ADMIN_USER_ID` or, when that override is absent, the existing `APP_OPERATOR_USER_ID`. Both ID and email must match the authenticated identity. No API or profile field can change this role. Missing email or missing both pinned IDs denies access. Operator status alone does not grant support access: the separately configured admin email must also match.

Use the already authenticated owner ID, not an ID inferred by matching editable CV/contact emails. Existing ChatGPT users must explicitly link WorkOS email login before switching login methods so the original owner ID remains stable. A new independent workspace using the same email does not inherit admin access.

## Support workflow

The directory includes all saved workspaces and registered email identities, including profiles not yet completed. It is searched by name, profile contact email or owner ID and returned in pages of 25. Contact emails are labeled as profile information, not verified account credentials.

Opening a profile requires a same-origin POST and a 5–300 character purpose. The account, target owner ID, purpose and timestamp are durably recorded in `admin_audit` before private profile content is returned. An audit write failure fails closed. The dashboard shows the latest 100 accesses. Profile data is validated and rendered as text; malformed profiles are reported without a raw data dump.

Support views expose the saved CV/profile, country-specific work rights, setup preferences, recent application metadata and connection/count diagnostics. They never expose encrypted credentials, provider tokens, passwords, live portal sessions, payment credentials or private file URLs. They cannot edit the member's profile, activate mandates, send applications, delete data or impersonate that member. Existing member endpoints retain owner isolation. Any future support mutation needs its own authorization, audit and behavior review.

Migration `0009_support_admin` adds the audit table and owner lookup indexes. It does not rewrite profiles, application records or mandates. The log has no self-service deletion route. A documented retention/privacy process is still needed before broad customer launch.

## Validation

`tests/admin.mjs` covers identity/role checks, forgery resistance, owner and origin boundaries, input validation, legacy and incomplete accounts, literal search/pagination, secret filtering, corrupt data handling, unchanged member data and fail-closed auditing using SQLite and mocked authentication. `tests/admin-ui.mjs` checks purpose gating, support-view focus, audit visibility and closing behavior. No external service or application submission is used by these tests.

Independent email login remains a separate activation task described in `AUTHENTICATION.md`. Admin access alone does not make Stepilo launch-ready.
