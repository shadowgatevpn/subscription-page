# Subscription Page

Minimal VPN subscription landing page built with TanStack Start, React, Vite, Tailwind CSS, and shadcn-style UI components.

The page is intended to be served as a branded subscription helper:

- show current subscription status and traffic from Remnawave;
- copy, import, and serve the subscription link for supported clients;
- provide platform-specific download links;
- keep Remnawave API credentials on the server side only.

## Architecture

The frontend renders the UI from `src/routes/index.tsx`.

For browser requests, subscription card data is loaded through a local server route:

```text
Browser -> GET /api/subscription-info?shortUuid={shortUuid} -> Remnawave GET /api/sub/{shortUuid}/info
```

Both handlers read the public subscription endpoints using the short ID in the request. The server discards client authorization headers and ignores any legacy `REMNAWAVE_API_TOKEN`. Use a separate credential for operator tools.

For VPN client requests, short subscription URLs are proxied before the React page
renders:

```text
VPN client -> GET /{shortUuid} -> Remnawave GET /api/sub/{shortUuid}
VPN client -> GET /{shortUuid}/{clientType} -> Remnawave GET /api/sub/{shortUuid}/{clientType}
```

The server keeps Remnawave response headers such as `subscription-userinfo`,
`profile-title`, and `routing`, so clients like Happ can import the same
subscription URL that opens the web page in a browser.

For short subscription URLs such as `/<shortUuid>`, the `shortUuid` is read from
the route and sent to `/api/subscription-info`. The API returns 400 for a
missing identifier. Outside demo mode, `/` follows the not-found policy.
Keep only a public template in `SUBSCRIPTION_URL` and `VITE_SUBSCRIPTION_URL`.
Both are visible to every browser. Never put a real profile link there.

## Browser privacy

The production build serves Geist and Inter from its own origin. Opening a
subscription does not contact a font provider. The browser test blocks and
reports any off-site request while loading two profiles and both error pages.
It also checks Cyrillic and Latin font loading, connection hints and the
profile passed to the selected client. Downloads and imports still require
a user action.

The font packages include the SIL Open Font License. Keep
[Geist](public/licenses/geist.txt) and [Inter](public/licenses/inter.txt)
in sync with the pinned packages when updating them.

## Raw Subscription URL

Use the local `raw` suffix when a client must receive the standard Base64
subscription instead of an automatically selected JSON or YAML format:

```text
https://subs.example.com/<shortUuid>/raw
```

The subscription page handles `raw` locally. It requests the base Remnawave
subscription endpoint without forwarding `/raw` as a client type and uses a
neutral upstream user agent so Remnawave selects its `XRAY_BASE64` fallback.
The ordinary `/<shortUuid>` URL keeps its existing browser and client-specific
format selection.

## Direct connections

Before import, the page explains when a service can see the subscriber’s
public IP address. Users can expand the notice to see the service groups
covered by split routing. A single URI does not carry the full profile’s
routing rules.

The notice uses local translations and makes no network requests. When
changing the direct service list or a profile’s exceptions, review all four
translations in `src/lib/i18n.ts` and update `src/lib/routing-notice.test.ts`
in the same release. The browser check covers keyboard navigation, placement
before import and mobile widths in each language.

## Environment

Required server-side variables:

| Variable | Purpose |
| --- | --- |
| `REMNAWAVE_PANEL_URL` | Base URL of the Remnawave panel, for example `https://panel.example.com`. |

Public UI variables:

