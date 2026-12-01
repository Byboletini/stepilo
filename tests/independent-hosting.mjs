import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";

const serverDirectory = new URL("../dist/server/", import.meta.url);
const config = JSON.parse(await readFile(new URL("wrangler.hirlo.json", serverDirectory), "utf8"));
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
  bindings: config.vars,
  d1Databases: ["DB"],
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
  assert.equal(auth.status, 503, "Staging keeps live authentication disabled");
  await auth.text();
  console.log("Hirlo Worker smoke check passed with isolated storage and no live provider calls.");
} finally {
  await worker.dispose();
}
