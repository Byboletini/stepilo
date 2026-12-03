import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const localDatabaseId = "00000000-0000-4000-8000-000000000000";
const { values } = parseArgs({
  options: { local: { type: "boolean" }, production: { type: "boolean" } },
});
const target = values.production ? "production" : "staging";
const hostedProduction = values.production && !values.local;
const workerName = "hirlo-" + target;
const databaseVariable = "HIRLO_" + target.toUpperCase() + "_DATABASE_ID";
const databaseId = values.local ? localDatabaseId : process.env[databaseVariable];
const pilotOrigin = "https://hirlo-production.kushtrim-peci.workers.dev";
const productionOrigin = process.env.HIRLO_PRODUCTION_ORIGIN || "https://hirlo.work";
if (values.production && !["https://hirlo.work", pilotOrigin].includes(productionOrigin)) {
  throw new Error("HIRLO_PRODUCTION_ORIGIN must be the Hirlo domain or its dedicated test address.");
}
if (!databaseId || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(databaseId)) {
  throw new Error(databaseVariable + " must identify the dedicated " + target + " database.");
}
if (!values.local && databaseId === localDatabaseId) {
  throw new Error("The local database placeholder cannot be used for a hosted build.");
}
if (values.production && !values.local && databaseId === process.env.HIRLO_STAGING_DATABASE_ID) {
  throw new Error("Hirlo production and staging require separate databases.");
}

const build = spawnSync(process.execPath, ["scripts/run-framework.mjs", "build"], {
  cwd: projectRoot,
  env: { ...process.env, HIRLO_INDEPENDENT_HOSTING: "true" },
  stdio: "inherit",
});
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);

const serverDirectory = new URL("../dist/server/", import.meta.url);
const output = JSON.parse(readFileSync(new URL("wrangler.json", serverDirectory), "utf8"));
const { main, assets, rules, no_bundle, compatibility_date, compatibility_flags } = output;
if (!main || !assets?.directory) throw new Error("The build did not produce a Worker and client assets.");

const config = {
  name: workerName,
  main,
  assets,
  rules,
  no_bundle,
  compatibility_date,
  compatibility_flags,
  workers_dev: !values.local && (!values.production || productionOrigin === pilotOrigin),
  preview_urls: false,
  d1_databases: [{
    binding: "DB",
    database_name: workerName,
    database_id: databaseId,
    migrations_dir: "../../drizzle",
  }],
  ...(values.production && {
    r2_buckets: [{ binding: "BUCKET", bucket_name: "hirlo-production-documents" }],
    triggers: { crons: ["*/15 * * * *", "2-57/5 * * * *", "9 * * * *"] },
    keep_vars: true,
  }),
  ...(hostedProduction&&{browser:{binding:"HIRLO_BROWSER"}}),
  vars: {
    ...(values.production ? { APP_URL: productionOrigin } : {
      WORKOS_AUTH_ENABLED: "false",
      BILLING_ENABLED: "false",
      BILLING_PUBLIC_WEBHOOK: "false",
    }),
    HIRLO_SCHEDULED_SEARCH_ENABLED: String(hostedProduction),
    EMPLOYER_DISCOVERY_ENABLED: String(hostedProduction),
    JOBICY_ENABLED: String(hostedProduction),
    APPLICATION_SENDING_ENABLED: String(hostedProduction),
    APPLICATION_SCHEDULE_ENABLED: String(hostedProduction),
    APPLICATION_MACHINE_SCHEDULER_ENABLED: "false",
    APPROVED_APPLICATION_RUNS_ENABLED: "false",
  },
};
const configFile = values.production ? "wrangler.hirlo-production.json" : "wrangler.hirlo.json";
writeFileSync(new URL(configFile, serverDirectory), JSON.stringify(config, null, 2) + "\n");
