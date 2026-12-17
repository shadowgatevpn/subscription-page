import { renderErrorPage } from "./error-page.ts";
import { failure, privateHeaders, privateResponse, reportRenderError } from "./private-response.ts";

export function renderFailure() {
  return new Response(renderErrorPage(), {
    status: 500,
    headers: privateHeaders({ "content-type": "text/html; charset=utf-8" }),
  });
}

export async function renderSubscription(
  render: () => Promise<Response> | Response,
  api = false,
): Promise<Response> {
  try {
    const response = await render();
    if (response.status < 500) return privateResponse(response);
    // h3 can turn thrown errors into JSON that includes request or exception details.
    void response.body?.cancel().catch(() => {});
    if (api) return failure(response.status);
  } catch {
    // Exception values and stacks may include full subscription URLs.
  }
  reportRenderError("ssr");
  return api ? failure(500) : renderFailure();
}
