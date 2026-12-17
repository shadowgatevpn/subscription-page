import { panelHeaders } from "./panel-headers.ts";
import { requestPanel } from "./panel-request.ts";
import { failure } from "./private-response.ts";
import { validSegment } from "./subscription-url.ts";

export { getPassthroughResponseHeaders } from "./panel-headers.ts";

const BROWSER_USER_AGENT_KEYWORDS = [
  "Mozilla",
  "Chrome",
  "Safari",
  "Firefox",
  "Opera",
  "Edge",
  "TelegramBot",
  "WhatsApp",
];

type SubscriptionPassthroughRequest = {
  shortUuid: string;
  clientType: string | undefined;
};

export function isBrowserUserAgent(userAgent: string | null): boolean {
  if (!userAgent) return false;
  return BROWSER_USER_AGENT_KEYWORDS.some((keyword) => userAgent.includes(keyword));
}

export function getSubscriptionPassthroughRequest(
  request: Request,
): SubscriptionPassthroughRequest | null {
  const url = new URL(request.url);
  const segments = url.pathname.split("/").filter(Boolean);
  const [shortUuid, clientType, extra] = segments;

  if (!shortUuid || extra) return null;
  if (shortUuid === "api" || shortUuid === "assets" || shortUuid === "src") return null;
  if (shortUuid.includes(".")) return null;

  let decodedShortUuid: string;
  let decodedClientType: string | undefined;
  try {
    decodedShortUuid = decodeURIComponent(shortUuid);
    decodedClientType = clientType ? decodeURIComponent(clientType) : undefined;
  } catch {
    return null;
  }

  const forceRaw = decodedClientType === "raw";
  if (!forceRaw && isBrowserUserAgent(request.headers.get("user-agent"))) return null;

  return {
    shortUuid: decodedShortUuid,
    clientType: decodedClientType,
  };
}

export function getUpstreamSubscriptionUrl(
  panelUrl: string,
  shortUuid: string,
  clientType?: string,
): string {
  if (!validSegment(shortUuid) || (clientType && !validSegment(clientType))) {
    throw new TypeError("Invalid subscription route");
  }
  const encodedShortUuid = encodeURIComponent(shortUuid);
  const encodedClientType = clientType ? `/${encodeURIComponent(clientType)}` : "";
  return new URL(`/api/sub/${encodedShortUuid}${encodedClientType}`, panelUrl).toString();
}

export async function handleSubscriptionPassthrough(
  request: Request,
  env: NodeJS.ProcessEnv = process.env,
  fetcher: typeof fetch = fetch,
): Promise<Response | null> {
  const route = getSubscriptionPassthroughRequest(request);
  if (!route) return null;
  if (!["GET", "HEAD"].includes(request.method)) return failure(405);
  if (!validSegment(route.shortUuid) || (route.clientType && !validSegment(route.clientType)))
    return failure(400);
  // The card endpoint normalizes a different response and has its own limits.
  if (route.clientType?.toLowerCase() === "info") return failure(400);
  const raw = route.clientType === "raw";
  const panelUrl = env.REMNAWAVE_PANEL_URL?.trim();
  const apiToken = env.REMNAWAVE_API_TOKEN?.trim();
  if (!panelUrl || !apiToken) return failure(500, "Subscription service is not configured");
  try {
    const url = new URL(
      getUpstreamSubscriptionUrl(panelUrl, route.shortUuid, raw ? undefined : route.clientType),
    );
    const headers = panelHeaders(request, env, apiToken, raw ? "raw" : "profile");
    const result = await requestPanel("profile", request, url, headers, fetcher);
    return request.method === "HEAD"
      ? new Response(null, { status: result.status, headers: result.headers })
      : result;
  } catch {
    return failure(500, "Subscription service is not configured");
  }
}
