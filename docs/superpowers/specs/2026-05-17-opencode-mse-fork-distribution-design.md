# Design: opencode MSE fork — binary distribution via dev-generic

**Date:** 2026-05-17
**Status:** Approved

## Context

The opencode fork at `3rd-party/opencode` (branch `fix-vertex-adc-perf`) fixes a performance
bug where the Google Vertex AI provider re-authenticates Application Default Credentials on every
LLM request instead of caching them. This causes significant latency on every inference call.

The fix is in two commits:
- `packages/core/src/plugin/provider/google-vertex.ts` — caches ADC in the core provider
- `packages/opencode/src/provider/provider.ts` — caches ADC in the legacy google-vertex provider

This is a temporary fix. Once the patch is merged upstream into an official opencode release,
engineers should uninstall the patched binary and reinstall via the standard method documented
in the parent Confluence page.

## Decision

Distribute patched binaries as tarballs via the `dev-generic` GAR repository in `mse-registry-1`.
No npm package publishing. No code changes to the fork beyond what's already committed.

**Why not npm (dev-npm)?** The opencode binary distribution model (platform-specific compiled
binaries via sub-packages) requires publishing 5 npm packages and modifying the launcher script.
For a temporary fix, the overhead is not justified.

**Why dev-generic?** Already used for internal binary artifact distribution. Simple `gcloud`
upload + a shell install script covers the install UX adequately for engineers who already use
gcloud daily.

## Platforms

Build and distribute for 2 targets (bun cross-compiles both from macOS):
- `darwin-arm64` (macOS Apple Silicon — all Mac developers)
- `linux-x64` (Linux x86 — all Linux developers)

darwin-x64, linux-arm64, and Linux musl variants are omitted — not used in this environment.

## Artifact layout in dev-generic

```
package:  opencode-mse
version:  1.15.3-mse.1
files:
  opencode-darwin-arm64.tar.gz
  opencode-linux-x64.tar.gz
```

Each tarball contains a single file: `opencode` (the compiled bun binary, executable).

Version `1.15.3-mse.1` signals: based on upstream `1.15.3`, MSE internal patch #1.

## Install script

`install-opencode-mse.sh` lives in the repo root of the fork. It:
1. Detects platform and arch via `uname`
2. Gets a gcloud access token
3. Downloads the appropriate tarball from dev-generic
4. Extracts `opencode` to `$INSTALL_DIR` (default: `~/.local/bin`)
5. Sets executable bit and prints confirmation

Engineers must have `gcloud` authenticated (`gcloud auth login`) before running.

## Confluence

- **New child page** under "Claude OpenCode AI Setup Guide" (page 509313058):
  Title: "OpenCode — Patched Build for Vertex AI Performance (Temporary)"
  Content: explains the bug, temporary nature, install instructions using the script, same
  opencode.json config as the parent page, and instructions to revert when upstream is fixed.

- **Parent page update** (page 509313058): add a callout panel in the "OpenCode CLI Setup"
  section (section 6) pointing to the child page, noting the performance fix.

## Build and publish workflow (one-time, from workstation)

1. `cd packages/opencode && bun run build` — builds all platforms (darwin-arm64 and linux-x64 among them)
2. Create tarballs from `dist/opencode-darwin-arm64/bin/opencode` and `dist/opencode-linux-x64/bin/opencode`
3. Upload each tarball via `gcloud artifacts generic artifacts upload` to `mse-registry-1/dev-generic`
4. Verify upload with `gcloud artifacts files list`

## Consumer workflow

```bash
# Clone the fork and run locally (preferred — avoids piping from a URL)
git clone git@github.com:jimlloyd-mse/opencode.git
bash opencode/install-opencode-mse.sh
```

The Confluence page will reference the script location directly. If the fork is later mirrored
to `etagen-internal/3rd-party/opencode`, update the clone URL accordingly.

Then configure `~/.config/opencode/opencode.json` as documented in the parent Confluence page
(google-vertex provider, project `gcp-ai-platform-1`).

## Retirement

When an official opencode release ships containing the ADC caching fix:
1. Engineers uninstall: `rm $(which opencode)`
2. Reinstall via standard method: `npm i -g opencode-ai` or `brew upgrade opencode`
3. Delete the `opencode-mse` package from dev-generic
4. Remove the child Confluence page (or mark deprecated)
5. Remove the callout from the parent page
