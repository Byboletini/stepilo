declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    OPENAI_API_KEY?: string;
    OPENAI_MODEL?: string;
    HF_TOKEN?: string;
    AI_CV_PILOT_OWNER_ID?: string;
    AGENT_AI_LETTERS_ENABLED?: string;
    AGENT_AI_LETTER_DAILY_LIMIT?: string;
    AGENT_AI_LETTER_GLOBAL_DAILY_LIMIT?: string;
    CREDENTIAL_ENCRYPTION_KEY?: string;
    NAV_FEED_TOKEN?: string;
    HIMALAYAS_API_KEY?: string;
    JOBICY_ENABLED?: string;
    JOOBLE_USAGE_APPROVED?: string;
    JOOBLE_COUNTRY_ACCESS?: string;
    EMPLOYER_DISCOVERY_ENABLED?: string;
    HIRLO_SCHEDULED_SEARCH_ENABLED?: string;
 APPLICATION_MACHINE_SCHEDULER_ENABLED?: string;
 APPLICATION_SCHEDULER_SIGNING_KEY?: string;
    VAPID_PUBLIC_KEY?: string;
    VAPID_PRIVATE_JWK?: string;
    RECRUITEE_TOKENS?: string;
    APP_OPERATOR_USER_ID?: string;
    APP_ADMIN_USER_ID?: string;
    APP_ADMIN_EMAIL?: string;
    HIRLO_COMPLIMENTARY_EMAIL?: string;
    HIRLO_MAC_RELEASE?: string;
    HIRLO_WINDOWS_RELEASE?: string;
    HIRLO_APP_STORE_URL?: string;
    BILLING_ENABLED?: string;
    APPLICATION_SENDING_ENABLED?: string;
    HIRLO_BROWSER?: Fetcher;
    APPLICATION_BROWSER_SENDING_ENABLED?: string;
    APPLICATION_SCHEDULE_ENABLED?: string;
    APPROVED_APPLICATION_RUNS_ENABLED?: string;
    BILLING_PUBLIC_WEBHOOK?: string;
    STRIPE_TAX_READY?: string;
    STRIPE_SECRET_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
    STRIPE_PRICE_BASIC?: string;
    STRIPE_PRICE_PLUS?: string;
    STRIPE_PRICE_BASIC_YEAR?: string;
    STRIPE_PRICE_PLUS_YEAR?: string;
    STRIPE_PORTAL_CONFIGURATION?: string;
    STRIPE_EXPECT_LIVE?: string;
    APP_URL?: string;
    WORKOS_AUTH_ENABLED?: string;
    WORKOS_API_KEY?: string;
    WORKOS_CLIENT_ID?: string;
    WORKOS_ISSUER?: string;
    WORKOS_COOKIE_PASSWORD?: string;

  }
}