| Variable | Purpose |
| --- | --- |
| `VITE_SUBSCRIPTION_URL` | Build-time fallback public subscription URL/template shown, copied, and used for client import buttons on `/` when runtime `SUBSCRIPTION_URL` is unset. On `/<shortUuid>`, the visible route replaces the last path segment for copy/import buttons and for `/api/subscription-info?shortUuid=...`. If both values are empty, subscription copy/import buttons are hidden on `/`. |
| `VITE_PAGE_TITLE` | Header/title shown in the UI. Defaults to `Subscription`. |
| `VITE_SUPPORT_URL` | Build-time fallback support link shown as the Telegram/support button if runtime `SUPPORT_URL` is unset. |
| `VITE_SUBSCRIPTION_NOT_FOUND_REDIRECT_URL` | Build-time fallback browser redirect URL used when subscription info cannot be loaded and runtime `SUBSCRIPTION_NOT_FOUND_REDIRECT_URL` is unset. If both values are empty, the page stays open and shows the subscription card with the failed-load state. |
| `VITE_NOT_FOUND_REDIRECT_URL` | Build-time fallback browser redirect URL used for unmatched 404 routes when runtime `NOT_FOUND_REDIRECT_URL` is unset. If both values are empty, the built-in 404 page is shown. |
| `VITE_USE_MOCK_SUBSCRIPTION_INFO` | Optional static/demo mode. Set to `true`, `1`, or `yes` to show bundled mock subscription data instead of calling `/api/subscription-info`. Used by the GitHub Pages workflow. |

Optional variables:

| Variable | Purpose |
| --- | --- |
| `SUPPORT_URL` | Runtime support link shown as the Telegram/support button. Preferred for Docker/Dokploy because it is read from the running container environment through `/api/page-config`. If both `SUPPORT_URL` and `VITE_SUPPORT_URL` are empty, the support button is hidden. |
| `SUBSCRIPTION_URL` | Runtime public template for copy and import buttons. Preferred over `VITE_SUBSCRIPTION_URL`. |
| `SUBSCRIPTION_NOT_FOUND_REDIRECT_URL` | Runtime browser redirect URL used when subscription info cannot be loaded. Preferred over `VITE_SUBSCRIPTION_NOT_FOUND_REDIRECT_URL`. |
| `NOT_FOUND_REDIRECT_URL` | Runtime browser redirect URL used for unmatched 404 routes. Preferred over `VITE_NOT_FOUND_REDIRECT_URL`. |
| `CADDY_AUTH_API_TOKEN` | Optional `X-Api-Key` header for protected panel access. |
| `CLOUDFLARE_ZERO_TRUST_CLIENT_ID` | Optional Cloudflare Access client id. |
| `CLOUDFLARE_ZERO_TRUST_CLIENT_SECRET` | Optional Cloudflare Access client secret. |
| `EGAMES_COOKIE` | Optional cookie forwarded to the panel. |

### Build-Time vs Runtime

Variables prefixed with `VITE_` are build-time client configuration. They are
read by Vite during `npm run build` and baked into the browser bundle. Changing
them in a running Docker/Dokploy container does not affect the already-built UI;
rebuild and redeploy the image after changing a `VITE_*` value.

Server-side variables without the `VITE_` prefix are read by the running server
process. In this app, `SUPPORT_URL`, `SUBSCRIPTION_URL`,
`SUBSCRIPTION_NOT_FOUND_REDIRECT_URL`, and `NOT_FOUND_REDIRECT_URL` are runtime
overrides: the browser fetches public UI values from `/api/page-config`, and
server routes read the same running process environment. They can be changed in
the container environment without rebuilding the image. Their `VITE_*`
counterparts remain build-time fallbacks and are useful for static builds or as
image defaults.

`VITE_PAGE_TITLE` and `VITE_USE_MOCK_SUBSCRIPTION_INFO` remain build-time
settings. To change those in production, set the value before building the image
and redeploy it.

Example:

```bash
REMNAWAVE_PANEL_URL=https://panel.example.com
SUBSCRIPTION_URL=https://vpn.example.com/placeholder
VITE_PAGE_TITLE=Intezya VPN
SUPPORT_URL=https://t.me/support
SUBSCRIPTION_NOT_FOUND_REDIRECT_URL=https://example.com/support/subscription-not-found
NOT_FOUND_REDIRECT_URL=https://example.com/
VITE_USE_MOCK_SUBSCRIPTION_INFO=false
```

## Subscription Load Failure

On a short route, the browser requests `/api/subscription-info?shortUuid=<shortUuid>`. If the request fails because
the subscription cannot be fetched from Remnawave, the page checks
`SUBSCRIPTION_NOT_FOUND_REDIRECT_URL`, then falls back to
`VITE_SUBSCRIPTION_NOT_FOUND_REDIRECT_URL`.

- If the variable contains a URL, the browser navigates to that URL.
- If the variable is empty or unset, the user remains on the page and the subscription
  card shows the failed-load state.

