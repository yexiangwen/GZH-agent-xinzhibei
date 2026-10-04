#!/usr/bin/env bash
set -euo pipefail

app_dir=/opt/gzh-agent-5bd2a1a
site_host=gzh.101-33-35-233.sslip.io
test "$(id -u)" = 0
test -f "$app_dir/.env"
test -f "$app_dir/server/app.mjs"
test -f "$app_dir/dist/client/index.html"

# Install from Caddy's official Ubuntu/Debian repository.
apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key -o /tmp/gzh-caddy-key.asc
gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg /tmp/gzh-caddy-key.asc
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt -o /etc/apt/sources.list.d/caddy-stable.list
chmod 644 /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
apt-get update
apt-get install -y caddy

# Keep a private backup; do not display or copy credentials into the script.
backup_dir=$(mktemp -d /root/gzh-https-backup.XXXXXX)
chmod 700 "$backup_dir"
cp -p "$app_dir/.env" "$backup_dir/env"
cp -p "$app_dir/server/app.mjs" "$backup_dir/app.mjs"
cp -p "$app_dir/server/index.mjs" "$backup_dir/index.mjs"
if test -f /etc/caddy/Caddyfile; then cp -p /etc/caddy/Caddyfile "$backup_dir/Caddyfile"; fi

cd "$app_dir"
GZH_SITE_HOST="$site_host" node --input-type=module <<'NODE'
import {readFileSync,writeFileSync} from 'node:fs';
const appFile='server/app.mjs',indexFile='server/index.mjs';
let app=readFileSync(appFile,'utf8'),index=readFileSync(indexFile,'utf8');
if(!app.includes("if(config.trustProxy)app.set('trust proxy','loopback');")){
 const anchor="const app=express();app.disable('x-powered-by');";
 if(!app.includes(anchor))throw new Error('App source differs from expected version.');
 app=app.replace(anchor,anchor+"\n if(config.trustProxy)app.set('trust proxy','loopback');");
}
if(!index.includes("trustProxy:process.env.TRUST_PROXY==='loopback'")){
 const anchor='const config={mode,origin,';
 if(!index.includes(anchor))throw new Error('Server source differs from expected version.');
 index=index.replace(anchor,anchor+"trustProxy:process.env.TRUST_PROXY==='loopback',");
}
let env=readFileSync('.env','utf8');
if(!/^APP_MODE=["']?live["']?\s*$/m.test(env))throw new Error('Live mode must be configured first.');
env=env.split(/\r?\n/).filter(line=>!/^\s*(APP_ORIGIN|TRUST_PROXY)\s*=/.test(line)).join('\n').trimEnd();
env+='\nAPP_ORIGIN='+JSON.stringify('https://'+process.env.GZH_SITE_HOST)+'\nTRUST_PROXY="loopback"\n';
writeFileSync(appFile,app);writeFileSync(indexFile,index);writeFileSync('.env',env);
console.log('HTTPS origin and local proxy configured; credentials retained.');
NODE

cat > /etc/caddy/Caddyfile <<CADDY
$site_host {
    @developer path /api/mail-settings /api/mail-settings/*
    handle @developer {
        respond "Not found" 404
    }
    handle {
        reverse_proxy 127.0.0.1:4174
    }
}
CADDY
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
node --check server/app.mjs
node --check server/index.mjs
npm test
systemctl restart gzh-agent
curl -fsS --retry 8 --retry-connrefused --retry-delay 1 --max-time 10 http://127.0.0.1:4174/api/bootstrap -o /dev/null
systemctl enable caddy
systemctl reload-or-restart caddy

printf '\nChecking public HTTPS. Certificate issuance may take a moment.\n'
if curl -fsS --retry 8 --retry-all-errors --retry-delay 3 --max-time 10 "https://$site_host/api/bootstrap" -o /dev/null; then
    printf '\nHTTPS ready: https://%s/\n' "$site_host"
else
    printf '\nHTTPS verification did not pass yet. Recent Caddy logs:\n'
    journalctl -u caddy -n 25 --no-pager
    exit 1
fi
