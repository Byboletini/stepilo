import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";
import { usesSitesIdentity } from "../lib/hosting";

const worker = {
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const incoming = new URL(request.url);
    if (!usesSitesIdentity && env.APP_URL === "https://hirlo.work" &&
        ["www.hirlo.work", "hirlo-production.kushtrim-peci.workers.dev"].includes(incoming.hostname)) {
      return Response.redirect("https://hirlo.work" + incoming.pathname + incoming.search, 307);
    }
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    return runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
  },
  async scheduled(controller: ScheduledController, env: Cloudflare.Env) {
    if (usesSitesIdentity) return;

    if (controller.cron === "*/15 * * * *") {
      if (!env.DB) throw new Error("Hirlo's scheduled checks require a database.");
      const checkedAt = new Date(controller.scheduledTime).toISOString();
      await env.DB.prepare("INSERT INTO sync_state (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data")
        .bind("agent:scheduler:health", JSON.stringify({ checkedAt, mode: "health", source: "cloudflare" })).run();
    }

    if (env.HIRLO_SCHEDULED_SEARCH_ENABLED !== "true") return;

    if (controller.cron === "7 3 * * *") {
      const { worldCatalogMaintenance } = await import("../lib/world-catalog");
      const result = await worldCatalogMaintenance();
      if ("error" in result) throw new Error(result.error);
    } else if (controller.cron === "*/15 * * * *") {
      const { syncScheduled } = await import("../lib/search");
      await syncScheduled({ maxProfiles: 1, scanLimit: 15 });
    }
  },
};

export default worker;
