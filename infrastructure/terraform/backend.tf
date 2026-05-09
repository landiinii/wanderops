# Remote state in Cloudflare R2 (S3-compatible).
#
# Bootstrap order:
#   1. Apply once with the local backend (this file commented out) to create
#      a dedicated R2 bucket for state — or create it by hand in the dashboard.
#   2. Set the access key id / secret access key for an R2 token in the env:
#        export AWS_ACCESS_KEY_ID=...
#        export AWS_SECRET_ACCESS_KEY=...
#   3. Uncomment, fill in <account_id> + bucket, and run `terraform init -migrate-state`.
#
# terraform {
#   backend "s3" {
#     bucket                      = "wanderops-tfstate"
#     key                         = "cloudflare-supabase.tfstate"
#     region                      = "auto"
#     endpoints                   = { s3 = "https://<account_id>.r2.cloudflarestorage.com" }
#     skip_credentials_validation = true
#     skip_region_validation      = true
#     skip_requesting_account_id  = true
#     skip_metadata_api_check     = true
#     skip_s3_checksum            = true
#     use_path_style              = true
#     workspace_key_prefix        = "env"
#   }
# }
