########################
# Project / environment
########################

variable "project_name" {
  description = "Short slug used to prefix all resources. Lowercase, no spaces."
  type        = string
  default     = "wanderops"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,30}$", var.project_name))
    error_message = "project_name must be lowercase alphanumeric/hyphens, 2-31 chars."
  }
}

# environment is derived from terraform.workspace; override only if you really need to.
variable "environment_override" {
  description = "Optional override for terraform.workspace (e.g. 'dev', 'prod')."
  type        = string
  default     = ""
}

########################
# Cloudflare
########################

variable "cloudflare_account_id" {
  description = "Cloudflare account ID."
  type        = string
}

variable "cloudflare_zone_id" {
  description = "Zone ID of the apex domain. Required when manage_dns = true."
  type        = string
  default     = ""
}

variable "manage_dns" {
  description = "If true, create DNS records and worker routes for app/api/ai subdomains."
  type        = bool
  default     = false
}

variable "app_domain" {
  description = "Hostname for the frontend (e.g. app.example.com). Used when manage_dns = true."
  type        = string
  default     = ""
}

variable "api_domain" {
  description = "Hostname for the api-server worker (e.g. api.example.com)."
  type        = string
  default     = ""
}

variable "ai_domain" {
  description = "Hostname for the ai-service worker (e.g. ai.example.com)."
  type        = string
  default     = ""
}

variable "pages_github_owner" {
  description = "GitHub org/user for Pages git source. Leave empty to skip git connection."
  type        = string
  default     = ""
}

variable "pages_github_repo" {
  description = "GitHub repo name for Pages git source."
  type        = string
  default     = ""
}

variable "pages_production_branch" {
  description = "Branch Cloudflare Pages treats as production."
  type        = string
  default     = "main"
}

########################
# Supabase (managed in the Supabase dashboard, values pasted in here)
########################

variable "supabase_project_ref" {
  description = "Supabase project reference (the slug in dashboard URLs and *.supabase.co subdomain)."
  type        = string

  validation {
    condition     = can(regex("^[a-z]{20}$", var.supabase_project_ref))
    error_message = "supabase_project_ref should be the 20-character slug from your project URL."
  }
}

variable "supabase_anon_key" {
  description = "Public anon key from Supabase dashboard → Project Settings → API."
  type        = string
  sensitive   = true
}

variable "supabase_service_role_key" {
  description = "Service role key from Supabase dashboard → Project Settings → API."
  type        = string
  sensitive   = true
}

variable "supabase_db_url" {
  description = "Pooled Postgres connection string from Supabase dashboard → Project Settings → Database (Transaction pooler)."
  type        = string
  sensitive   = true
}

########################
# Worker secrets
########################

variable "openai_api_key" {
  description = "OPENAI_API_KEY bound into the ai-service worker."
  type        = string
  sensitive   = true
  default     = ""
}

variable "extra_api_server_secrets" {
  description = "Map of extra secret name -> value to push to the api-server worker."
  type        = map(string)
  sensitive   = true
  default     = {}
}

variable "extra_ai_service_secrets" {
  description = "Map of extra secret name -> value to push to the ai-service worker."
  type        = map(string)
  sensitive   = true
  default     = {}
}
