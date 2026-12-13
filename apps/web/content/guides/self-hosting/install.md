---
title: How to self-host TMControlPanel with Docker Compose
description: Install your own Trackmania server panel with Docker Compose. Covers .env, the database, Redis, the GBX service, HTTPS and first sign-in.
category: self-hosting
order: 1
updated: 2026-12-13
keywords:
  [
    self-hosted trackmania server panel,
    trackmania server control panel docker,
    tmcontrolpanel install,
    trackmania docker compose,
  ]
related: [nadeo-oauth, backups, upgrade]
---

TMControlPanel is a web panel for managing Trackmania dedicated servers. You can use the hosted panel at [tmcontrolpanel.com](https://tmcontrolpanel.com) or run your own. At the end of this guide you have your own panel running in Docker, with a database, Redis, a dedicated server, and you are signed in as its admin.

Self-hosting takes some technical knowledge. You should be comfortable with a Linux shell, Docker Compose, environment variables and, for a public panel, a reverse proxy with HTTPS. You are responsible for your own deployment and its data.

## What you need

- A Linux machine with [Docker](https://docs.docker.com/engine/install/) and the [Docker Compose plugin](https://docs.docker.com/compose/install/), plus `curl` and `openssl`. You need permission to run `docker` commands.
- A Trackmania (Ubisoft) account.
- A dedicated server login and password from the [dedicated server manager](https://www.trackmania.com/player/dedicated-servers). See [Get a dedicated server login](/guides/getting-started/dedicated-server-login).
- A Trackmania OAuth application for sign-in. See [Sign in with Trackmania](/guides/self-hosting/nadeo-oauth).
- For a public panel: a domain name and a reverse proxy that handles TLS.

> [!NOTE]
> The panel uses the dedicated server login to call Nadeo's APIs, for example to look up maps and player names. It starts without it, but those features fail until the login and password are correct.

## What gets installed

| Service          | What it does                                                                                            | Port                      |
| ---------------- | ------------------------------------------------------------------------------------------------------- | ------------------------- |
| `tmcontrolpanel` | The web panel. Also runs the database migrations on start.                                              | `3000`                    |
| `gbx-service`    | Holds the connections to your dedicated servers, runs plugins, records matches and serves live updates. | `3100`, on localhost only |
| `db`             | MariaDB database.                                                                                       | not published             |
| `redis`          | Sessions, live state and server ownership.                                                              | not published             |
| `dedicated`      | A Trackmania dedicated server.                                                                          | `2350` TCP and UDP        |
| `filemanager`    | File access to the dedicated server.                                                                    | not published             |

Your browser connects to two of these: the panel for the pages and the GBX service for live updates over WebSockets.

## 1. Download the compose file

```bash
mkdir tmcontrolpanel && cd tmcontrolpanel
curl -fsSLO https://raw.githubusercontent.com/tmservers/tmcontrolpanel/master/docker-compose.yml
```

The directory name becomes the Compose project name, so container names start with `tmcontrolpanel-`.

## 2. Create the .env file

The compose file reads values from a `.env` file next to it. Generate the secrets first:

```bash
cat > .env <<EOF
MARIADB_ROOT_PASSWORD=$(openssl rand -hex 24)
MARIADB_PASSWORD=$(openssl rand -hex 24)
REDIS_PASSWORD=$(openssl rand -hex 24)
SECRETS_KEY=$(openssl rand -hex 32)
HETZNER_KEY=$(openssl rand -hex 32)
NEXTAUTH_SECRET=$(openssl rand -hex 32)
GBX_SERVICE_TOKEN=$(openssl rand -hex 32)
WS_TICKET_SECRET=$(openssl rand -hex 32)
PANEL_INTERNAL_TOKEN=$(openssl rand -hex 32)
EOF
chmod 600 .env
```

Then open `.env` and add your own values:

```env
# From your Trackmania OAuth application
NADEO_CLIENT_ID=<client id>
NADEO_CLIENT_SECRET=<client secret>

# Your dedicated server login, used by the panel to call Nadeo
NADEO_SERVER_LOGIN=<dedicated server login>
NADEO_SERVER_PASSWORD='<dedicated server password>'

# The login for the dedicated server container, usually the same as above
TM_MASTERSERVER_LOGIN=<dedicated server login>
TM_MASTERSERVER_PASSWORD='<dedicated server password>'

# Your player login, see below
DEFAULT_ADMINS=<your login>
```

Keep the single quotes around passwords so characters such as `$` are not read as variables.

| Variable                                | Purpose                                                                      |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| `SECRETS_KEY`                           | Encrypts stored server passwords and API keys. At least 32 characters.       |
| `HETZNER_KEY`                           | Encrypts cloud provider tokens and SSH keys. Required to use cloud projects. |
| `NEXTAUTH_SECRET`                       | Signs sign-in sessions.                                                      |
| `GBX_SERVICE_TOKEN`, `WS_TICKET_SECRET` | Shared by the web panel and GBX service. At least 32 characters.             |
| `PANEL_INTERNAL_TOKEN`                  | Only for the experimental Codriver `/co` chat command.                       |

> [!WARNING]
> Copy `SECRETS_KEY` and `HETZNER_KEY` to a password manager and do not change them later. Without the right key the stored credentials cannot be decrypted.

### Set the first admin

`DEFAULT_ADMINS` is a comma-separated list of player logins, without spaces. A login is the 22-character form of your Trackmania account ID. It is not your nickname. To convert an account ID (the long ID with dashes, shown for your player on sites such as trackmania.io):

```bash
python3 -c "import base64,uuid; print(base64.urlsafe_b64encode(uuid.UUID('<account-id>').bytes).decode().rstrip('='))"
```

`DEFAULT_PERMISSIONS` works the same way and grants [permissions](https://github.com/tmservers/tmcontrolpanel#permissions) to every new user, for example `servers:view,groups:view`. Leave it unset to give new users none.

Both settings are applied only at a user's first sign-in, so set them before you sign in.

## 3. Edit the compose file

Some values are written directly in `docker-compose.yml`, so `.env` does not override them. For a test on your own computer the defaults work. Otherwise change these:

| Setting              | Service          | Set it to                                                                         |
| -------------------- | ---------------- | --------------------------------------------------------------------------------- |
| `NEXTAUTH_URL`       | `tmcontrolpanel` | The address of your panel, for example `https://panel.example.com`                |
| `NADEO_REDIRECT_URI` | `tmcontrolpanel` | That address plus `/api/auth/callback/nadeo`                                      |
| `GBX_SERVICE_WS_URL` | `tmcontrolpanel` | The address browsers use for the GBX service, for example `wss://gbx.example.com` |
| `WS_ALLOWED_ORIGINS` | `gbx-service`    | The address of your panel                                                         |
| `NADEO_CONTACT`      | both             | A way to reach you, such as your Discord name or email                            |

`TMEVENTS_REDIRECT_URI` only matters if you import events from Trackmania Events.

Two settings in the other services are worth changing now. Set your own XML-RPC password on `dedicated`, and a password on `filemanager`:

```yaml
dedicated:
  environment:
    TM_AUTHORIZATION_SUPERADMIN_PASSWORD: <superadmin password>

filemanager:
  environment:
    FM_PASSWORD: <file manager password>
```

Add these lines to the existing service blocks. Do not replace the blocks.

## 4. Start the stack

```bash
docker compose up -d
docker compose ps
docker compose logs tmcontrolpanel gbx-service
curl http://localhost:3100/health
```

The web container applies the database migrations on its first start. If a container keeps restarting, its log usually names a missing or too short secret.

## 5. Make the panel reachable

On your own computer, open `http://localhost:3000` and skip to step 6.

### Public panel with HTTPS

Put a reverse proxy in front of both the panel (port 3000) and the GBX service (port 3100). A page served over HTTPS may only open `wss://` sockets, so the GBX service needs TLS too. The proxy must pass WebSocket upgrades.

Only `/ws/*` and `/health` of the GBX service should be public. The `/internal/*` routes are for the web container only. With Nginx Proxy Manager:

1. Create a proxy host such as `gbx.example.com` that forwards to `http://gbx-service:3100`. If the proxy does not share a Docker network with the stack, forward to an address it can reach instead.
2. Turn on **Websockets Support**, request a certificate on the **SSL** tab and enable **Force SSL**.
3. On the **Advanced** tab, add:

```nginx
location ~ ^/(?!(ws/|health$)) {
    return 404;
}
```

Create a second proxy host for the panel on port 3000. When the proxy runs on the same machine, change the panel's port mapping to `127.0.0.1:3000:3000` so it cannot be reached around the proxy.

Check the result:

```bash
curl -i https://gbx.example.com/health             # 200
curl -i https://gbx.example.com/internal/servers   # 404
```

### Private network without HTTPS

For a panel on a trusted LAN or VPN, publish the GBX port by changing `"127.0.0.1:3100:3100"` to `"3100:3100"`. Set `GBX_SERVICE_WS_URL` to `ws://<host>:3100`, and point `NEXTAUTH_URL`, `NADEO_REDIRECT_URI` and `WS_ALLOWED_ORIGINS` at `http://<host>:3000`. Do not do this on a public address.

## 6. Sign in

1. Open your panel address.
2. Click **Sign in with Ubisoft** and allow access.
3. Check that the sidebar shows the admin pages such as **Users** and **Servers**.

If the admin pages are missing, your `DEFAULT_ADMINS` value did not match. Look up your login and make yourself admin in the database:

```bash
docker compose exec db sh -c 'exec mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" tmcontrolpanel -e "SELECT login, nickName, admin FROM users;"'
docker compose exec db sh -c 'exec mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" tmcontrolpanel -e "UPDATE users SET admin = 1 WHERE login = \"<your login>\";"'
```

Then sign out and in again.

## 7. Add your dedicated server

As a panel admin, open **Servers** in the admin section of the sidebar, click **Add Server** and enter:

| Field                    | Value for the included server       |
| ------------------------ | ----------------------------------- |
| **Name**                 | Any name                            |
| **Host**                 | `dedicated`                         |
| **Port**                 | `5000`                              |
| **User**                 | `SuperAdmin`                        |
| **Password**             | The superadmin password from step 3 |
| **Filemanager url**      | `http://filemanager:3300`           |
| **Filemanager password** | The `FM_PASSWORD` from step 3       |

Open TCP and UDP port 2350 in your firewall so players can join. To connect a server that runs somewhere else, see [Add an existing server](/guides/getting-started/add-existing-server).

## PostgreSQL instead of MariaDB

Choose the database before the first start. Change both image names to their `-postgres` variants, `marijnregterschot/tmcontrolpanel-postgres` and `marijnregterschot/tmcontrolpanel-gbx-service-postgres`. Set `DATABASE_URL` in both services to:

```yaml
DATABASE_URL: postgresql://tmcontrolpanel:${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD}@db:5432/tmcontrolpanel
```

Replace the `db` service and the `db-data` volume:

```yaml
services:
  db:
    image: postgres:17-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: tmcontrolpanel
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD}
      POSTGRES_DB: tmcontrolpanel
    volumes:
      - postgres-data:/var/lib/postgresql/data

volumes:
  postgres-data:
```

Add `POSTGRES_PASSWORD` to `.env` with `openssl rand -hex 24`.

## Other setups

- **Existing PyPlanet or EvoSC stack:** add the panel services to your compose file, as described in the [README](https://github.com/tmservers/tmcontrolpanel#pyplanetevosc-stack-setup).
- **Coolify:** use `docker-compose.coolify.yml` from the repository.

Before you put real servers on the panel, set up [backups](/guides/self-hosting/backups).
