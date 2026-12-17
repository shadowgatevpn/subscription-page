/** Re-apply at the last response boundary, after upstream header selection. */
export function privateHeaders(initial?: HeadersInit): Headers {
  const headers = new Headers(initial);
  headers.set("cache-control", "private, no-store, max-age=0");
  headers.set("cdn-cache-control", "no-store");
  headers.set("surrogate-control", "no-store");
  headers.set("pragma", "no-cache");
  headers.set("expires", "0");
  headers.set("referrer-policy", "no-referrer");
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-robots-tag", "noindex, nofollow, noarchive");
  for (const key of ["etag", "last-modified", "report-to", "reporting-endpoints", "nel"]) {
    headers.delete(key);
  }
  return headers;
}

export function privateResponse(response: Response): Response {
  return new Response(response.body, {
    status: response.status,
    headers: privateHeaders(response.headers),
  });
}

export function failure(status: number, message = "Subscription unavailable"): Response {
  return Response.json({ error: message }, { status, headers: privateHeaders() });
}

export function reportRenderError(route: "ssr" | "root" | "middleware") {
  console.error(JSON.stringify({ event: "render_error", route, time: Date.now() }));
}
