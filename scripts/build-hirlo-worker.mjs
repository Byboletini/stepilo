import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const localDatabaseId = "00000000-0000-4000-8000-000000000000";
const [mode] = process.argv.slice(2);
if (mode !== undefined && mode !== "--local") {
  throw new Error("Use --local for an isolated build check.");
}
const databaseId = mode === "--local" ? localDatabaseId : process.env.HIRLO_STAGING_DATABASE_ID;
if (!databaseId || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(databaseId)) {
  throw new Error("HIRLO_STAGING_DATABASE_ID must identify the dedicated staging database.");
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
  name: "hirlo-staging",
  main,
  assets,
  rules,
  no_bundle,
  compatibility_date,
  compatibility_flags,
  workers_dev: mode !== "--local",
  preview_urls: false,
  d1_databases: [{
    binding: "DB",
    database_name: "hirlo-staging",
    database_id: databaseId,
    migrations_dir: "../../drizzle",
  }],
  vars: {
    WORKOS_AUTH_ENABLED: "false",
    APPLICATION_SENDING_ENABLED: "false",
    APPLICATION_SCHEDULE_ENABLED: "false",
    APPLICATION_MACHINE_SCHEDULER_ENABLED: "false",
    APPROVED_APPLICATION_RUNS_ENABLED: "false",
    BILLING_PUBLIC_WEBHOOK: "false",
  },
};
writeFileSync(new URL("wrangler.hirlo.json", serverDirectory), JSON.stringify(config, null, 2) + "\n");
