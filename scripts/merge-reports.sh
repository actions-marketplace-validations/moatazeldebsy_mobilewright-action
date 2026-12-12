#!/usr/bin/env bash
# Merges the blob reports from sharded runs into one HTML report and one JUnit file.
# Run from working-directory (uses the project's mobilewright).
# Env: BLOB_DIR, REPORT_DIR, JUNIT_PATH
set -euo pipefail

shopt -s nullglob
blobs=("$BLOB_DIR"/*.zip)
if (( ${#blobs[@]} == 0 )); then
  echo "::error::No shard reports found. The shard jobs must use this action with the shard input and its default reporters (or add 'blob' to their --reporter), and run before this job (needs: ...)."
  exit 1
fi
echo "Merging ${#blobs[@]} shard reports"
PLAYWRIGHT_HTML_OUTPUT_DIR="$REPORT_DIR" PLAYWRIGHT_JUNIT_OUTPUT_FILE="$JUNIT_PATH" \
  npx --no-install mobilewright merge-reports --reporter html,junit "$BLOB_DIR"
