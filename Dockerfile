FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts

FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV DOCKER_BUILD=true
RUN npm run build

FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS runtime-files
# The pinned amd64 base still ships BusyBox 1.38.0-r9. Verify both the digest and Alpine signature.
ADD --checksum=sha256:c052b732278c0ddae64ae49c1e1c0c0243a2657402a3dbd2028d6e75f24b1c8b https://dl-cdn.alpinelinux.org/alpine/v3.25/main/x86_64/busybox-1.38.0-r13.apk /tmp/alpine-fixes/busybox-1.38.0-r13.apk
ADD --checksum=sha256:dff14c9e59422138bc9317b8a6eedaf23aae8ed05b82b02a7d3a1dbf12cad7a4 https://dl-cdn.alpinelinux.org/alpine/v3.25/main/x86_64/busybox-binsh-1.38.0-r13.apk /tmp/alpine-fixes/busybox-binsh-1.38.0-r13.apk
ADD --checksum=sha256:5933ae84f4ad0d1e60752ff39a8016e4a649f0e6817f3cb712f82234a7e97b0f https://dl-cdn.alpinelinux.org/alpine/v3.25/main/x86_64/ssl_client-1.38.0-r13.apk /tmp/alpine-fixes/ssl_client-1.38.0-r13.apk
RUN --network=none apk --no-network add /tmp/alpine-fixes/*.apk && rm -rf /tmp/alpine-fixes
# Copy the cleaned filesystem into a new image. Package managers and their
# dependencies must also be absent from the published lower layers.
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-* /usr/local/include/node \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /usr/local/bin/yarn /usr/local/bin/yarnpkg

FROM scratch AS runtime
COPY --from=runtime-files / /
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
WORKDIR /app
COPY --from=build /app/.output ./.output
USER node
EXPOSE 3000
CMD ["/usr/local/bin/node", ".output/server/index.mjs"]
