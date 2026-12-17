import { getSubscriptionInfoFailureStatus } from "./remnawave-response.ts";
import { failure } from "./private-response.ts";
import { getPassthroughResponseHeaders } from "./panel-headers.ts";

type Kind = "info" | "profile";
type Limits = Record<Kind, { bytes: number; timeoutMs: number; concurrency: number }>;

export const PANEL_LIMITS: Limits = {
  info: { concurrency: 12, bytes: 256 * 1024, timeoutMs: 6_000 },
  profile: { concurrency: 8, bytes: 4 * 1024 * 1024, timeoutMs: 12_000 },
};

class InvalidResponse extends Error {}
class BodyTooLarge extends Error {}

async function readBody(response: Response, max: number, signal: AbortSignal) {
  const reader = response.body?.getReader();
  if (!reader) throw new InvalidResponse();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  let completed = false;
  try {
    if (Number(response.headers.get("content-length")) > max) throw new BodyTooLarge();
    // Bound memory even for compressed responses or arbitrarily small chunks.
    let bytes = new Uint8Array(Math.min(max, 16384));
    let offset = 0;
    for (;;) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      const end = offset + value.byteLength;
      if (end > max) throw new BodyTooLarge();
      if (end > bytes.byteLength) {
        const larger = new Uint8Array(Math.min(max, Math.max(bytes.byteLength * 2, end)));
        larger.set(bytes);
        bytes = larger;
      }
      bytes.set(value, offset);
      offset = end;
    }
    completed = true;
    if (!offset) throw new InvalidResponse();
    return bytes.subarray(0, offset);
  } finally {
    signal.removeEventListener("abort", cancel);
    if (!completed) cancel();
    reader.releaseLock();
  }
}

export function createPanelClient(limits: Limits) {
  const active = { info: 0, profile: 0 };
  return async function requestPanel(
    kind: Kind,
    request: Request,
    url: URL,
    headers: Headers,
    fetcher: typeof fetch,
    transform?: (data: Uint8Array) => Response,
  ): Promise<Response> {
    const start = performance.now();
    const log = (result: string, response: Response) => {
      console.info(
        JSON.stringify({
          event: "panel_request",
          route: kind,
          result,
          status: response.status,
          elapsedMs: Math.round(performance.now() - start),
          time: Date.now(),
        }),
      );
      return response;
    };
    const limit = limits[kind];
    if (request.signal.aborted) return log("cancelled", failure(499));
    if (active[kind] >= limit.concurrency) return log("busy", failure(503));
    active[kind]++;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), limit.timeoutMs);
    const signal = AbortSignal.any([request.signal, controller.signal]);
    let rejectAbort: () => void;
    const aborted = new Promise<never>((_, reject) => {
      rejectAbort = () => reject(new InvalidResponse());
      signal.addEventListener("abort", rejectAbort, { once: true });
    });
    try {
      const load = async () => {
        const response = await fetcher(url, {
          headers,
          signal,
          cache: "no-store",
          redirect: "manual",
        });
        if (
          signal.aborted ||
          response.status !== 200 ||
          /(?:text\/html|application\/xhtml)/i.test(response.headers.get("content-type") ?? "")
        ) {
          void response.body?.cancel().catch(() => {});
          const status =
            kind === "profile" && [403, 410, 429].includes(response.status)
              ? response.status
              : getSubscriptionInfoFailureStatus(response.status);
          return failure(status);
        }
        const data = await readBody(response, limit.bytes, signal);
        return transform
          ? transform(data)
          : new Response(data, { headers: getPassthroughResponseHeaders(response.headers) });
      };
      const response = await Promise.race([load(), aborted]);
      return log(response.ok ? "ok" : "upstream", response);
    } catch (error) {
      if (request.signal.aborted) return log("cancelled", failure(499));
      if (controller.signal.aborted) return log("timeout", failure(504));
      return log(error instanceof BodyTooLarge ? "oversize" : "invalid", failure(502));
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", rejectAbort!);
      active[kind]--;
    }
  };
}

export const requestPanel = createPanelClient(PANEL_LIMITS);
