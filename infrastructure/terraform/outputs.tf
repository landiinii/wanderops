########################
# Identifiers
########################

output "cloudflare_account_id" {
  value = var.cloudflare_account_id
}

output "environment" {
  value = local.env
}

########################
# Pages (frontend)
########################

output "pages_project_name" {
  value       = cloudflare_pages_project.web.name
  description = "Pass to `wrangler pages deploy --project-name`."
}

output "pages_subdomain" {
  value       = cloudflare_pages_project.web.subdomain
  description = "Default *.pages.dev hostname."
}

########################
# Workers (intent — actual deploy is via wrangler)
########################

output "api_worker_name" {
  value       = local.api_worker_name
  description = "Worker name reserved for api-server. Use as `name` in wrangler.jsonc."
}

output "api_worker_kv_id" {
  value = cloudflare_workers_kv_namespace.api_server.id
}

output "api_worker_route_pattern" {
  value       = var.manage_dns && var.api_domain != "" ? var.api_domain : ""
  description = "Hostname to attach to the api-server worker. Empty = use *.workers.dev."
}

output "ai_worker_name" {
  value = local.ai_worker_name
}

output "ai_worker_kv_id" {
  value = cloudflare_workers_kv_namespace.ai_service.id
}

output "ai_worker_route_pattern" {
  value = var.manage_dns && var.ai_domain != "" ? var.ai_domain : ""
}

########################
# Supabase (echo-back from inputs)
########################

output "supabase_project_ref" {
  value = var.supabase_project_ref
}

output "supabase_url" {
  value = local.supabase_url
}

########################
# Bundled secret maps — consumed by scripts/sync-worker-secrets.sh
########################

output "api_server_secrets" {
  sensitive = true
  value = merge(
    {
      SUPABASE_URL              = local.supabase_url
      SUPABASE_ANON_KEY         = var.supabase_anon_key
      SUPABASE_SERVICE_ROLE_KEY = var.supabase_service_role_key
      DATABASE_URL              = var.supabase_db_url
    },
    var.extra_api_server_secrets,
  )
}

output "ai_service_secrets" {
  sensitive = true
  value = merge(
    {
      SUPABASE_URL              = local.supabase_url
      SUPABASE_SERVICE_ROLE_KEY = var.supabase_service_role_key
      DATABASE_URL              = var.supabase_db_url
    },
    var.openai_api_key != "" ? { OPENAI_API_KEY = var.openai_api_key } : {},
    var.extra_ai_service_secrets,
  )
}
