#!/usr/bin/env bash
set -euo pipefail

VERSION="1.15.3-mse.1"

# Detect platform and arch
PLATFORM="$(uname -s | tr '[:upper:]' '[:lower:]')"
ARCH="$(uname -m)"
case "$ARCH" in
  x86_64)       ARCH="x64" ;;
  aarch64|arm64) ARCH="arm64" ;;
  *)
    echo "Unsupported architecture: $ARCH" >&2
    exit 1
    ;;
esac

TARBALL="opencode-${PLATFORM}-${ARCH}.tar.gz"

# Determine install location:
#   1. INSTALL_DIR env var if explicitly set (useful for testing)
#   2. Directory of existing opencode on PATH
#   3. Fall back to ~/.local/bin
EXISTING=""
if [[ -n "${INSTALL_DIR:-}" ]]; then
  : # use the env override as-is
elif EXISTING="$(command -v opencode 2>/dev/null)"; then
  INSTALL_DIR="$(dirname "$EXISTING")"
  CURRENT_VERSION="$(opencode --version 2>/dev/null || echo '')"
  if [[ "$CURRENT_VERSION" == 0.0.0-fix-vertex-adc-perf-* ]]; then
    echo "Already running the patched build: $CURRENT_VERSION"
    echo "No action needed."
    exit 0
  fi
  echo "Found opencode at: $EXISTING (version: ${CURRENT_VERSION:-unknown})"
else
  INSTALL_DIR="$HOME/.local/bin"
  echo "opencode not found on PATH — installing to ${INSTALL_DIR}"
fi

BINARY="${INSTALL_DIR}/opencode"

echo "Platform: ${PLATFORM}-${ARCH}"
echo "Downloading ${TARBALL}..."

command -v gcloud >/dev/null 2>&1 || {
  echo "Error: gcloud CLI not found. Install Google Cloud SDK first." >&2
  exit 1
}

TMPDIR="$(mktemp -d)"
trap 'rm -rf "$TMPDIR"' EXIT

gcloud artifacts generic download \
  --project=mse-registry-1 \
  --location=us-central1 \
  --repository=dev-generic \
  --package=opencode-mse \
  --version="$VERSION" \
  --name="$TARBALL" \
  --destination="$TMPDIR"

mkdir -p "$INSTALL_DIR"

# Back up the existing binary before overwriting
if [[ -f "$BINARY" ]]; then
  echo "Backing up: ${BINARY} → ${BINARY}.original"
  mv "$BINARY" "${BINARY}.original"
fi

tar -xz -C "$INSTALL_DIR" -f "${TMPDIR}/${TARBALL}"
chmod +x "$BINARY"

echo ""
echo "Installed: ${BINARY}"
NEW_VERSION="$("$BINARY" --version 2>/dev/null || echo 'unknown')"
echo "Version:   ${NEW_VERSION}"

if [[ "$NEW_VERSION" != 0.0.0-fix-vertex-adc-perf-* ]]; then
  echo "WARNING: installed version does not look like the patched build." >&2
fi

if [[ -f "${BINARY}.original" ]]; then
  echo ""
  echo "Original binary saved to: ${BINARY}.original"
  echo "To revert: mv ${BINARY}.original ${BINARY}"
fi
