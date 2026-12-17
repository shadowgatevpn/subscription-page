import { renderSubscription } from "./lib/private-render";
import { handleSubscriptionPassthrough } from "./lib/subscription-passthrough";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const direct = await handleSubscriptionPassthrough(request);
    if (direct) return direct;
    return renderSubscription(async () => {
      const handler = await getServerEntry();
      return handler.fetch(request, env, ctx);
    }, new URL(request.url).pathname.startsWith("/api/"));
  },
};
