import { createFileRoute } from "@tanstack/react-router";

import { handleSubscriptionInfo } from "@/lib/subscription-info-handler";

export const Route = createFileRoute("/api/subscription-info")({
  server: {
    handlers: {
      GET: ({ request }) => handleSubscriptionInfo(request),
    },
  },
});
