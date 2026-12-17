import { createStart, createMiddleware } from "@tanstack/react-start";

import { renderFailure } from "./lib/private-render";
import { reportRenderError } from "./lib/private-response";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    reportRenderError("middleware");
    return renderFailure();
  }
});

export const startInstance = createStart(() => ({
  requestMiddleware: [errorMiddleware],
}));
