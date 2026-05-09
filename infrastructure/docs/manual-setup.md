# Manual setup (one-time)

Things Terraform can't do for you. Do these once per environment, then drive everything
else through `terraform apply`.

## 1. Supabase (in the dashboard)

The Supabase project itself is **not** Terraform-managed — it's set up once in the
dashboard and Terraform just wires its credentials into the workers + Pages env vars.

### 1.1 Create a project

<https://supabase.com/dashboard> → **New project**:

- Pick an organization, name it (e.g. `wanderops-dev`), pick a region close to your
  users, generate a strong DB password (save it in 1Password).
- Wait ~90 seconds for provisioning.

### 1.2 Configure auth

**Project Settings → Authentication → URL Configuration**:

- **Site URL**: your app URL, e.g. `https://wanderops-web-dev.pages.dev` or
  `https://app.wanderops.com`.
- **Additional Redirect URLs**: any preview/dev URLs that need to receive auth
  callbacks (e.g. `https://*.pages.dev/auth/callback`, `http://localhost:5173/**`).

**Authentication → Providers**: enable Google / GitHub / etc. as needed. Each provider
needs an OAuth app created in *that* provider's console — paste the client ID + secret
into Supabase. (Supabase docs walk through each provider.)

### 1.3 Grab credentials for Terraform

You'll paste these into `terraform.tfvars` next:

| Field | Where to find it |
| --- | --- |
| `supabase_project_ref` | The 20-char slug in your dashboard URL (`https://supabase.com/dashboard/project/<this>`) |
| `supabase_anon_key` | Project Settings → API → "Project API keys" → `anon` `public` |
| `supabase_service_role_key` | Project Settings → API → "Project API keys" → `service_role` `secret` |
| `supabase_db_url` | Project Settings → Database → Connection string → **Transaction** pooler (port 6543). URL-encode any `@` `#` `$` etc. in the password. |

### 1.4 Database schema

Schema/migrations live in `packages/db` (Drizzle). After Terraform is applied:

```bash
DATABASE_URL="$(cd infrastructure/terraform && terraform output -raw supabase_db_url 2>/dev/null \
  || awk -F'=' '/^supabase_db_url/{gsub(/[ "]/,"",$2); print $2}' terraform.tfvars)" \
  pnpm --filter @workspace/db migrate
```

(Or just paste the connection string directly — your call.)

## 2. Cloudflare

### 2.1 Get an account ID

<https://dash.cloudflare.com> → right sidebar of any account page. Pass as `cloudflare_account_id`.

### 2.2 Create an API token

<https://dash.cloudflare.com/profile/api-tokens> → **Create Token** → **Custom token** with permissions:

| Scope | Resource | Permission |
| --- | --- | --- |
| Account | Workers Scripts | Edit |
| Account | Workers KV Storage | Edit |
| Account | Cloudflare Pages | Edit |
| Account | Account Settings | Read |
| Zone | Zone, DNS, Workers Routes | Edit (only if using a custom domain) |

Export it locally:

```bash
export CLOUDFLARE_API_TOKEN=...
```

### 2.3 Custom domain (optional)

If you want `app.example.com` and `api.example.com`:

1. Add the apex domain as a zone in Cloudflare (manual, or import via `cf-terraforming`).
2. Set `cloudflare_zone_id`, `app_domain`, `api_domain`, `ai_domain` in `terraform.tfvars`.
3. Set `manage_dns = true`.

Skip these to use the default `*.pages.dev` and `*.workers.dev` URLs.

## 3. Local tooling

```bash
brew install terraform jq
# wrangler is already in the workspace via apps/api-server and apps/ai-service
```

Verify:

```bash
terraform -version       # >= 1.6
pnpm wrangler --version  # >= 4
```

## Next

Head to [`deploy.md`](./deploy.md) for the deploy flow.
