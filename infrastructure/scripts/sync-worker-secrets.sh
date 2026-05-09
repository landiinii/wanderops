#!/usr/bin/env bash
# Sync worker secrets from Terraform state to Cloudflare Workers via wrangler.
#
# Usage:
#   ./infrastructure/scripts/sync-worker-secrets.sh
#
# Requirements:
#   - terraform initialised in infrastructure/terraform with the right workspace selected
#   - wrangler installed and authenticated (CLOUDFLARE_API_TOKEN env var)
#   - jq

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TF_DIR="$REPO_ROOT/infrastructure/terraform"

cd "$TF_DIR"

push_secrets() {
  local worker_name="$1"
  local output_name="$2"
  local app_dir="$3"

  echo "→ Syncing secrets for $worker_name (from terraform output $output_name)"

  local secrets_json
  secrets_json="$(terraform output -json "$output_name")"

  if [ "$(echo "$secrets_json" | jq 'length')" = "0" ]; then
    echo "   (no secrets to sync)"
    return
  fi

  (cd "$REPO_ROOT/$app_dir" && echo "$secrets_json" | pnpm wrangler secret bulk --name "$worker_name")
}

push_secrets "$(terraform output -raw api_worker_name)" api_server_secrets apps/api-server
push_secrets "$(terraform output -raw ai_worker_name)"  ai_service_secrets apps/ai-service

echo "✓ Done."
