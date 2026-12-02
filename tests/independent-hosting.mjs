import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";

const serverDirectory = new URL("../dist/server/", import.meta.url);
const configName = process.argv.includes("--production") ? "wrangler.hirlo-production.json" : "wrangler.hirlo.json";
const config = JSON.parse(await readFile(new URL(configName, serverDirectory), "utf8"));
const chunks = (await readdir(serverDirectory, { recursive: true }))
  .filter((file) => file.endsWith(".js") && file !== config.main);
const worker = new Miniflare({
  modulesRoot: fileURLToPath(serverDirectory),
  modules: [config.main, ...chunks].map((file) => ({
    type: "ESModule",
    path: fileURLToPath(new URL(file, serverDirectory)),
  })),
  compatibilityDate: config.compatibility_date,
  compatibilityFlags: config.compatibility_flags,
  bindings: {
    ...config.vars,
    ...(config.name === "hirlo-production" ? {
      HIRLO_SCHEDULED_SEARCH_ENABLED: "true",
      APPLICATION_SCHEDULE_ENABLED: "true",
      APPLICATION_SENDING_ENABLED: "true",
      HIRLO_MAC_RELEASE: "1.0.0",
      HIRLO_WINDOWS_RELEASE: "1.0.0",
      HIRLO_APP_STORE_URL: "https://apps.apple.com/no/app/hirlo/id1234567890",
    } : {}),
  },
  d1Databases: ["DB"],
  r2Buckets: config.r2_buckets?.map(({ binding }) => binding),
});

const origin = "https://hirlo.test";
const untrustedIdentity = {
  "oai-authenticated-user-id": "synthetic-id",
  "oai-authenticated-user-email": "nobody@example.test",
};

try {
  const landing = await worker.dispatchFetch(origin + "/");
  assert.equal(landing.status, 200);
  assert.match(await landing.text(), /Hirlo/);

  const workspace = await worker.dispatchFetch(origin + "/api/workspace", { headers: untrustedIdentity });
  assert.equal(workspace.status, 401, "Standalone Worker rejects unverified Sites identity headers");
  await workspace.text();

  const login = await worker.dispatchFetch(origin + "/login");
  assert.equal(login.status, 200);
  assert.doesNotMatch(await login.text(), /action="\/auth\/chatgpt/);

  const signedOut = await worker.dispatchFetch(origin + "/auth/signed-out", { redirect: "manual" });
  assert.equal(signedOut.status, 303);
  assert.equal(signedOut.headers.get("location"), "/login");

  const auth = await worker.dispatchFetch(origin + "/auth/start", { redirect: "manual" });
  assert.equal(auth.status, 503, "An isolated build has no live authentication credentials");
  await auth.text();
  if (config.name === "hirlo-production") {
    assert.equal(config.d1_databases[0].database_name, "hirlo-production");
    assert.equal(config.r2_buckets[0].bucket_name, "hirlo-production-documents");
    const publishedPilot = config.vars.APP_URL === "https://hirlo-production.kushtrim-peci.workers.dev" &&
      config.d1_databases[0].database_id !== "00000000-0000-4000-8000-000000000000";
    assert.equal(config.workers_dev, publishedPilot);
    assert.equal(config.routes, undefined);
    assert.deepEqual(config.triggers.crons, ["*/15 * * * *", "2-57/5 * * * *", "9 * * * *"]);
    const releaseBucket = await worker.getR2Bucket("BUCKET");
    await releaseBucket.put("releases/1.0.0/Hirlo-mac.dmg", "fixture mac installer");
    await releaseBucket.put("private/example", "private fixture");
    const downloads = await worker.dispatchFetch(origin + "/download", { headers: { Cookie: "jobelai_language=en" } });
    const downloadPage = await downloads.text();
    assert.equal(downloads.status, 200);
    assert.match(downloadPage, /href="\/download\/mac"/);
    assert.doesNotMatch(downloadPage, /href="\/download\/windows"/);
    const installer = await worker.dispatchFetch(origin + "/download/mac");
    assert.equal(installer.status, 200);
    assert.equal(installer.headers.get("content-disposition"), 'attachment; filename="Hirlo-mac.dmg"');
    assert.equal(await installer.text(), "fixture mac installer");
    assert.equal((await worker.dispatchFetch(origin + "/download/windows")).status, 404);
    assert.equal((await worker.dispatchFetch(origin + "/download/private")).status, 404);
    if (config.vars.APP_URL === "https://hirlo.work") {
      for (const alias of ["www.hirlo.work", "hirlo-production.kushtrim-peci.workers.dev"]) {
        const redirect = await worker.dispatchFetch("https://" + alias + "/register?lang=nb", { redirect: "manual" });
        assert.equal(redirect.status, 307);
        assert.equal(redirect.headers.get("location"), "https://hirlo.work/register?lang=nb");
        await redirect.text();
      }
    }
    const db = await worker.getD1Database("DB");
    const migrations = new URL("../drizzle/", import.meta.url);
    for (const file of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
      const sql = await readFile(new URL(file, migrations), "utf8");
      for (const statement of sql.split("--> statement-breakpoint")) {
        if (statement.trim()) await db.prepare(statement.trim()).run();
      }
    }
    const scheduledTime = Date.parse("2026-12-02T12:15:00.000Z");
    const scheduled = await (await worker.getWorker()).scheduled({ cron: "*/15 * * * *", scheduledTime });
    assert.equal(scheduled.outcome, "ok");
    const heartbeat = await db.prepare("SELECT data FROM sync_state WHERE id = ?").bind("agent:scheduler:health").first();
    assert.deepEqual(JSON.parse(heartbeat.data), { checkedAt: new Date(scheduledTime).toISOString(), mode: "health", source: "cloudflare" });
    const search = await db.prepare("SELECT data FROM sync_state WHERE id = ?").bind("europe:service-status").first();
    assert.equal(JSON.parse(search.data).updated, 0);
    const searchTime = scheduledTime + 120000;
    const dedicatedSearch = await (await worker.getWorker()).scheduled({ cron: "2-57/5 * * * *", scheduledTime: searchTime });
    assert.equal(dedicatedSearch.outcome, "ok");
    const applications = await (await worker.getWorker()).scheduled({ cron: "*/15 * * * *", scheduledTime: scheduledTime + 900000 });
    assert.equal(applications.outcome, "ok");
    const agent = await db.prepare("SELECT data FROM sync_state WHERE id = ?").bind("agent:service").first();
    assert.equal(JSON.parse(agent.data).processed, 0);
    const bucket = await worker.getR2Bucket("BUCKET");
    await bucket.put("fixture/document.txt", "Synthetic Hirlo document");
    assert.equal(await (await bucket.get("fixture/document.txt")).text(), "Synthetic Hirlo document");
    await bucket.delete("fixture/document.txt");
    assert.equal(await bucket.get("fixture/document.txt"), null);
  }
  console.log("Hirlo Worker smoke check passed with isolated storage and no live provider calls.");
} finally {
  await worker.dispose();
}
