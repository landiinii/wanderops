# wanderops infrastructure

Infrastructure-as-code for hosting **wanderops**:

| Component | App | Hosting |
| --- | --- | --- |
| Frontend | `apps/wander-ops` (Vite + React) | Cloudflare Pages |
| API server | `apps/api-server` (Express → Workers) | Cloudflare Workers |
| AI service | `apps/ai-service` (Mastra) | Cloudflare Workers |
| Auth + Database | (Postgres + GoTrue) | Supabase |

Everything that *can* be Terraformed is. The rest is documented in [`docs/manual-setup.md`](./docs/manual-setup.md).

## Layout

```
infrastructure/
├── docs/
│   ├── manual-setup.md     # one-time Supabase + Cloudflare bootstrap (by hand)
│   └── deploy.md           # end-to-end deploy flow (terraform + wrangler)
├── scripts/
│   └── sync-worker-secrets.sh   # pipes terraform outputs into `wrangler secret bulk`
└── terraform/
    ├── versions.tf         # providers + version pinning (cloudflare ~> 5)
    ├── providers.tf        # provider configuration
    ├── backend.tf          # remote state in Cloudflare R2 (commented until ready)
    ├── variables.tf        # all input variables
    ├── locals.tf           # naming, tags, derived values
    ├── pages.tf            # Cloudflare Pages project for wander-ops
    ├── workers.tf          # KV namespaces for api-server + ai-service
    ├── dns.tf              # DNS records for custom domains (optional)
    ├── outputs.tf          # IDs/URLs/secret maps consumed by wrangler + scripts
    └── terraform.tfvars.example
```

## Quick start

```bash
# 0. One-time manual setup — see docs/manual-setup.md
#    - Create the Supabase project in the dashboard and grab 4 values
#    - Create a Cloudflare API token
#    - (optional) Add the apex domain as a Cloudflare zone

# 1. Configure
cd infrastructure/terraform
cp terraform.tfvars.example terraform.tfvars
# fill in cloudflare account id + supabase project_ref/anon/service_role/db_url

# 2. Pick an environment
terraform init
terraform workspace new dev   # or: terraform workspace select dev

# 3. Apply
terraform plan -var-file=terraform.tfvars
terraform apply -var-file=terraform.tfvars

# 4. Render wrangler.jsonc + push secrets + deploy worker code (from repo root)
./infrastructure/scripts/sync-worker-secrets.sh
pnpm --filter @workspace/api-server exec wrangler deploy
pnpm --filter ai-service exec wrangler deploy
```

See [`docs/deploy.md`](./docs/deploy.md) for the full flow including secrets, CI/CD, and how to add prod.

## What Terraform owns vs. doesn't

| Owned by Terraform | Owned by Wrangler / by hand |
| --- | --- |
| Cloudflare Pages project + production branch + env vars | First Pages deploy (via Pages CI or `wrangler pages deploy`) |
| Worker KV namespaces, Pages custom domain | Worker scripts, bindings, routes (in each app's `wrangler.jsonc`) |
| Worker secret *values* (defined in `terraform.tfvars`) | Worker secret *push* (via `scripts/sync-worker-secrets.sh` → `wrangler secret bulk`) |
| — | Supabase project, auth, OAuth providers, schema (all in the dashboard / Drizzle) |

**Why Wrangler owns worker scripts**: Cloudflare provider v5 dropped `cloudflare_worker_secret`
and doesn't yet ship a `cloudflare_secrets_store_secret` replacement. The cleanest split is
to let Wrangler own the worker (script + bindings + secrets) while Terraform owns the
underlying account-level resources (KV, Pages, DNS).

**Why Supabase isn't in TF**: there's effectively no ongoing infra deploy on the Supabase
side — one project per env, settings change rarely, and `terraform destroy` permanently
deletes the project. Easier and safer to set it up once in the dashboard and paste 4
values into `terraform.tfvars`.
