#!/usr/bin/env bash
# Merges the blob reports from sharded runs into one HTML report and one JUnit file.
# BLOB_DIR holds one folder per shard artifact (<name>-shard-N-of-M/report-N.zip).
# Run from working-directory (uses the project's mobilewright).
# Env: BLOB_DIR, REPORT_DIR, JUNIT_PATH
set -euo pipefail
shopt -s nullglob

merged="$BLOB_DIR/merged"
mkdir -p "$merged"
cp "$BLOB_DIR"/*.zip "$merged/" 2>/dev/null || true
total=0
found=()
for d in "$BLOB_DIR"/*-shard-*-of-*/; do
  [[ "$(basename "$d")" =~ -shard-([0-9]+)-of-([0-9]+)$ ]] || continue
  n="${BASH_REMATCH[1]}" total="${BASH_REMATCH[2]}"
  zips=("$d"*.zip)
  if (( ${#zips[@]} > 0 )); then
    cp "${zips[@]}" "$merged/"
    found+=("$n")
  fi
done

blobs=("$merged"/*.zip)
if (( ${#blobs[@]} == 0 )); then
  echo "::error::No shard reports found. The shard jobs must use this action with the shard input and its default reporters (or add 'blob' to their --reporter), and run before this job (needs: ...)."
  exit 1
fi
if (( total > ${#found[@]} )); then
  missing=()
  for ((i = 1; i <= total; i++)); do
    [[ " ${found[*]} " == *" $i "* ]] || missing+=("$i")
  done
  echo "::warning::Merging ${#found[@]} of $total shards: no report from shard $(IFS=,; echo "${missing[*]}" | sed 's/,/, /g'). Check those shard jobs."
fi
echo "Merging ${#blobs[@]} shard reports"
PLAYWRIGHT_HTML_OUTPUT_DIR="$REPORT_DIR" PLAYWRIGHT_JUNIT_OUTPUT_FILE="$JUNIT_PATH" \
  npx --no-install mobilewright merge-reports --reporter html,junit "$merged"