## Route Not Found Redirect

Unmatched browser routes, including `/` when root rendering is disabled, use the
root 404 component. If `NOT_FOUND_REDIRECT_URL` contains a URL, the browser
navigates to that URL. If it is empty or unset, the page falls back to
`VITE_NOT_FOUND_REDIRECT_URL`; if both values are empty, the original 404 page is
shown.

## GitHub Pages

The repository includes `.github/workflows/pages.yml` for a static GitHub Pages
deployment. The workflow runs on pushes to `main` and on manual dispatch, builds
the app with `npm run build`, and uploads `dist/client` through the official
GitHub Pages artifact/deploy actions.

TanStack Start normally builds a server-rendered app, so the Pages workflow also
runs `node scripts/create-pages-index.mjs` after the build. That script creates
static `index.html`, `404.html`, and `.nojekyll` files in `dist/client` around
the generated client bundle.

GitHub Pages cannot run the TanStack Start server route
`/api/subscription-info`, so the workflow sets:

```bash
VITE_USE_MOCK_SUBSCRIPTION_INFO=true
```

In that mode the page shows bundled demo subscription data and does not call the
server route. Normal non-Pages builds leave this variable unset and continue to
load real Remnawave data through `/api/subscription-info`.

For the repository site `https://shadowgatevpn.github.io/subscription-page/`, the
workflow also builds assets with the `/subscription-page/` base path. Before the
first deployment, set the repository Pages source to **GitHub Actions** in
GitHub repository settings.

## Docker Image Publishing

The repository includes `.github/workflows/docker.yml` for building and pushing a
Docker image to GitHub Container Registry:

```text
ghcr.io/shadowgatevpn/subscription-page
```

Publishing requires successful validation on `main` or a protected version tag
matching `v*`. The same restriction applies to manual dispatch. It authenticates to `ghcr.io` with the built-in `GITHUB_TOKEN`, so no
registry secret is required. It publishes tags from the branch/tag name, a
`sha-<commit>` tag, and `latest` for the default branch.

The image is built from the root `Dockerfile`. The Docker build sets
`DOCKER_BUILD=true`, which makes `vite.config.ts` produce a Nitro `node-server`
output under `.output`. The runtime image serves that output on `PORT`, defaulting
to `3000`.

## Release checks and rollback

Use Node.js 22 and Chrome. Set `CHROME_BIN` if Chrome is outside
`/usr/bin/google-chrome`. Run the following in a clean checkout.

```bash
node scripts/check-release.mjs
npm ci --ignore-scripts
node --experimental-strip-types --test --test-concurrency=2 'src/**/*.test.ts' 'src/**/*.test.mjs'
node_modules/.bin/tsc --noEmit
DOCKER_BUILD=true npm run build
node scripts/check-subscriptions.mjs
```

The last check starts the compiled server and a synthetic panel on loopback.
It checks two independent users, the browser handoff to Happ, raw and named
formats, errors, request cancellation and recovery. External requests are
blocked in the browser fixture. No panel token or user data is required.

| Per process | Requests in flight | Decoded bytes | Deadline |
| --- | ---: | ---: | ---: |
| Subscription card | 12 | 256 KiB | 6 s |
| Client profile | 8 | 4 MiB | 12 s |

Each process accepts up to 35 MiB of decoded payloads across the two pools
before allowing for buffers, encoding and JSON overhead. Small cards have
their own pool so slow downloads cannot exhaust it. The server buffers each
profile before sending it so the client never imports a truncated profile.
Excess concurrency returns 503, a deadline returns 504, and malformed or
oversized data returns 502. The server cancels on disconnect and never retries.
The browser gives each card and configuration request ten seconds.

Personal responses and errors carry private no-store headers and a no-referrer
policy. Exclude paths and query strings from access logs, tracing and analytics.
Keep shared caches disabled on all subscription routes. The server forwards
only the device and format headers listed in `src/lib/panel-headers.ts`.
By default the upstream address field is loopback. Set
`REMNAWAVE_TRUST_PROXY=traefik` only if a network policy restricts the listener
to a proxy that replaces both forwarding headers. The real IP must match the
last forwarding hop. Never use these headers as authorization.

