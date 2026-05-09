# Worker *infrastructure* (KV, R2, queues, etc) lives here.
# The worker script + its bindings + routes live in each app's wrangler.jsonc
# and are deployed via `wrangler deploy`. This is the Cloudflare-recommended
# split: never have both Terraform and Wrangler manage the same resource.
#
# Terraform exposes IDs/names via outputs.tf, and apps/{api-server,ai-service}/
# wrangler.jsonc.example reads them via envsubst in CI.

############################
# api-server worker infra
############################

resource "cloudflare_workers_kv_namespace" "api_server" {
  account_id = var.cloudflare_account_id
  title      = local.api_kv_name
}

############################
# ai-service worker infra
############################

resource "cloudflare_workers_kv_namespace" "ai_service" {
  account_id = var.cloudflare_account_id
  title      = local.ai_kv_name
}
