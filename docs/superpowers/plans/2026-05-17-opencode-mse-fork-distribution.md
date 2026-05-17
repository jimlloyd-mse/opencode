# opencode MSE Fork — Binary Distribution via dev-generic

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build patched opencode binaries for darwin-arm64 and linux-x64, upload them as tarballs to the `dev-generic` GAR registry in `mse-registry-1`, write an install script, and document the install process in Confluence.

**Architecture:** No code changes to the opencode fork itself. The build system (`bun run build`) already supports cross-compilation. We extract the two platform binaries we need from the build output, package them as tarballs, and upload them to GAR using `gcloud artifacts generic upload`. An install shell script handles platform detection and download. Confluence gets a new child page with install instructions and a callout on the parent page.

**Tech Stack:** bun (build), gcloud CLI (artifact upload/download), bash (install script), `gitj confluence` / `gitj api confluence` (Confluence updates via Confluence Cloud REST API v2)

---

## File Map

| Action | Path |
|---|---|
| Create | `install-opencode-mse.sh` (fork root) |
| Already exists | `docs/superpowers/specs/2026-05-17-opencode-mse-fork-distribution-design.md` |
| Create | `docs/superpowers/plans/2026-05-17-opencode-mse-fork-distribution.md` (this file) |
| Transient | `/tmp/opencode-darwin-arm64.tar.gz` |
| Transient | `/tmp/opencode-linux-x64.tar.gz` |
| Confluence new | Child page under 509313058 — "OpenCode — Patched Build for Vertex AI Performance (Temporary)" |
| Confluence update | Parent page 509313058 — add callout in section 6 |

---

## Context You Need

- **Repo location:** `/Users/jim.lloyd/gitlab/3rd-party/opencode/`
- **Branch:** `fix-vertex-adc-perf`
- **GAR project:** `mse-registry-1`, location `us-central1`, repository `dev-generic`
- **Package/version in GAR:** `opencode-mse` / `1.15.3-mse.1`
- **Confluence space:** `DEVOPS` (space ID `35029542`)
- **Confluence parent page ID:** `509313058` (Claude OpenCode AI Setup Guide)
- **tooling:** `gitj confluence` / `gitj api confluence` — already configured with auth; `--raw` flag skips `/wiki/api/v2` prefix for v1 API access
- **bun:** run from workspace root or from `packages/opencode` — the build script uses `process.chdir(dir)` internally so either works; use `packages/opencode` to be explicit

---

## Task 1: Build the platform binaries

**Files:**
- Working dir: `/Users/jim.lloyd/gitlab/3rd-party/opencode/packages/opencode`

- [ ] **Step 1: Confirm you are on the right branch**

```bash
git -C /Users/jim.lloyd/gitlab/3rd-party/opencode branch --show-current
```

Expected output: `fix-vertex-adc-perf`

- [ ] **Step 2: Run the full build**

```bash
cd /Users/jim.lloyd/gitlab/3rd-party/opencode/packages/opencode
bun run build
```

This cross-compiles all platform targets. It will take several minutes. It embeds the web UI by default.  Expected output ends with lines like:
```
building opencode-darwin-arm64
Smoke test passed: 1.15.3
building opencode-linux-x64
...
```

- [ ] **Step 3: Verify the two binaries we need exist and the darwin one runs**

```bash
ls -lh dist/opencode-darwin-arm64/bin/opencode dist/opencode-linux-x64/bin/opencode
./dist/opencode-darwin-arm64/bin/opencode --version
```

Expected: both files exist (each will be tens of MB), and `--version` prints `1.15.3`.

---

## Task 2: Package the binaries as tarballs

**Files:**
- Working dir: `/Users/jim.lloyd/gitlab/3rd-party/opencode/packages/opencode`

- [ ] **Step 1: Create the two tarballs**

```bash
tar -czf /tmp/opencode-darwin-arm64.tar.gz \
  -C dist/opencode-darwin-arm64/bin opencode

tar -czf /tmp/opencode-linux-x64.tar.gz \
  -C dist/opencode-linux-x64/bin opencode
```

- [ ] **Step 2: Verify each tarball contains exactly one file named `opencode`**

```bash
tar -tzf /tmp/opencode-darwin-arm64.tar.gz
tar -tzf /tmp/opencode-linux-x64.tar.gz
```

Expected output for each:
```
opencode
```

---

## Task 3: Upload tarballs to dev-generic

**Note on permissions:** Your personal gcloud account needs `roles/artifactregistry.writer` on `dev-generic` in `mse-registry-1`, or Project Editor/Owner access. If the upload returns 403, ask DevOps to grant write access to your account for this repository, or use the `eta-publisher` service account key.

