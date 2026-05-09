# Deploy flow

Pre-reqs: finish [`manual-setup.md`](./manual-setup.md) and have `CLOUDFLARE_API_TOKEN`
exported in your shell.

## Architecture

```
┌─────────────────┐         ┌──────────────────┐        ┌────────────────────┐
│  Supabase       │  creds  │   Terraform      │  IDs   │    Wrangler        │
│  (dashboard)    ├────────▶│   (CF infra)     ├───────▶│    (code + bindings)│
│                 │         │                  │        │                    │
│ • Project       │         │ • Pages project  │        │ • api-server       │
│ • Auth + RLS    │         │ • KV namespaces  │        │ • ai-service       │
│ • DB schema     │         │ • DNS records    │        │ • Worker routes    │
│   (Drizzle)     │         │                  │        │ • Worker secrets   │
└─────────────────┘         └──────────────────┘        └────────────────────┘
```

Why the splits:

- **Supabase isn't in TF** because there's no ongoing infra deploy on that side — one
  project per env, and `terraform destroy` would permanently delete the data.
- **Worker scripts aren't in TF** because Cloudflare provider v5 dropped `cloudflare_worker_secret`
  and doesn't yet ship a `cloudflare_secrets_store_secret` replacement. Wrangler owns the
  worker + its bindings; Terraform owns the surrounding infra (KV, Pages, DNS).

Secret values still live in `terraform.tfvars` as a single source of truth — the
`sync-worker-secrets.sh` script pipes them into `wrangler secret bulk` so you only
type them once.

## First-time bring-up

```bash
cd infrastructure/terraform

# Init providers (and remote backend if enabled in backend.tf)
terraform init

# Per-environment workspace
terraform workspace new dev      # later: terraform workspace select dev

# Configure
cp terraform.tfvars.example terraform.tfvars
# fill in values...

# Apply
terraform plan  -var-file=terraform.tfvars
terraform apply -var-file=terraform.tfvars
```

Terraform will:

1. Create the Cloudflare Pages project for `wander-ops` (with Supabase env vars wired in).
2. Create KV namespaces for the two backend workers.
3. Create the Pages custom domain (if `manage_dns = true`).

## Run database migrations

Schema lives in `packages/db` (Drizzle). Use the same `supabase_db_url` you pasted into
`terraform.tfvars`:

```bash
DATABASE_URL="<paste from supabase dashboard or terraform.tfvars>" \
  pnpm --filter @workspace/db migrate
```

## Render `wrangler.jsonc` from Terraform outputs

```bash
# From repo root
cd infrastructure/terraform

# Pull non-sensitive outputs into the env
eval "$(terraform output -json | jq -r '
  to_entries[]
  | select(.value.sensitive | not)
  | "export \(.key | ascii_upcase)=\(.value.value | tostring)"
')"

cd ../..
envsubst < apps/api-server/wrangler.jsonc.example > apps/api-server/wrangler.jsonc
envsubst < apps/ai-service/wrangler.jsonc.example > apps/ai-service/wrangler.jsonc
```

## Push secrets to each worker

```bash
./infrastructure/scripts/sync-worker-secrets.sh
```

This reads the `api_server_secrets` and `ai_service_secrets` outputs from Terraform
and pipes them through `wrangler secret bulk` for each worker. Re-run any time you
change a secret in `terraform.tfvars`.

## Deploy worker code

```bash
pnpm --filter @workspace/api-server exec wrangler deploy
pnpm --filter ai-service           exec wrangler deploy
```

## Deploy frontend

The Pages project is created by Terraform; first deploy via Wrangler:

```bash
cd apps/wander-ops
pnpm build
pnpm wrangler pages deploy dist/public \
  --project-name="$(cd ../../infrastructure/terraform && terraform output -raw pages_project_name)"
```

Subsequent deploys can be wired to GitHub by uncommenting the `source` block in
`infrastructure/terraform/pages.tf` and setting `pages_github_owner` / `pages_github_repo`.

## Promoting to prod

```bash
cd infrastructure/terraform
terraform workspace new prod
cp terraform.tfvars terraform.prod.tfvars   # edit names, domains, etc.
terraform apply -var-file=terraform.prod.tfvars
```

Workspaces give you isolated state per environment — dev resources will not be touched.

## Tearing down

```bash
# First: delete worker code from Cloudflare (TF doesn't manage it)
pnpm --filter @workspace/api-server exec wrangler delete --name "$(terraform output -raw api_worker_name)"
pnpm --filter ai-service           exec wrangler delete --name "$(terraform output -raw ai_worker_name)"

# Then destroy Terraform-managed infra
cd infrastructure/terraform
terraform destroy -var-file=terraform.tfvars
```

Supabase project deletion is permanent. The free tier rate-limits project creation;
don't churn dev environments more than necessary.
