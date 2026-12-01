import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { production: { type: "boolean" } } });
const workerName = values.production ? "hirlo-production" : "hirlo-staging";
const config = values.production ? "wrangler.hirlo-production.json" : "wrangler.hirlo.json";
const configUrl = new URL("../dist/server/" + config, import.meta.url);
const resolvedConfig = JSON.parse(readFileSync(configUrl, "utf8"));
const database = resolvedConfig.d1_databases?.find(({ binding }) => binding === "DB");
if (resolvedConfig.name !== workerName || database?.database_name !== workerName ||
    !database.database_id || database.database_id === "00000000-0000-4000-8000-000000000000") {
  throw new Error("A hosted Hirlo build with its own database is required.");
}
if (!process.env.CLOUDFLARE_ACCOUNT_ID || !process.env.CLOUDFLARE_API_TOKEN) {
  throw new Error("Cloudflare account and scoped Worker deployment credentials are required.");
}

const wrangler = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const outputDirectory = mkdtempSync(path.join(tmpdir(), "hirlo-wrangler-"));
const outputFile = path.join(outputDirectory, "output.jsonl");
function run(...args) {
  const result = spawnSync(process.execPath, [wrangler, ...args, "--config", fileURLToPath(configUrl)], {
    stdio: "inherit",
    env: { ...process.env, WRANGLER_OUTPUT_FILE_PATH: outputFile, WRANGLER_SEND_METRICS: "false" },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Wrangler " + args.slice(0, 2).join(" ") + " failed.");
}

try {
  // Both environments bind resources that are provisioned separately.
  run("versions", "upload", "--no-experimental-provision");
  const entries = readFileSync(outputFile, "utf8").trim().split("\n").map((line) => JSON.parse(line));
  const upload = entries.findLast(({ type, worker_name }) => type === "version-upload" && worker_name === workerName);
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(upload?.version_id ?? "")) {
    throw new Error("Wrangler did not return a version for " + workerName);
  }
  run("versions", "deploy", upload.version_id + "@100%", "--yes");
} finally {
  rmSync(outputDirectory, { recursive: true, force: true });
}
