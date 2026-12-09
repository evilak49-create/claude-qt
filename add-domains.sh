#!/usr/bin/env bash
set -Eeuo pipefail

usage() { printf 'Usage: sudo bash add-domains.sh DOMAIN [DOMAIN ...]\n'; }
if [[ ${1:-} == --help ]]; then usage; exit 0; fi
if (( $# == 0 )); then usage >&2; exit 2; fi

domains=()
for input in "$@"; do
    domain=${input,,}
    if (( ${#domain} > 253 )) || [[ ! $domain =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$ ]]; then
        printf 'Invalid hostname: %s\n' "$input" >&2
        exit 2
    fi
    domains+=("$domain")
done
[[ $EUID == 0 ]] || { echo 'Run as root or with sudo.' >&2; exit 2; }

root=/opt/rental
acme=/var/lib/rental/acme
routes=/etc/nginx/snippets/rental-routes.conf
certbot=$root/certbot/bin/certbot
certlock=/run/lock/rental-certbot.lock
exec 9>/run/lock/rental-deploy.lock
flock -n 9 || { echo 'Another deployment or domain update is in progress.' >&2; exit 1; }
if [[ ! -s $root/host || ! -f $root/current/frontend/dist/index.html || ! -f $routes || ! -x $certbot ]]; then
    echo 'Install RentalHub with deploy.sh before adding domains.' >&2
    exit 1
fi
[[ ! -e $root/maintenance ]] || { echo 'Resolve the current maintenance state before adding domains.' >&2; exit 1; }
primary=$(<"$root/host")

cat >/etc/systemd/system/rental-alias-renew@.service <<'EOF'
[Unit]
Description=Renew RentalHub domain certificate %i

[Service]
Type=oneshot
ExecStart=/usr/bin/flock -w 900 /run/lock/rental-certbot.lock /opt/rental/certbot/bin/certbot renew --cert-name rental-alias-%i --no-random-sleep-on-renew --quiet --deploy-hook "/usr/bin/systemctl reload nginx"
EOF
cat >/etc/systemd/system/rental-alias-renew@.timer <<'EOF'
[Unit]
Description=Check RentalHub domain certificate %i twice daily

[Timer]
OnCalendar=*-*-* 00,12:00:00
RandomizedDelaySec=30m
Persistent=true

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload

reload_nginx() {
    local output
    output=$(nginx -t 2>&1) || { printf '%s\n' "$output" >&2; return 1; }
    if [[ $output == *"conflicting server name \"$1\""* ]]; then
        printf '%s\n' "$output" >&2
        return 1
    fi
    systemctl reload nginx
}

add_domain() (
    domain=$1
    if [[ $domain == "$primary" ]]; then
        printf 'Already configured as the primary site: %s\n' "$domain"
        exit 0
    fi
    hash=$(printf '%s' "$domain" | sha256sum)
    id=${hash:0:32}
    certname=rental-alias-$id
    cert=/etc/letsencrypt/live/$certname
    config=/etc/nginx/conf.d/$certname.conf
    work=$(mktemp -d)
    switched=0
    cleanup() {
        status=$?
        if (( status != 0 && switched )); then
            if [[ -e $work/previous.conf ]]; then
                install -m 0644 "$work/previous.conf" "$config"
            else
                rm -f -- "$config"
            fi
            nginx -t && systemctl reload nginx || true
            printf 'Domain setup failed for %s. Check its public DNS and HTTPS validation, then retry.\n' "$domain" >&2
        fi
        rm -rf -- "$work"
        exit "$status"
    }
    trap cleanup EXIT
    if [[ -e $config ]]; then cp -- "$config" "$work/previous.conf"; fi

    write_http() {
        cat <<EOF
server {
    listen 80;
    server_name $domain;
    location ^~ /.well-known/acme-challenge/ { root $acme; }
    location / { $1 }
}
EOF
    }
    if [[ ! -s $cert/fullchain.pem || ! -s $cert/privkey.pem ]]; then
        write_http 'return 503;' >"$work/site.conf"
        switched=1
        install -m 0644 "$work/site.conf" "$config"
        reload_nginx "$domain"
        flock -w 900 "$certlock" "$certbot" certonly --non-interactive --agree-tos \
            --register-unsafely-without-email --cert-name "$certname" --webroot --webroot-path "$acme" -d "$domain"
    fi

    write_http "return 308 https://$domain\$request_uri;" >"$work/site.conf"
    cat >>"$work/site.conf" <<EOF
server {
    listen 443 ssl;
    server_name $domain;
    ssl_certificate $cert/fullchain.pem;
    ssl_certificate_key $cert/privkey.pem;
    client_max_body_size 16m;
    root $root/current/frontend/dist;
    include $routes;
}
EOF
    switched=1
    install -m 0644 "$work/site.conf" "$config"
    reload_nginx "$domain"
    for path in / /up /admin/login; do
        curl --noproxy '*' --fail --silent --show-error --max-time 15 \
            --resolve "$domain:443:127.0.0.1" "https://$domain$path" >/dev/null
    done
    systemctl enable --now "rental-alias-renew@$id.timer"
    systemctl is-active --quiet "rental-alias-renew@$id.timer"
    printf 'Member site: https://%s/  Admin: https://%s/admin/login\n' "$domain" "$domain"
)

for domain in "${domains[@]}"; do add_domain "$domain"; done
