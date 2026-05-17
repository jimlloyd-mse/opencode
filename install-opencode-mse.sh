#!/usr/bin/env bash
set -euo pipefail

VERSION="1.15.3-mse.1"
INSTALL_DIR="${INSTALL_DIR:-$HOME/.local/bin}"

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

# Warn if an existing opencode binary is already on PATH
if command -v opencode >/dev/null 2>&1; then
  EXISTING="$(command -v opencode)"
  echo "Warning: existing opencode found at ${EXISTING} — it will remain until you remove it."
  echo "After installing, ensure ${INSTALL_DIR} appears before $(dirname "$EXISTING") in your PATH."
fi

tar -xz -C "$INSTALL_DIR" -f "${TMPDIR}/${TARBALL}"
chmod +x "${INSTALL_DIR}/opencode"

echo ""
echo "Installed: ${INSTALL_DIR}/opencode"
echo "Version:   $("${INSTALL_DIR}/opencode" --version 2>/dev/null || echo 'unknown')"
echo ""
echo "Ensure ${INSTALL_DIR} is in your PATH:"
echo "  export PATH=\"${INSTALL_DIR}:\$PATH\""
