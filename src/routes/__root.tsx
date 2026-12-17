import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportRenderError } from "../lib/private-response";
import { getClientNotFoundRedirectUrl } from "../lib/client-page-config";
import {
  getNotFoundRedirectUrl,
  getNotFoundRenderMode,
  redirectNotFoundPath,
} from "../lib/not-found-redirect";
import type { RuntimePageConfig } from "../lib/runtime-page-config";
import { Toaster } from "@/components/ui/sonner";
import { NOT_FOUND_REDIRECT_URL, PAGE_TITLE } from "@/page-config";

export function NotFoundComponent() {
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimePageConfig | null | undefined>(
    undefined,
  );
  const redirectUrl =
    runtimeConfig === undefined
      ? undefined
      : getNotFoundRedirectUrl(getClientNotFoundRedirectUrl(runtimeConfig, NOT_FOUND_REDIRECT_URL));
  const renderMode = getNotFoundRenderMode(runtimeConfig !== undefined, redirectUrl);

  useEffect(() => {
    let cancelled = false;

    const controller = new AbortController();
    const deadline = window.setTimeout(() => controller.abort(), 10_000);
    fetch("/api/page-config", {
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Failed to fetch page config");
        return (await response.json()) as RuntimePageConfig;
      })
      .then((data) => {
        if (cancelled) return;
        setRuntimeConfig(data);
      })
      .catch(() => {
        if (cancelled) return;
        setRuntimeConfig(null);
      })
      .finally(() => window.clearTimeout(deadline));

    return () => {
      cancelled = true;
      window.clearTimeout(deadline);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (runtimeConfig === undefined) return;
    redirectNotFoundPath(
      window.location,
      getClientNotFoundRedirectUrl(runtimeConfig, NOT_FOUND_REDIRECT_URL),
    );
  }, [runtimeConfig]);

  if (renderMode !== "not-found") {
    return null;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  useEffect(() => {
    reportRenderError("root");
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}
export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "referrer", content: "no-referrer" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: `${PAGE_TITLE} — VPN` },
      { name: "description", content: "Manage your VPN subscription and install the client app." },
      { property: "og:title", content: `${PAGE_TITLE} — VPN` },
      {
        property: "og:description",
        content: "Manage your VPN subscription and install the client app.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:site", content: "@Lovable" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Inter:wght@400;500;600;700&subset=cyrillic,cyrillic-ext,latin,latin-ext&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  useEffect(() => {
    if (import.meta.env.DEV) {
      void import("react-grab");
    }
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <Toaster />
    </QueryClientProvider>
  );
}
