resource "cloudflare_pages_project" "web" {
  account_id        = var.cloudflare_account_id
  name              = local.pages_project_name
  production_branch = var.pages_production_branch

  build_config = {
    build_command       = "pnpm install --frozen-lockfile && pnpm --filter @workspace/wander-ops build"
    destination_dir     = "apps/wander-ops/dist/public"
    root_dir            = ""
    web_analytics_tag   = null
    web_analytics_token = null
  }

  deployment_configs = {
    production = {
      compatibility_date = "2025-01-01"
      env_vars = {
        NODE_ENV               = { type = "plain_text",  value = "production" }
        VITE_SUPABASE_URL      = { type = "plain_text",  value = local.supabase_url }
        VITE_SUPABASE_ANON_KEY = { type = "secret_text", value = var.supabase_anon_key }
        VITE_API_BASE_URL = {
          type  = "plain_text"
          value = var.manage_dns && var.api_domain != "" ? "https://${var.api_domain}" : "https://${local.api_worker_name}.${var.cloudflare_account_id}.workers.dev"
        }
      }
    }

    preview = {
      compatibility_date = "2025-01-01"
      env_vars = {
        NODE_ENV               = { type = "plain_text",  value = "preview" }
        VITE_SUPABASE_URL      = { type = "plain_text",  value = local.supabase_url }
        VITE_SUPABASE_ANON_KEY = { type = "secret_text", value = var.supabase_anon_key }
      }
    }
  }

  # Connect to GitHub once you're ready for git-driven deploys.
  # Uncomment and set pages_github_owner / pages_github_repo to enable.
  #
  # source = {
  #   type = "github"
  #   config = {
  #     owner             = var.pages_github_owner
  #     repo_name         = var.pages_github_repo
  #     production_branch = var.pages_production_branch
  #     pr_comments_enabled       = true
  #     deployments_enabled       = true
  #     production_deployment_enabled = true
  #     preview_deployment_setting    = "all"
  #   }
  # }
}

resource "cloudflare_pages_domain" "web" {
  count        = var.manage_dns && var.app_domain != "" ? 1 : 0
  account_id   = var.cloudflare_account_id
  project_name = cloudflare_pages_project.web.name
  name         = var.app_domain
}
