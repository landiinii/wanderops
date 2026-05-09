# Cloudflare reads CLOUDFLARE_API_TOKEN from the environment.
# Override inline only if you really need to — env vars keep secrets out of state.
provider "cloudflare" {}
