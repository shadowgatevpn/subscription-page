import { panelHeaders } from "./panel-headers.ts";
import { requestPanel } from "./panel-request.ts";
import { failure, privateHeaders } from "./private-response.ts";
import { normalizeSubscriptionInfo } from "./subscription-info.ts";
import { getShortUuidFromSubscriptionInfoRequest, validSegment } from "./subscription-url.ts";

export async function handleSubscriptionInfo(
  request: Request,
  env: NodeJS.ProcessEnv = process.env,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const panelUrl = env.REMNAWAVE_PANEL_URL?.trim();
  const apiToken = env.REMNAWAVE_API_TOKEN?.trim();
  if (!panelUrl || !apiToken) return failure(500, "Subscription service is not configured");
  const shortUuid = getShortUuidFromSubscriptionInfoRequest(request.url, "");
  if (!shortUuid || !validSegment(shortUuid)) return failure(400, "shortUuid is required");
  try {
    const url = new URL("/api/sub/" + encodeURIComponent(shortUuid) + "/info", panelUrl);
    const headers = panelHeaders(request, env, apiToken, "info");
    return await requestPanel("info", request, url, headers, fetcher, (data) => {
      const payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
      return Response.json(normalizeSubscriptionInfo(payload), { headers: privateHeaders() });
    });
  } catch {
    return failure(500, "Subscription service is not configured");
  }
}
