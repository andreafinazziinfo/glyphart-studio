#!/usr/bin/env bash
# Runs the golden-frame (and optionally the whole E2E) suite inside the official Playwright image, which ships
# the same Chromium build that CI installs for the pinned @playwright/test version (TD-022).
#
#   npm run test:golden:docker                # e2e/golden only
#   npm run test:golden:docker -- e2e         # whole E2E suite
#   UPDATE_GOLDEN=1 npm run test:golden:docker  # regenerate baselines (still: commit only CI-generated ones)
#
# Needs Docker (or Podman with the `docker` alias). Nothing is installed on the host: node_modules lives in a
# named volume so the Linux-only binaries never mix with the host ones.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

if ! command -v docker >/dev/null 2>&1; then
  echo "docker not found: install Docker Desktop (or Podman) and retry." >&2
  exit 127
fi

# Keep the image tag in lock-step with the locked Playwright version: a different Chromium build would
# rasterise differently and make the baselines meaningless.
PW_VERSION="$(node -p "require('@playwright/test/package.json').version")"
IMAGE="${PLAYWRIGHT_IMAGE:-mcr.microsoft.com/playwright:v${PW_VERSION}-noble}"
TARGET="${1:-e2e/golden}"
PORT="${PLAYWRIGHT_PORT:-4173}"

echo "Using ${IMAGE} (Playwright ${PW_VERSION}), target: ${TARGET}"

docker run --rm --init --ipc=host \
  -e CI= \
  -e UPDATE_GOLDEN="${UPDATE_GOLDEN:-}" \
  -e PLAYWRIGHT_PORT="${PORT}" \
  -v "$(pwd)":/work \
  -v glyphart-golden-node-modules:/work/node_modules \
  -w /work \
  "${IMAGE}" \
  bash -lc "npm ci --no-audit --no-fund && npm run build && npx playwright test ${TARGET} --retries=0"
