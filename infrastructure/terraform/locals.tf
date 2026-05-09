locals {
  environment = coalesce(var.environment_override, terraform.workspace)

  # Treat Terraform's default "default" workspace as dev so naming stays clean.
  env = local.environment == "default" ? "dev" : local.environment

  name_prefix = "${var.project_name}-${local.env}"

  # Resource names
  supabase_project_name = "${var.project_name}-${local.env}"
  pages_project_name    = "${var.project_name}-web-${local.env}"
  api_worker_name       = "${var.project_name}-api-${local.env}"
  ai_worker_name        = "${var.project_name}-ai-${local.env}"
  api_kv_name           = "${local.api_worker_name}-kv"
  ai_kv_name            = "${local.ai_worker_name}-kv"

  supabase_url = "https://${var.supabase_project_ref}.supabase.co"

  tags = {
    project     = var.project_name
    environment = local.env
    managed_by  = "terraform"
  }
}