Update all three Node image digests together after reviewing the upstream
manifest and the linux/amd64 image. The published platform is linux/amd64.
The pinned base ships BusyBox 1.38.0-r9. Until the base includes the fix,
use the three matching x86_64 packages from the Alpine 3.25 main repository.
Check their signatures with the base image’s trusted keys, record their
SHA-256 digests in the Dockerfile and update the package versions in
`scripts/check-release.mjs`. BuildKit verifies the downloads and apk checks
the signatures offline. If Alpine removes a file, review a newer signed set
or update the base and verify its installed versions before removing the pins.

Resolve each action release to its full
verified commit and update the version comment. Only the Docker publish job
can write packages. Only the Pages deploy job gets Pages and OIDC write access.
The release job pushes an untagged OCI index, pulls its linux/amd64 image,
and checks the image as an unprivileged user. The runtime keeps Node and
the Alpine package database. It excludes npm, Corepack and Yarn from all
published layers. Trivy scans the saved image without registry credentials
or access to the Docker socket. A failed scan or a HIGH or CRITICAL finding
stops tag promotion. The job tags the original index, preserving its SBOM
and provenance. Update the scanner and SBOM generator by digest as well.

For each deploy record the Git revision, workflow run, image index, selected
linux/amd64 manifest, configuration digest, SBOM, provenance and scan results.
Compare Docker's image ID with the platform configuration and its repository
digest with the published reference. Keep the previous pinned image and
configuration available for rollback. Deploy to one replica at a time and
check a synthetic profile, the browser card and the fallback route before
continuing. If any check fails, restore the previous pair and repeat checks.

## Development

Install dependencies:

```bash
npm install
```

Start the dev server:

```bash
npm run dev
```

Build for production:

```bash
npm run build
```

Preview a production build:

```bash
npm run preview
```

## Verification

Run lint:

```bash
npm run lint
```

Run focused assertion tests:

```bash
node_modules/.bin/tsx src/lib/i18n.test.ts
node_modules/.bin/tsx src/lib/pages-build.test.ts
node_modules/.bin/tsx src/lib/subscription-info.test.ts
node_modules/.bin/tsx src/lib/not-found-redirect.test.ts
node_modules/.bin/tsx src/lib/subscription-redirect.test.ts
node_modules/.bin/tsx src/lib/subscription-passthrough.test.ts
node_modules/.bin/tsx src/lib/subscription-url.test.ts
```

Run TypeScript checking:

```bash
node_modules/.bin/tsc --noEmit
```

## Important Files

| Path | Responsibility |
| --- | --- |
| `Dockerfile` | Multi-stage Node image for the server-rendered subscription page. |
| `.dockerignore` | Keeps local build output and dependencies out of Docker build context. |
| `src/routes/index.tsx` | Main subscription page UI. |
| `src/routes/api/subscription-info.ts` | Server-only Remnawave subscription info proxy. |
| `src/lib/mock-subscription-info.ts` | Static demo subscription data used by GitHub Pages builds. |
| `src/lib/pages-build.ts` | GitHub Pages base path and env-flag helpers. |
| `src/lib/not-found-redirect.ts` | Decides whether unmatched 404 routes should redirect the browser. |
| `src/lib/subscription-passthrough.ts` | Proxies non-browser short subscription URL requests to Remnawave. |
| `src/lib/subscription-info.ts` | Normalizes Remnawave response into card data. |
| `src/lib/subscription-redirect.ts` | Decides whether a failed subscription load should redirect the browser. |
| `src/lib/subscription-url.ts` | Extracts `shortUuid` from the configured subscription URL. |
| `src/lib/i18n.ts` | UI translations. |
| `src/page-config.ts` | Public page configuration from `VITE_*` env values. |
| `scripts/create-pages-index.mjs` | Creates static Pages entry files around the TanStack Start client bundle. |

## Security Notes

- Remove `REMNAWAVE_API_TOKEN` from the runtime environment after verifying both handlers on the new image. Keep the prior configuration in the protected rollback snapshot until all replicas have migrated.
- Do not prefix secrets with `VITE_`; Vite exposes `VITE_*` variables to browser code.
- The browser requests card data through `/api/subscription-info` on its own origin.
- The server returns only the card fields needed by the page.
