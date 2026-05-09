# DNS records for custom domains. Only created when manage_dns = true and a
# zone_id is set. Worker custom domains and Pages domains are created in
# workers.tf / pages.tf respectively — these records cover any extra apex /
# www style entries you want to manage in Terraform.
#
# Add records here as the project grows.

# Example: redirect apex to www (uncomment and adapt)
#
# resource "cloudflare_dns_record" "apex" {
#   count   = var.manage_dns ? 1 : 0
#   zone_id = var.cloudflare_zone_id
#   name    = "@"
#   type    = "A"
#   content = "192.0.2.1"
#   proxied = true
#   ttl     = 1
# }
