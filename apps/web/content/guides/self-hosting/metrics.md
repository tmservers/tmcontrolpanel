---
title: How to monitor TMControlPanel with metrics and Prometheus
description: Monitor your Trackmania server panel with the built-in Metrics page, health checks and an optional Prometheus endpoint on the GBX service.
category: self-hosting
order: 7
updated: 2026-12-13
keywords:
  [
    tmcontrolpanel metrics,
    prometheus,
    trackmania server monitoring,
    health check,
  ]
related: [multi-host, install, health-watchdog]
---

At the end of this guide you can see how your panel is doing, probe it from an uptime monitor and, if you want, collect metrics with Prometheus. You need a running [self-hosted panel](/guides/self-hosting/install). Editing the settings requires shell access to the host.

## Use the Metrics page

The panel has a built-in page that needs no setup. Open **Metrics** in the admin section of the sidebar. Panel admins can always open it. Other users need the `metrics:view` permission on a role.

It shows connected servers and connection errors, workers and leases, plugin errors and sandbox time, the event archive, HTTP routes, and memory, CPU and event loop delay per process.

With several hosts, the page shows every node. Numbers from other nodes can be up to 15 seconds old. Counters are totals since each process started, so they reset after a restart.

## Check health

| Request                          | Returns 200 when                                |
| -------------------------------- | ----------------------------------------------- |
| `http://<panel>:3000/api/health` | The database, Redis and the GBX service respond |
| `http://<gbx>:3100/healthz`      | Redis is reachable and a worker is alive        |

```bash
curl -fsS http://localhost:3000/api/health
curl -fsS http://localhost:3100/healthz
curl -s http://localhost:3100/health
```

`/api/health` answers 503 if any check fails and lists which one. `/health` reports the number of servers, how many are connected and how many workers are alive.

Point an uptime monitor at these. A healthy panel does not prove that every dedicated server is connected, so also watch the connected count. To be warned about a single game server, use the [health watchdog](/guides/managing/health-watchdog).

## Turn on the Prometheus endpoint

Only the GBX service exposes Prometheus metrics. It is off by default, and `/metrics` then answers 404. There are two modes.

| Variable        | Default     | Effect                                                                                             |
| --------------- | ----------- | -------------------------------------------------------------------------------------------------- |
| `METRICS_TOKEN` | unset       | At least 32 characters. Enables `GET /metrics` on port 3100, with `Authorization: Bearer <token>`. |
| `METRICS_PORT`  | unset       | Starts a separate listener for `/metrics` only, **without authentication**.                        |
| `METRICS_HOST`  | `127.0.0.1` | Address the separate listener binds to.                                                            |

### With a token

1. Generate a token and add it to `.env`:

```bash
echo "METRICS_TOKEN=$(openssl rand -hex 32)" >> .env
```

2. In `docker-compose.yml`, uncomment the line in the `gbx-service` environment and leave its value empty, so it is read from `.env`:

```yaml
METRICS_TOKEN:
```

3. Run `docker compose up -d`, then test:

```bash
curl -fsS -H "Authorization: Bearer <token>" http://localhost:3100/metrics | head
```

By default port 3100 is bound to localhost. To scrape from elsewhere, go through your HTTPS reverse proxy. If you use the rule that only allows `/ws/` and `/health`, add `/metrics`:

```nginx
location ~ ^/(?!(ws/|health$|metrics$)) {
    return 404;
}
```

### With an internal listener

Use this when Prometheus runs in the same Docker network. Set on `gbx-service`:

```yaml
METRICS_PORT: 9100
METRICS_HOST: 0.0.0.0
```

> [!WARNING]
> This listener has no authentication. Do not publish port 9100, and only bind to `0.0.0.0` on a private network.

## Configure Prometheus

For the internal listener:

```yaml
scrape_configs:
  - job_name: tmcontrolpanel-gbx
    static_configs:
      - targets: ["gbx-service:9100"]
```

For the token over HTTPS, save the token in a file that Prometheus can read:

```yaml
scrape_configs:
  - job_name: tmcontrolpanel-gbx
    scheme: https
    authorization:
      type: Bearer
      credentials_file: /etc/prometheus/tmcp-metrics-token
    static_configs:
      - targets: ["gbx.example.com"]
```

With several hosts, list each one as its own target. A scrape covers only the node that answers, so do not scrape through a load balancer.

## Useful metrics

| Metric                                     | What it tells you                           |
| ------------------------------------------ | ------------------------------------------- |
| `tmcp_gbx_servers_managed`                 | Servers handled by a process                |
| `tmcp_gbx_servers_connected`               | Servers connected to their dedicated server |
| `tmcp_gbx_connection_errors_total`         | Failed connection attempts                  |
| `tmcp_cluster_workers_live`                | Worker processes on a node                  |
| `tmcp_cluster_lease_lost_total{reason}`    | Server leases given up or lost              |
| `tmcp_plugin_errors_total{plugin,kind}`    | Plugin errors and timeouts                  |
| `tmcp_ws_connections{channel}`             | Open live connections from browsers         |
| `tmcp_http_request_duration_seconds`       | Request latency of the GBX service          |
| `process_resident_memory_bytes`            | Memory use per process                      |
| `nodejs_eventloop_delay_seconds{quantile}` | How far a process is lagging                |

Every series has a `node` label (the `GBX_NODE_ID`) and a `worker` label. The full list is in the [metrics reference](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/metrics.md).

Some starting points for alerts:

```text
up{job="tmcontrolpanel-gbx"} == 0
sum(tmcp_gbx_servers_managed) - sum(tmcp_gbx_servers_connected) > 0
tmcp_metrics_worker_up == 0
```

Give the second one a delay of a few minutes, so a server restart does not page you. A server you switched off also counts as not connected.

## Read the logs

```bash
docker compose logs -f gbx-service
docker compose logs -f tmcontrolpanel
```

Connection errors, plugins, chat commands and match recording are logged by the GBX service. Set `LOG_LEVEL` to `debug` on a service for more detail. Both containers also support error reporting to Sentry, described in the [README](https://github.com/tmservers/tmcontrolpanel#readme).