- [ ] **Step 1: Confirm gcloud is authenticated and targeting the right project**

```bash
gcloud auth print-access-token --project=mse-registry-1 > /dev/null && echo "auth ok"
gcloud config get-value project
```

Expected: `auth ok` and your active project (doesn't have to be `mse-registry-1` — the `--project` flag below overrides it).

- [ ] **Step 2: Upload the darwin-arm64 tarball**

```bash
gcloud artifacts generic upload \
  --project=mse-registry-1 \
  --location=us-central1 \
  --repository=dev-generic \
  --package=opencode-mse \
  --version=1.15.3-mse.1 \
  --source=/tmp/opencode-darwin-arm64.tar.gz
```

Expected: `Uploading file...` followed by success message.

- [ ] **Step 3: Upload the linux-x64 tarball**

```bash
gcloud artifacts generic upload \
  --project=mse-registry-1 \
  --location=us-central1 \
  --repository=dev-generic \
  --package=opencode-mse \
  --version=1.15.3-mse.1 \
  --source=/tmp/opencode-linux-x64.tar.gz
```

- [ ] **Step 4: Verify both files appear in GAR**

```bash
gcloud artifacts files list \
  --project=mse-registry-1 \
  --location=us-central1 \
  --repository=dev-generic \
  --package=opencode-mse
```

Expected: two rows, one for each tarball, both at version `1.15.3-mse.1`.

---

## Task 4: Write the install script

**Files:**
- Create: `/Users/jim.lloyd/gitlab/3rd-party/opencode/install-opencode-mse.sh`

- [ ] **Step 1: Write the install script**

Create `/Users/jim.lloyd/gitlab/3rd-party/opencode/install-opencode-mse.sh` with exactly this content:

```bash
#!/usr/bin/env bash
set -euo pipefail

VERSION="1.15.3-mse.1"
REGISTRY="https://us-central1-generic.pkg.dev/mse-registry-1/dev-generic"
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
URL="${REGISTRY}/opencode-mse/${VERSION}/${TARBALL}"

echo "Platform: ${PLATFORM}-${ARCH}"
echo "Downloading ${TARBALL}..."

TOKEN="$(gcloud auth print-access-token 2>/dev/null)" || {
  echo "Error: gcloud auth failed. Run: gcloud auth login --update-adc" >&2
  exit 1
}

mkdir -p "$INSTALL_DIR"

# Warn if an existing opencode binary is already on PATH
if command -v opencode >/dev/null 2>&1; then
  EXISTING="$(command -v opencode)"
  echo "Warning: existing opencode found at ${EXISTING} — it will remain until you remove it."
  echo "After installing, ensure ${INSTALL_DIR} appears before $(dirname "$EXISTING") in your PATH."
fi

curl -fL -H "Authorization: Bearer ${TOKEN}" "${URL}" | tar -xz -C "$INSTALL_DIR"
chmod +x "${INSTALL_DIR}/opencode"

echo ""
echo "Installed: ${INSTALL_DIR}/opencode"
echo "Version:   $("${INSTALL_DIR}/opencode" --version 2>/dev/null || echo 'unknown')"
echo ""
echo "Ensure ${INSTALL_DIR} is in your PATH:"
echo "  export PATH=\"${INSTALL_DIR}:\$PATH\""
```

- [ ] **Step 2: Make it executable**

```bash
chmod +x /Users/jim.lloyd/gitlab/3rd-party/opencode/install-opencode-mse.sh
```

---

## Task 5: Test the install script

- [ ] **Step 1: Run the install script into a temp directory to avoid clobbering your real opencode**

```bash
INSTALL_DIR=/tmp/opencode-test-install \
  bash /Users/jim.lloyd/gitlab/3rd-party/opencode/install-opencode-mse.sh
```

Expected output:
```
Platform: darwin-arm64
Downloading opencode-darwin-arm64.tar.gz...
Installed: /tmp/opencode-test-install/opencode
Version:   1.15.3
...
```

- [ ] **Step 2: Verify the installed binary runs**

```bash
/tmp/opencode-test-install/opencode --version
```

Expected: `1.15.3`

Note: the linux-x64 binary cannot be smoke-tested on macOS. If you have a Linux machine available, run the install script there too using `INSTALL_DIR=/tmp/opencode-test-install bash install-opencode-mse.sh` and verify `--version` output.

- [ ] **Step 3: Clean up the test install**

```bash
rm -rf /tmp/opencode-test-install
```

---

## Task 6: Commit the install script and spec

- [ ] **Step 1: Stage the new files**

```bash
git -C /Users/jim.lloyd/gitlab/3rd-party/opencode add \
  install-opencode-mse.sh \
  docs/superpowers/specs/2026-05-17-opencode-mse-fork-distribution-design.md \
  docs/superpowers/plans/2026-05-17-opencode-mse-fork-distribution.md
```

- [ ] **Step 2: Commit**

```bash
git -C /Users/jim.lloyd/gitlab/3rd-party/opencode commit -m "$(cat <<'EOF'
chore: add install script and distribution docs for MSE vertex fix

install-opencode-mse.sh downloads the patched opencode binary for the
current platform from the mse-registry-1 dev-generic GAR repository.

Co-Authored-By: Claude Sonnet 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 3: Push to origin**

```bash
git -C /Users/jim.lloyd/gitlab/3rd-party/opencode push origin fix-vertex-adc-perf
```

---

## Task 7: Create the child Confluence page

This page lives under the "Claude OpenCode AI Setup Guide" (page 509313058) in the DEVOPS space (space ID `35029542`). We use Python to POST via the v1 API, avoiding shell-quoting issues with the HTML body.

- [ ] **Step 1: Create the page via Python**

```bash
python3 - <<'PYEOF'
import subprocess, json, sys

PAGE_HTML = """\
<ac:structured-macro ac:name="warning" ac:schema-version="1">\
<ac:rich-text-body><p><strong>Temporary installation.</strong> \
This patched build fixes a performance bug not yet in an official opencode release. \
Once the fix ships upstream, uninstall this binary and reinstall via the standard method in the \
<ac:link><ri:page ri:content-title="Claude OpenCode AI Setup Guide Google Vertex AI Integration" /></ac:link>.\
</p></ac:rich-text-body></ac:structured-macro>\
<h2>Background</h2>\
<p>The standard opencode 1.15.3 release has a bug in its Google Vertex AI provider: \
<strong>Application Default Credentials (ADC) are re-fetched on every LLM request</strong> \
instead of being cached. This causes a multi-second authentication round-trip before each \
inference call, making the tool noticeably slow when using Vertex AI.</p>\
<p>The MSE fork (<code>fix-vertex-adc-perf</code> branch of \
<a href="https://github.com/jimlloyd-mse/opencode">github.com/jimlloyd-mse/opencode</a>) \
caches ADC credentials correctly. Patched binaries for macOS (Apple Silicon) and Linux (x86-64) \
are published to our internal artifact registry.</p>\
<h2>Prerequisites</h2>\
<ul>\
<li>Google Cloud SDK (<code>gcloud</code>) installed and authenticated: \
<code>gcloud auth login --update-adc</code></li>\
<li><code>~/.local/bin</code> in your <code>PATH</code> \
(or set <code>INSTALL_DIR</code> to another directory on your PATH)</li>\
<li>Access to <code>mse-registry-1</code> GCP project \
(member of <code>gcp-dev-gar-users@mainspringenergy.com</code>)</li>\
</ul>\
<h2>Install</h2>\
<p>Clone the fork and run the install script:</p>\
<ac:structured-macro ac:name="code" ac:schema-version="1">\
<ac:parameter ac:name="language">bash</ac:parameter>\
<ac:plain-text-body><![CDATA[git clone git@github.com:jimlloyd-mse/opencode.git opencode-mse
bash opencode-mse/install-opencode-mse.sh]]></ac:plain-text-body></ac:structured-macro>\
<p>The script detects your platform, fetches a token from <code>gcloud</code>, \
downloads the appropriate tarball from <code>mse-registry-1/dev-generic</code>, \
and installs the <code>opencode</code> binary to <code>~/.local/bin</code> \
(or <code>$INSTALL_DIR</code> if set).</p>\
<p>Verify the install:</p>\
<ac:structured-macro ac:name="code" ac:schema-version="1">\
<ac:parameter ac:name="language">bash</ac:parameter>\
<ac:plain-text-body><![CDATA[opencode --version
# Expected: 1.15.3]]></ac:plain-text-body></ac:structured-macro>\
<h2>Configuration</h2>\
<p>Configure opencode for Vertex AI exactly as documented in the parent page (Section 6.2). \
Edit <code>~/.config/opencode/opencode.json</code>:</p>\
<ac:structured-macro ac:name="code" ac:schema-version="1">\
<ac:parameter ac:name="language">json</ac:parameter>\
<ac:plain-text-body><![CDATA[{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "google-vertex": {
      "options": {
        "project": "gcp-ai-platform-1",
        "location": "global"
      }
    }
  }
}]]></ac:plain-text-body></ac:structured-macro>\
<p>Then use <code>/models</code>, navigate to the Vertex section, and choose \
<strong>Claude Sonnet 4.6</strong>. When prompted, choose <strong>high</strong> for the variant.</p>\
<h2>Reverting to the standard install</h2>\
<p>When an official opencode release ships with this fix:</p>\
<ac:structured-macro ac:name="code" ac:schema-version="1">\
<ac:parameter ac:name="language">bash</ac:parameter>\
<ac:plain-text-body><![CDATA[# Remove the patched binary
rm $(which opencode)

# Reinstall via standard method
npm i -g opencode-ai
# or
brew upgrade opencode]]></ac:plain-text-body></ac:structured-macro>"""

payload = {
    "type": "page",
    "title": "OpenCode — Patched Build for Vertex AI Performance (Temporary)",
    "ancestors": [{"id": "509313058"}],
    "space": {"key": "DEVOPS"},
    "body": {
        "storage": {
            "representation": "storage",
            "value": PAGE_HTML,
        }
    },
}

result = subprocess.run(
    ["gitj", "api", "confluence", "/wiki/rest/api/content", "--raw"],
    input=json.dumps(payload),
    capture_output=True,
    text=True,
)
print(result.stdout)
if result.returncode != 0:
    print("STDERR:", result.stderr, file=sys.stderr)
    sys.exit(1)

data = json.loads(result.stdout)
print("\nPage created! ID:", data["id"])
print("URL:", data.get("_links", {}).get("webui", "(check Confluence)"))
PYEOF
```

- [ ] **Step 2: Note the new page ID printed by the script, then verify**

```bash
# Replace PAGE_ID with the ID printed above
gitj confluence page show PAGE_ID
```

Expected: page title is "OpenCode — Patched Build for Vertex AI Performance (Temporary)".

---

## Task 8: Update the parent Confluence page with a callout

Add a warning callout to section 6 (OpenCode CLI Setup) of page 509313058, pointing to the child page. The callout goes immediately after the `<h2>` heading for section 6.

- [ ] **Step 1: Download the current page body to a temp file**

```bash
gitj confluence page show 509313058 --body-format storage --body-only \
  > /tmp/opencode-parent-page.html
```

- [ ] **Step 2: Confirm the section 6 heading is present**

```bash
grep -n "OpenCode CLI Setup" /tmp/opencode-parent-page.html
```

Expected: one matching line containing the `<h2>` for section 6.

- [ ] **Step 3: Insert the callout panel after the section 6 heading**

The callout to insert:

```html
<ac:structured-macro ac:name="note" ac:schema-version="1"><ac:rich-text-body><p><strong>Performance fix available:</strong> The standard opencode 1.15.3 install has a Vertex AI ADC credential bug that causes re-authentication on every LLM request. Use the patched build instead — see <ac:link><ri:page ri:content-title="OpenCode — Patched Build for Vertex AI Performance (Temporary)" /></ac:link>.</p></ac:rich-text-body></ac:structured-macro>
```

Run this Python snippet to insert it:

```bash
python3 - <<'PYEOF'
with open("/tmp/opencode-parent-page.html", "r") as f:
    content = f.read()

CALLOUT = '<ac:structured-macro ac:name="note" ac:schema-version="1"><ac:rich-text-body><p><strong>Performance fix available:</strong> The standard opencode 1.15.3 install has a Vertex AI ADC credential bug that causes re-authentication on every LLM request. Use the patched build instead — see <ac:link><ri:page ri:content-title="OpenCode — Patched Build for Vertex AI Performance (Temporary)" /></ac:link>.</p></ac:rich-text-body></ac:structured-macro>'

MARKER = "6. OpenCode CLI Setup</h2>"
if MARKER not in content:
    print("ERROR: marker not found in page content")
    exit(1)

updated = content.replace(MARKER, MARKER + "\n" + CALLOUT, 1)

with open("/tmp/opencode-parent-page-updated.html", "w") as f:
    f.write(updated)

print("Done. Callout inserted.")
PYEOF
```

- [ ] **Step 4: Push the updated page back to Confluence**

```bash
gitj confluence page update 509313058 \
  --file /tmp/opencode-parent-page-updated.html \
  --message "Add performance fix callout pointing to patched opencode child page"
```

Expected: success message. The command auto-increments the page version.

- [ ] **Step 5: Verify in a browser**

Open `https://mainspringenergy.atlassian.net/wiki/spaces/DEVOPS/pages/509313058` and confirm the note callout appears in section 6 with a working link to the child page.

- [ ] **Step 6: Clean up temp files**

```bash
rm /tmp/opencode-darwin-arm64.tar.gz \
   /tmp/opencode-linux-x64.tar.gz \
   /tmp/opencode-parent-page.html \
   /tmp/opencode-parent-page-updated.html
```
