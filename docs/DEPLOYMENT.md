# EiClashTracker – VPS Deployment Guide

This guide covers deploying EiClashTracker (PostgreSQL, `@eiclashtracker/server`, and static `@eiclashtracker/web`) on a Linux VPS with TLS, automated migrations, and database backups.

---

## 1. Critical Requirement: Static Egress IP (Supercell API Whitelisting)

> **Important:** Deploy EiClashTracker on a host with a **dedicated, static outbound IPv4 address** (for example, a VPS from Hetzner Cloud, DigitalOcean, Linode/Akamai, Vultr, or AWS Lightsail/EC2 with an Elastic IP).

Why this matters:

- The official Clash of Clans API (`https://api.clashofclans.com/v1/...`, enabled in Phase 3) issues API keys that are **locked to specific whitelisted IP addresses** in the [Supercell Developer Portal](https://developer.clashofclans.com/).
- Serverless platforms and PaaS hosts with rotating or shared ephemeral egress IPs (Vercel, Netlify Functions, standard Fly.io/Render/Railway free tiers without static egress) will receive `403 accessDenied.invalidIp` responses whenever the egress IP changes.
- Keeping the backend and PostgreSQL on a single small VPS (1–2 vCPU, 1–2 GB RAM is plenty) guarantees a stable egress IP, low database latency, and predictable costs.

Verify your VPS's static outbound IPv4 address before creating a Phase 3 API key:

```bash
curl -4 https://ifconfig.me
```

Whitelist that exact IPv4 address when generating `COC_API_KEY` in the Supercell Developer Portal.

---

## 2. Server Prerequisites

Tested on Ubuntu 24.04 LTS / Debian 12:

1. **DNS**: Point an `A` record (e.g. `tracker.example.com`) to your VPS IPv4 address.
2. **Firewall (UFW)**: Allow only SSH, HTTP (for ACME/TLS redirect), and HTTPS. Never open PostgreSQL (`5432`) or Fastify (`3001`) directly to the public internet.

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

3. **Install Docker Engine + Docker Compose plugin** (official Docker docs) and **Node.js 22+** (to build the static web bundle, or build in CI and copy `apps/web/dist`).

---

## 3. Clone & Configure Environment Variables

```bash
git clone <your-repo-url> /opt/eiclashtracker
cd /opt/eiclashtracker
cp .env.example .env
chmod 600 .env
```

Generate strong random secrets:

```bash
# Session HMAC secret (must be >= 32 characters in production)
openssl rand -hex 32

# PostgreSQL password
openssl rand -base64 24
```

Edit `/opt/eiclashtracker/.env` for production:

```dotenv
NODE_ENV=production
HOST=0.0.0.0
PORT=3001

POSTGRES_DB=eiclashtracker
POSTGRES_USER=eiclashtracker
POSTGRES_PASSWORD=<generated-postgres-password>
DATABASE_URL=postgres://eiclashtracker:<generated-postgres-password>@postgres:5432/eiclashtracker

SESSION_SECRET=<generated-64-char-hex-secret>
CORS_ORIGIN=https://tracker.example.com
COOKIE_SECURE=true
TRUST_PROXY=true
AUTO_MIGRATE=true
SESSION_TTL_DAYS=30
LOG_LEVEL=info

# Phase 3: uncomment once whitelisted to your VPS static IPv4
# COC_API_KEY=<your-supercell-api-jwt>
```

> **Security:** Never commit `.env` to git. Keep file permissions at `600` owned by your deploy user.

---

## 4. Build the Static Web Frontend

Build `@eiclashtracker/web` so Caddy or Nginx can serve the compiled SPA directly:

```bash
cd /opt/eiclashtracker
npm ci
npm run build -w @eiclashtracker/web
```

This outputs static assets to `/opt/eiclashtracker/apps/web/dist`.

---

## 5. Start PostgreSQL & Backend with Docker Compose

```bash
cd /opt/eiclashtracker
docker compose up -d --build
```

Verify both containers are healthy:

```bash
docker compose ps
curl -fsS http://127.0.0.1:3001/api/health
# Expected: {"ok":true,"db":"ok","version":"0.2.0"}
```

Check dataset serving:

```bash
curl -fsSI http://127.0.0.1:3001/api/dataset
# Expected: HTTP/1.1 200 OK with ETag and Cache-Control headers
```

---

## 6. Running Database Migrations

SQL migrations live in `apps/server/src/db/migrations/` and are tracked in the `schema_migrations` table.

- **Automatic (default):** When `AUTO_MIGRATE=true`, the server runs any pending `.sql` migrations inside transactions before opening the HTTP port.
- **Manual (recommended for blue/green or multi-instance setups):** Set `AUTO_MIGRATE=false` in `.env` and run migrations explicitly before restarting the server:

```bash
docker compose run --rm server node apps/server/dist/migrate-cli.js
```

---

## 7. Reverse Proxy with TLS

Because the web app and API are served from the **same origin** (`https://tracker.example.com` and `https://tracker.example.com/api/*`), session cookies (`eict_session`, `HttpOnly`, `SameSite=Lax`, `Secure`) work reliably without third-party cookie restrictions.

### Option A: Caddy (Recommended — Automatic HTTPS)

Install Caddy and write `/etc/caddy/Caddyfile`:

```caddyfile
tracker.example.com {
    encode zstd gzip

    # Reverse proxy backend API requests to Fastify
    handle /api/* {
        reverse_proxy 127.0.0.1:3001
    }

    # Serve static React SPA with client-side fallback
    handle {
        root * /opt/eiclashtracker/apps/web/dist
        try_files {path} /index.html
        file_server
    }

    header {
        X-Content-Type-Options nosniff
        X-Frame-Options DENY
        Referrer-Policy strict-origin-when-cross-origin
    }
}
```

Reload Caddy:

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

### Option B: Nginx + Certbot

Create `/etc/nginx/sites-available/eiclashtracker`:

```nginx
server {
    listen 80;
    server_name tracker.example.com;

    root /opt/eiclashtracker/apps/web/dist;
    index index.html;

    client_max_body_size 5m;

    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

Enable the site and provision TLS certificates:

```bash
sudo ln -s /etc/nginx/sites-available/eiclashtracker /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d tracker.example.com
```

---

## 8. PostgreSQL Backups & Restore

Schedule daily compressed backups using `pg_dump` via cron.

Create `/usr/local/bin/backup-eiclashtracker.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="/var/backups/eiclashtracker"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

cd /opt/eiclashtracker
docker compose exec -T postgres pg_dump \
  -U "${POSTGRES_USER:-eiclashtracker}" \
  -d "${POSTGRES_DB:-eiclashtracker}" \
  --format=custom \
  --compress=9 \
  > "${BACKUP_DIR}/eiclashtracker-${TIMESTAMP}.dump"

# Retain 14 days of daily backups
find "$BACKUP_DIR" -type f -name 'eiclashtracker-*.dump' -mtime +14 -delete
```

```bash
sudo chmod 700 /usr/local/bin/backup-eiclashtracker.sh
# Add daily 03:15 UTC cron job:
# 15 3 * * * /usr/local/bin/backup-eiclashtracker.sh
```

Copy backups off-host (e.g. Backblaze B2, S3, or Hetzner Storage Box via `rclone` or `restic`).

### Restoring a Backup

```bash
cd /opt/eiclashtracker
docker compose stop server
docker compose exec -T postgres pg_restore \
  -U "${POSTGRES_USER:-eiclashtracker}" \
  -d "${POSTGRES_DB:-eiclashtracker}" \
  --clean --if-exists \
  < /var/backups/eiclashtracker/eiclashtracker-YYYYMMDDTHHMMSSZ.dump
docker compose start server
```

---

## 9. Routine Operations & Upgrades

```bash
cd /opt/eiclashtracker
git pull --ff-only
npm ci
npm run build -w @eiclashtracker/web
docker compose up -d --build
docker compose logs -f --tail=100 server
```

### Production Security Checklist

- [ ] Static IPv4 confirmed and recorded for Phase 3 Supercell API key whitelisting.
- [ ] `NODE_ENV=production`, `COOKIE_SECURE=true`, `TRUST_PROXY=true`, and a 32+ byte random `SESSION_SECRET` are set in `.env`.
- [ ] `postgres` and `server` ports are bound to `127.0.0.1` only; UFW allows only `22`, `80`, `443`.
- [ ] HTTPS is enforced by Caddy or Nginx before logging in.
- [ ] Automated off-host PostgreSQL backups are enabled and restore-tested.
