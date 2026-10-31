import { getSubscriptionInfoFailureStatus } from "./remnawave-response.ts";
import { getRuntimeSubscriptionUrl } from "./runtime-page-config.ts";
import { normalizeSubscriptionInfo } from "./subscription-info.ts";
import { getShortUuidFromSubscriptionInfoRequest } from "./subscription-url.ts";

const REMNAWAVE_REAL_IP_HEADER = "x-remnawave-real-ip";

export async function handleSubscriptionInfo(
  request: Request,
  env: NodeJS.ProcessEnv = process.env,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const panelUrl = env.REMNAWAVE_PANEL_URL?.trim();
  const apiToken = env.REMNAWAVE_API_TOKEN?.trim();
  const shortUuid = getShortUuidFromSubscriptionInfoRequest(
    request.url,
    getRuntimeSubscriptionUrl(env),
  );

  if (!panelUrl || !apiToken) {
    return Response.json(
      { error: "Subscription service is not configured" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!shortUuid) {
    return Response.json(
      { error: "shortUuid is required" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const response = await fetcher(
    new URL(`/api/sub/${encodeURIComponent(shortUuid)}/info`, panelUrl),
    {
      headers: getRemnawaveHeaders(request, apiToken, env),
      cache: "no-store",
    },
  );

  if (!response.ok) {
    return Response.json(
      { error: "Failed to fetch subscription info" },
      {
        status: getSubscriptionInfoFailureStatus(response.status),
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  const payload = await response.json();
  return Response.json(normalizeSubscriptionInfo(payload), {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

function getRemnawaveHeaders(request: Request, apiToken: string, env: NodeJS.ProcessEnv): Headers {
  const headers = new Headers({
    Authorization: `Bearer ${apiToken}`,
    "user-agent": "Remnawave Subscription Page",
    [REMNAWAVE_REAL_IP_HEADER]: getClientIp(request),
  });

  const caddyAuthApiToken = env.CADDY_AUTH_API_TOKEN?.trim();
  if (caddyAuthApiToken) {
    headers.set("X-Api-Key", caddyAuthApiToken);
  }

  const cloudflareAccessClientId = env.CLOUDFLARE_ZERO_TRUST_CLIENT_ID?.trim();
  const cloudflareAccessClientSecret = env.CLOUDFLARE_ZERO_TRUST_CLIENT_SECRET?.trim();
  if (cloudflareAccessClientId && cloudflareAccessClientSecret) {
    headers.set("CF-Access-Client-Id", cloudflareAccessClientId);
    headers.set("CF-Access-Client-Secret", cloudflareAccessClientSecret);
  }

  const egamesCookie = env.EGAMES_COOKIE?.trim();
  if (egamesCookie) {
    headers.set("Cookie", egamesCookie);
  }

  return headers;
}

function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0]?.trim() || "127.0.0.1";
  }
  return request.headers.get("x-real-ip") ?? "127.0.0.1";
}
