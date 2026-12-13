---
title: How to run TMControlPanel on several hosts
description: Scale your Trackmania server panel with more GBX workers, a separate database host and a second application host that takes over on failure.
category: self-hosting
order: 4
updated: 2026-12-13
keywords:
  [
    tmcontrolpanel high availability,
    multiple hosts,
    gbx workers,
    failover,
    trackmania server panel cluster,
  ]
related: [install, metrics, upgrade]
---

At the end of this guide you know how to spread your panel over more processes or more machines. With two application hosts, one takes over the dedicated servers when the other fails.

You need a working [Docker Compose install](/guides/self-hosting/install), root access to every host, a recent [backup](/guides/self-hosting/backups) and, for more than one host, a private network between them. One host is enough for most setups.

## How servers are shared

The `gbx-service` container starts a front process and one or more workers. Workers hold the connections to the dedicated servers. A lease in Redis gives each server exactly one owner, also across hosts. If a worker or host disappears, its leases expire and another worker claims the servers.

The web panel is stateless: sessions live in Redis. Every host's panel can serve every server.

## Add more workers on one host

This is the simplest step. It limits the effect of a crash to the servers of one worker. Set the number in the `gbx-service` service:

```yaml
GBX_WORKERS: 2
```

Then run `docker compose up -d`. Allow roughly 80 to 150 MB of memory per worker, plus the front. `GBX_WORKERS: 0` runs everything in one process and must not be used with several hosts.

As a panel admin, open **Servers** in the admin section and the **Cluster** tab to see which worker owns which server.

## Plan more than one host

| Layout                                            | What it gives you             | Weak point                       |
| ------------------------------------------------- | ----------------------------- | -------------------------------- |
| Second app host, database stays on the first      | Survives a failed app process | Losing the first host stops both |
| Database and Redis on a third host, two app hosts | Either app host can fail      | The database host                |

A second application host does not make the database or Redis highly available. Database replication with Redis Sentinel is not covered by the provided files.

## Set up private networking

Never expose MariaDB, PostgreSQL, Redis or XML-RPC on a public interface. Connect the hosts with WireGuard or Tailscale, or use your provider's private network.

Allow only the application hosts to reach the database port (`3306` or `5432`), Redis (`6379`) and the XML-RPC ports of your dedicated servers (usually `5000`). Docker-published ports can bypass UFW, so also restrict access in the provider firewall or Docker's forwarding rules.

The examples use `100.64.0.10` for the host with the database. Use your own private address.

## Option A: share the first host's database

In the first host's `docker-compose.yml`, publish the database and Redis on the private address only:

```yaml
services:
  db:
    ports:
      - "100.64.0.10:3306:3306"
  redis:
    ports:
      - "100.64.0.10:6379:6379"
```

Add these `ports` lines to the existing services and run `docker compose up -d`.

## Option B: move the database to its own host

This takes a maintenance window: stop the panel and GBX service, dump the database, restore it on the new host and point the applications at it. Redis can start empty, which only signs users out.

Follow the [database host guide](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/database-host.md). It has the compose file for the storage host, the firewall rules, the dump and restore commands, row count checks and a rollback path.

That guide switches the first host to the node compose file. If your stack also runs the `dedicated` and `filemanager` services, you can keep your own `docker-compose.yml` instead: point `DATABASE_URL` and `REDIS_URI` in both services at the new host, and remove the `db` and `redis` services and their `depends_on` entries. Keep the old volumes until you are sure.

## Add the second application host

`docker-compose.node.yml` runs only the web panel and GBX service. It is a standalone file, not an override.

1. On the new host, install Docker and download it:

```bash
mkdir tmcontrolpanel-node && cd tmcontrolpanel-node
curl -fsSLO https://raw.githubusercontent.com/tmservers/tmcontrolpanel/master/docker-compose.node.yml
```

2. Create a `.env` file and copy the existing values from the first host. Do not generate new secrets.

```env
SHARED_DATABASE_URL=mysql://tmcontrolpanel:<encoded password>@100.64.0.10:3306/tmcontrolpanel
SHARED_REDIS_URI=redis://:<encoded password>@100.64.0.10:6379/0

SECRETS_KEY=<copy>
HETZNER_KEY=<copy>
NEXTAUTH_SECRET=<copy>
GBX_SERVICE_TOKEN=<copy>
WS_TICKET_SECRET=<copy>
PANEL_INTERNAL_TOKEN=<copy>

NADEO_CLIENT_ID=<copy>
NADEO_CLIENT_SECRET=<copy>
NADEO_SERVER_LOGIN=<copy>
NADEO_SERVER_PASSWORD='<copy>'
NADEO_REDIRECT_URI=https://panel.example.com/api/auth/callback/nadeo

NEXTAUTH_URL=https://panel.example.com
GBX_SERVICE_WS_URL=wss://gbx.example.com
WS_ALLOWED_ORIGINS=https://panel.example.com

GBX_NODE_ID=node-b
GBX_WORKERS=1
IMAGE_TAG=latest
```

Copy `DEFAULT_ADMINS` and `DEFAULT_PERMISSIONS` too if you use them. URL-encode passwords in the two connection URLs, then run `chmod 600 .env`. For PostgreSQL, use a `postgresql://` URL and add `IMAGE_SUFFIX=-postgres`.

3. Give each host its own `GBX_NODE_ID`. On the first host, add `GBX_NODE_ID: node-a` to the `gbx-service` environment. Keep the image version and `GBX_LEASE_TTL_MS` (default `15000`) the same everywhere. If you set `GBX_SERVICE_ENABLED_SERVERS`, the node can only take over the listed server IDs.

4. Validate and start:

```bash
docker compose -f docker-compose.node.yml config -q
docker compose -f docker-compose.node.yml up -d
docker compose -f docker-compose.node.yml logs --tail=100 tmcontrolpanel gbx-service
```

5. Set up a TLS reverse proxy on this host: panel traffic to `127.0.0.1:3000`, WebSockets to `127.0.0.1:3100`. Keep `/internal/*` private.

Each dedicated server must be reachable from both hosts. Change server addresses in the panel to private addresses where needed. A `dedicated` service that runs inside the first host's compose network is not reachable from the second host unless you publish its XML-RPC port on the private network.

For Coolify, use `docker-compose.coolify.node.yml` and follow the [backup host guide](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/backup-host.md).

## Check health

Run on each host:

```bash
curl -fsS http://127.0.0.1:3100/healthz
curl -fsS http://127.0.0.1:3100/health
curl -fsS http://127.0.0.1:3000/api/health
```

`/healthz` returns 200 when Redis is reachable and a worker is alive. `/api/health` also checks the database. The server and worker counts in `/health` cover the whole cluster, not one host.

## Test failover

Do this in a quiet window.

1. Stop the GBX service on the first host: `docker compose stop gbx-service`.
2. On the **Cluster** tab, check that the second host now owns the servers, and that chat and live pages work. A clean handover takes a few seconds.
3. Start it again with `docker compose start gbx-service`.
4. To test a crash, use `docker compose kill -s SIGKILL gbx-service`. With the default lease time, allow about 20 seconds.

The current round's in-memory match state and in-memory plugin state can be lost during a takeover.

## Route users to a healthy host

Use a load balancer, DNS failover or a manual switch in front of the two hosts, for both HTTPS and WSS. Probe `/api/health` and `/healthz`. No sticky sessions are needed. Live connections drop when their host dies and reconnect on their own.
