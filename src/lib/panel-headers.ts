import { isIP } from "node:net";
import { privateHeaders } from "./private-response.ts";

const CLIENT_HEADERS = [
  "accept",
  "user-agent",
  "x-hwid",
  "x-device-model",
  "x-device-os",
  "x-ver-os",
  "x-device-os-version",
];

const PROFILE_HEADERS = [
  "content-type",
  "content-disposition",
  "subscription-userinfo",
  "subscription-refill-date",
  "profile-title",
  "profile-update-interval",
  "profile-web-page-url",
  "support-url",
  "announce",
  "announce-url",
  "routing",
  "x-hwid-active",
  "x-hwid-limit",
  "x-hwid-not-supported",
  "x-hwid-max-devices-reached",
];

function select(input: Headers, permitted: string[]) {
  const headers = new Headers();
  for (const key of permitted) {
    const value = input.get(key);
    if (value !== null) headers.set(key, value);
  }
  return headers;
}

export function getPassthroughResponseHeaders(input: Headers): Headers {
  return privateHeaders(select(input, PROFILE_HEADERS));
}

function clientIp(request: Request, env: NodeJS.ProcessEnv) {
  // Opt in only on a listener reachable exclusively from the sanitized proxy.
  if (env.REMNAWAVE_TRUST_PROXY !== "traefik") return "127.0.0.1";
  const proxyIp = request.headers.get("x-real-ip");
  const last = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return proxyIp && proxyIp === last && isIP(proxyIp) ? proxyIp : "127.0.0.1";
}

export function panelHeaders(
  request: Request,
  env: NodeJS.ProcessEnv,
  token: string,
  mode: "info" | "profile" | "raw",
): Headers {
  const headers = mode === "info" ? new Headers() : select(request.headers, CLIENT_HEADERS);
  if (mode === "raw" || !headers.has("accept")) headers.set("accept", "*/*");
  if (mode === "raw" || !headers.has("user-agent")) {
    headers.set(
      "user-agent",
      mode === "raw" ? "Remnawave Subscription Page Raw" : "Remnawave Subscription Page",
    );
  }
  headers.set("authorization", "Bearer " + token);
  headers.set("x-remnawave-real-ip", clientIp(request, env));
  const caddy = env.CADDY_AUTH_API_TOKEN?.trim();
  if (caddy) headers.set("x-api-key", caddy);
  const id = env.CLOUDFLARE_ZERO_TRUST_CLIENT_ID?.trim();
  const secret = env.CLOUDFLARE_ZERO_TRUST_CLIENT_SECRET?.trim();
  if (id && secret) {
    headers.set("cf-access-client-id", id);
    headers.set("cf-access-client-secret", secret);
  }
  const cookie = env.EGAMES_COOKIE?.trim();
  if (cookie) headers.set("cookie", cookie);
  return headers;
}
