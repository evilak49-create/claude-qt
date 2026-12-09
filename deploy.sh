#!/usr/bin/env bash
set -Eeuo pipefail

usage() { echo "Usage: sudo bash deploy.sh PUBLIC_IPV4_OR_DOMAIN"; }
if [[ ${1:-} == --help ]]; then usage; exit 0; fi
if [[ $# != 1 || ! $1 =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ || $1 != *.* || $1 == *..* ]]; then usage >&2; exit 2; fi
[[ $EUID == 0 ]] || { echo "Run as root or with sudo." >&2; exit 2; }
. /etc/os-release
[[ $ID == ubuntu && $VERSION_ID == 24.04 ]] || { echo "Ubuntu 24.04 is required." >&2; exit 2; }

host=${1,,}
root=/opt/rental
data=/var/lib/rental
front_repo=${RENTAL_FRONTEND_REPO:-https://github.com/evilak49-create/claude-qt.git}
back_repo=${RENTAL_BACKEND_REPO:-https://github.com/evilak49-create/claude-ht.git}
exec 9>/run/lock/rental-deploy.lock
flock -n 9 || { echo "Another deployment is in progress." >&2; exit 1; }
if [[ -f $root/host && $(<"$root/host") != "$host" ]]; then
    echo "This installation already uses $(<"$root/host")." >&2; exit 2
fi
if [[ -f $root/maintenance ]]; then
    echo "The previous migration did not finish. Check the deployment log and database backup first." >&2; exit 1
fi

echo "[1/5] Install runtime dependencies"
packages=(ca-certificates git curl nginx php8.3-cli php8.3-fpm php8.3-sqlite3 php8.3-mysql php8.3-mbstring php8.3-xml php8.3-curl php8.3-intl php8.3-zip php8.3-bcmath php8.3-gd composer nodejs npm sqlite3 python3-venv unzip)
missing=()
for package in "${packages[@]}"; do
    [[ $(dpkg-query -W -f='${Status}' "$package" 2>/dev/null || true) == "install ok installed" ]] || missing+=("$package")
done
if ((${#missing[@]})); then
    export DEBIAN_FRONTEND=noninteractive
    apt-get update
    apt-get install -y "${missing[@]}"
fi
install -d -m 0755 "$root" "$root/releases" "$data" "$data/acme"
install -d -m 0700 "$data/backups"
install -d -o www-data -g www-data -m 0750 "$data/db"
install -d -o www-data -g www-data -m 0755 "$data/storage" "$data/storage/app" "$data/storage/app/public"
install -d -o www-data -g www-data -m 0750 "$data/storage/app/private" "$data/storage/framework/cache/data" "$data/storage/framework/sessions" "$data/storage/framework/views" "$data/storage/logs"
[[ ! -e $data/db/rental.sqlite ]] && runuser -u www-data -- touch "$data/db/rental.sqlite"
if [[ ! -e $data/app.env ]]; then
    (umask 027; cat >"$data/app.env" <<EOF
APP_NAME="租赁网"
APP_ENV=production
APP_KEY=base64:$(openssl rand -base64 32)
APP_DEBUG=false
APP_URL=https://$host
MEMBER_FRONTEND_URL=https://$host
APP_LOCALE=zh_CN
APP_FALLBACK_LOCALE=en
DB_CONNECTION=sqlite
DB_DATABASE=$data/db/rental.sqlite
SESSION_DRIVER=database
SESSION_COOKIE=rental_admin_session
SESSION_SECURE_COOKIE=true
CACHE_STORE=database
QUEUE_CONNECTION=database
LOG_LEVEL=warning
EOF
    )
    chgrp www-data "$data/app.env"
fi

echo "[2/5] Fetch and build frontend and backend"
release=$(mktemp -d "$root/releases/$(date -u +%Y%m%d%H%M%S)-XXXXXX")
keep_release=0
cleanup() { if (( ! keep_release )); then rm -rf -- "$release"; fi; }
trap cleanup EXIT
chmod 0755 "$release"
git clone --quiet --depth 1 --branch main -- "$front_repo" "$release/frontend"
git clone --quiet --depth 1 --branch main -- "$back_repo" "$release/backend"
front_sha=$(git -C "$release/frontend" rev-parse HEAD)
back_sha=$(git -C "$release/backend" rev-parse HEAD)
chown -R www-data:www-data "$release/frontend" "$release/backend"
install -d -o www-data -g www-data -m 0750 "$release/build-home"
(
    cd "$release/frontend"
    runuser -u www-data -- env HOME="$release/build-home" npm ci --no-audit --no-fund
    runuser -u www-data -- node --test business-rules.test.js
    runuser -u www-data -- env HOME="$release/build-home" VITE_RENTAL_MODE=api npm run build
)
(
    cd "$release/backend"
    mv storage storage.dist
    ln -s "$data/storage" storage
    ln -s "$data/storage/app/public" public/storage
    ln -s "$data/app.env" .env
    current_backend=$(readlink -f "$root/current/backend" || true)
    if [[ ${RENTAL_REUSE_LOCKED_VENDOR:-0} == 1 && -f "$current_backend/vendor/autoload.php" ]] &&
        cmp -s composer.json "$current_backend/composer.json" && cmp -s composer.lock "$current_backend/composer.lock"; then
        # Package files remain read-only. Composer regenerates its private metadata for this release.
        install -d -o www-data -g www-data vendor
        shopt -s dotglob
        for dependency in "$current_backend/vendor/"*; do
            case "${dependency##*/}" in
                composer|autoload.php)
                    cp -a -- "$dependency" vendor/
                    chown -hR www-data:www-data "vendor/${dependency##*/}"
                    ;;
                *) cp -al -- "$dependency" vendor/ ;;
            esac
        done
        runuser -u www-data -- env HOME="$release/build-home" composer dump-autoload --no-dev --no-interaction --optimize
    else
        runuser -u www-data -- env HOME="$release/build-home" composer install --no-dev --prefer-dist --no-interaction --optimize-autoloader
    fi
    runuser -u www-data -- php8.3 artisan filament:assets --no-interaction
    runuser -u www-data -- php8.3 artisan config:cache --no-interaction
)
rm -rf -- "$release/build-home" "$release/frontend/node_modules" "$release/backend/storage.dist"
chown -hR root:root "$release/frontend" "$release/backend"
chgrp www-data "$release/backend/bootstrap/cache/config.php"
chmod 0640 "$release/backend/bootstrap/cache/config.php"
printf "frontend=%s\nbackend=%s\n" "$front_sha" "$back_sha" >"$release/revisions"

# Fail the release if the shared Filament stylesheet or editor is missing.
admin_assets=(
    /css/filament/filament/app.css
    /js/filament/filament/app.js
    /js/filament/forms/components/rich-editor.js
)
for path in "${admin_assets[@]}"; do
    test -s "$release/backend/public$path"
done

# Keep Vite's content-hashed files available to pages that were opened before the release switch.
asset_archive="$root/frontend-assets/assets"
install -d -m 0755 "$asset_archive"
previous_entry=
if [[ -f $root/current/frontend/dist/index.html ]]; then
    previous_entry=$(sed -nE 's/.*src="(\/assets\/[^"]+\.js)".*/\1/p' "$root/current/frontend/dist/index.html")
fi
for assets in "$root/current/frontend/dist/assets" "$release/frontend/dist/assets"; do
    for asset in "$assets"/*; do
        [[ -f $asset && ! -L $asset ]] || continue
        archived="$asset_archive/${asset##*/}"
        [[ -e $archived ]] || ln -- "$asset" "$archived"
    done
done

echo "[3/5] Configure HTTPS and services"
cert=/etc/letsencrypt/live/rental-site
site=/etc/nginx/sites-available/rental-site
enabled=/etc/nginx/sites-enabled/rental-site
if [[ ! -e $cert/fullchain.pem ]]; then
    if [[ ! -x $root/certbot/bin/certbot ]]; then
        python3 -m venv "$root/certbot"
        "$root/certbot/bin/pip" install --disable-pip-version-check "certbot>=5.4,<6"
    fi
    cat >"$site" <<EOF
server {
    listen 80;
    server_name $host;
    location ^~ /.well-known/acme-challenge/ { root $data/acme; }
    location / { return 503; }
}
EOF
    ln -sfn "$site" "$enabled"
    nginx -t
    systemctl enable --now nginx
    systemctl reload nginx
    if [[ $host =~ ^[0-9]+(\.[0-9]+){3}$ ]]; then
        cert_args=(--ip-address "$host" --required-profile shortlived)
    else
        cert_args=(-d "$host")
    fi
    "$root/certbot/bin/certbot" certonly --non-interactive --agree-tos --register-unsafely-without-email --cert-name rental-site --webroot --webroot-path "$data/acme" "${cert_args[@]}"
fi
printf "%s\n" "$host" >"$root/host"
cat >"$site" <<EOF
server {
    listen 80;
    server_name $host;
    location ^~ /.well-known/acme-challenge/ { root $data/acme; }
    location / { return 308 https://$host\$request_uri; }
}
server {
    listen 443 ssl;
    server_name $host;
    ssl_certificate $cert/fullchain.pem;
    ssl_certificate_key $cert/privkey.pem;
    client_max_body_size 16m;
    root $root/current/frontend/dist;
    include /etc/nginx/snippets/rental-routes.conf;
}
EOF
cat >/etc/nginx/snippets/rental-routes.conf <<'EOF'
set $rental_maintenance 0;
if (-f /opt/rental/maintenance) { set $rental_maintenance 1; }
if ($remote_addr = 127.0.0.1) { set $rental_maintenance 0; }
if ($rental_maintenance = 1) { return 503; }
location ~ (^|/)\. { return 404; }
location ~* \.php(?:/|$) { return 404; }
location = /up { try_files /__rental_nonexistent__ @laravel; }
location ~ ^/(api|admin|livewire)(/|-[A-Za-z0-9]+/|$) {
    root /opt/rental/current/backend/public;
    try_files $uri @laravel;
}
location ~ ^/(css|js|fonts)/ {
    root /opt/rental/current/backend/public;
    try_files $uri =404;
    add_header Cache-Control "public, max-age=86400";
}
location ~ ^/(support-avatar\.webp|robots\.txt)$ {
    root /opt/rental/current/backend/public;
    try_files $uri =404;
    add_header Cache-Control "public, max-age=3600";
}
location /storage/ {
    alias /var/lib/rental/storage/app/public/;
    add_header Cache-Control "public, max-age=3600";
    add_header X-Content-Type-Options nosniff always;
}
location /assets/ {
    try_files $uri @rental_previous_assets;
    add_header Cache-Control "public, max-age=31536000, immutable";
}
location @rental_previous_assets {
    root /opt/rental/frontend-assets;
    try_files $uri =404;
    add_header Cache-Control "public, max-age=31536000, immutable";
}
location = /favicon.ico { add_header Cache-Control "no-cache"; try_files $uri =404; }
location = /logo.svg { add_header Cache-Control "no-cache"; try_files $uri =404; }
location = /static-cache.js { add_header Cache-Control "no-cache"; try_files $uri =404; }
location = /index.html { add_header Cache-Control "no-cache"; }
location = /home-neon.html { add_header Cache-Control "no-cache"; }
location / { try_files $uri $uri/ /index.html; }
location @laravel {
    include fastcgi_params;
    fastcgi_param SCRIPT_FILENAME /opt/rental/current/backend/public/index.php;
    fastcgi_param SCRIPT_NAME /index.php;
    fastcgi_param DOCUMENT_ROOT /opt/rental/current/backend/public;
    fastcgi_pass unix:/run/php/php8.3-fpm.sock;
}
EOF
ln -sfn "$site" "$enabled"
nginx -t
systemctl enable --now nginx php8.3-fpm
systemctl reload nginx

for name in queue schedule; do
    type=simple
    command="queue:work --queue=announcement-translations,default --sleep=3 --tries=3 --timeout=120"
    restart="Restart=always"
    if [[ $name == schedule ]]; then
        type=oneshot; command="schedule:run"; restart=""
    fi
    cat >"/etc/systemd/system/rental-$name.service" <<EOF
[Unit]
Description=Rental Laravel $name
After=network-online.target
[Service]
Type=$type
User=www-data
WorkingDirectory=$root/current/backend
ExecStart=/usr/bin/php8.3 artisan $command --no-interaction
TimeoutStopSec=135
$restart
[Install]
WantedBy=multi-user.target
EOF
done
cat >/etc/systemd/system/rental-schedule.timer <<'EOF'
[Unit]
Description=Run the rental scheduler once per minute
[Timer]
OnCalendar=*-*-* *:*:00
AccuracySec=1s
[Install]
WantedBy=timers.target
EOF
cat >/etc/systemd/system/rental-certificate.service <<EOF
[Unit]
Description=Renew the rental HTTPS certificate
[Service]
Type=oneshot
ExecStart=/usr/bin/flock -w 900 /run/lock/rental-certbot.lock $root/certbot/bin/certbot renew --cert-name rental-site --no-random-sleep-on-renew --quiet --deploy-hook "/usr/bin/systemctl reload nginx"
EOF
cat >/etc/systemd/system/rental-certificate.timer <<'EOF'
[Unit]
Description=Check the rental HTTPS certificate twice daily
[Timer]
OnCalendar=*-*-* 00,12:00:00
Persistent=true
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now rental-certificate.timer

echo "[4/5] Back up database, migrate, and switch release"
touch "$root/maintenance"
trap '(( $? == 0 )) || echo "Deployment stopped in maintenance. Database backups: /var/lib/rental/backups" >&2; cleanup' EXIT
systemctl stop rental-schedule.timer rental-queue.service
for ((attempt=0; attempt<90; attempt++)); do
    state=$(systemctl show -p ActiveState --value rental-schedule.service)
    [[ $state != active && $state != activating ]] && break
    sleep 1
done
[[ $state != active && $state != activating ]] || { echo "Previous scheduler is still running." >&2; exit 1; }
mapfile -t database < <(php8.3 -r '
    $config = (require $argv[1])["database"];
    $connection = $config["connections"][$config["default"]];
    printf("%s\n%s\n%s\n%s\n", $connection["driver"], $connection["database"],
        $connection["unix_socket"] ?? "", $connection["url"] ?? "");
' "$release/backend/bootstrap/cache/config.php")
backup="$data/backups/$(basename "$release")"
case "${database[0]:-}" in
    sqlite)
        test -f "${database[1]}"
        sqlite3 -cmd ".timeout 10000" "${database[1]}" ".backup $backup.sqlite"
        ;;
    mysql)
        [[ ${database[1]} =~ ^[a-zA-Z0-9_]+$ && -S ${database[2]} && -z ${database[3]:-} ]]
        (umask 077; mysqldump --protocol=socket --socket="${database[2]}" --single-transaction \
            --no-tablespaces --set-gtid-purged=OFF --databases "${database[1]}" | gzip >"$backup.mysql.sql.gz")
        gzip -t "$backup.mysql.sql.gz"
        ;;
    *) echo "Unsupported database driver for backup." >&2; exit 1 ;;
esac
(cd "$release/backend"; runuser -u www-data -- php8.3 artisan migrate --force --no-interaction)
keep_release=1
ln -sfn "$release" "$root/next"
mv -Tf "$root/next" "$root/current"
systemctl reload php8.3-fpm

echo "[5/5] Verify member site, administrator login and API"
probe() { curl --noproxy "*" --fail --silent --show-error --resolve "$host:443:127.0.0.1" --max-time 10 "https://$host$1"; }
probe / >"$release/frontend.html"
grep -q "/assets/" "$release/frontend.html"
if [[ -n $previous_entry ]]; then
    probe "$previous_entry" | cmp - "$asset_archive/${previous_entry##*/}"
fi
probe /admin/login >"$release/admin.html"
grep -q "livewire" "$release/admin.html"
for path in "${admin_assets[@]}"; do
    probe "$path" | cmp - "$release/backend/public$path"
done
probe /api/v1/languages | php8.3 -r '$payload = json_decode(stream_get_contents(STDIN), true, flags: JSON_THROW_ON_ERROR); exit(empty($payload["data"]) ? 1 : 0);'
probe /up >/dev/null
rm -f -- "$release/frontend.html" "$release/admin.html"
systemctl enable --now rental-queue.service rental-schedule.timer
systemctl is-active --quiet rental-queue.service
systemctl is-active --quiet rental-schedule.timer
rm -f -- "$root/maintenance"
cat "$release/revisions"
printf "Member site: https://%s/\nAdmin: https://%s/admin/login\n" "$host" "$host"
