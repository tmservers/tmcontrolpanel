# Prometheus metrics

The GBX service can expose metrics in the Prometheus text format. The web panel has no Prometheus endpoint of its own, but shows the GBX metrics on an admin page.

## Admin page

**Admin > Metrics** in the panel (`/admin/metrics`) shows connected servers, connection errors, workers, leases, plugin errors and sandbox time, the event archive, HTTP routes and per-process memory, CPU and event loop delay. It needs no Prometheus setup: the panel reads `GET /internal/metrics` with `GBX_SERVICE_TOKEN`, whether or not `METRICS_TOKEN` or `METRICS_PORT` is set. Admins can always open it; other users need the `metrics:view` permission on a role.

With several nodes, each front stores its node's snapshot in Redis every 15 seconds (expiring after 45), so the page shows every node whichever front the panel reaches. The node the panel talks to is current; the others can be up to 15 seconds old. Counters are totals since each process started.

## Setup

Metrics are off by default, and `/metrics` then answers 404. Enable either or both modes on the `gbx-service` container:

| Variable        | Default     | Effect                                                                                                                             |
| --------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `METRICS_TOKEN` | unset       | At least 32 characters. Enables `GET /metrics` on the service port (3100), which requires `Authorization: Bearer <METRICS_TOKEN>`. |
| `METRICS_PORT`  | unset       | Starts a separate listener that serves only `GET /metrics`, **without authentication**.                                            |
| `METRICS_HOST`  | `127.0.0.1` | Interface of the `METRICS_PORT` listener.                                                                                          |

Use the token when Prometheus reaches the service over a public or shared network, with HTTPS in front of it.

Use the internal listener only on an interface or private network you trust. `127.0.0.1` inside a container is reachable from that container only, so set `METRICS_HOST=0.0.0.0` when Prometheus runs in another container on the same Docker network. Only do this on a private network, and don't publish the port.

## Workers and nodes

With `GBX_WORKERS` of 1 or more, the front process serves `/metrics` and collects a snapshot from each local worker over IPC on every scrape. Workers have no port of their own. A worker that doesn't answer within 2 seconds is left out of that scrape and reported as `tmcp_metrics_worker_up{worker}` 0.

Every series has these labels:

- `node`: the `GBX_NODE_ID` of the container.
- `worker`: `main` with `GBX_WORKERS=0`, otherwise `front` or the worker slot (`1` to N). On `tmcp_metrics_worker_up` it is the slot being reported.

With several nodes, scrape each node as its own target. A scrape only covers the node that answers it, so don't point Prometheus at a load balancer.

All workers of a node share one event spool directory, and each reports its size. Use `max by (node) (tmcp_event_archive_spool_bytes)`, not a sum.

## Scrape configuration

With a token, on the service port:

```yaml
scrape_configs:
  - job_name: tmcontrolpanel-gbx
    scheme: https
    authorization:
      type: Bearer
      credentials_file: /etc/prometheus/tmcp-metrics-token
    static_configs:
      - targets: ["gbx-a.example.com", "gbx-b.example.com"]
```

With the internal listener (`METRICS_PORT=9100`, `METRICS_HOST=0.0.0.0`) and Prometheus on the same Docker network:

```yaml
scrape_configs:
  - job_name: tmcontrolpanel-gbx
    static_configs:
      - targets: ["gbx-service:9100"]
```

## Metrics

| Metric                                             | Type      | Description                                                                                               |
| -------------------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------- |
| `tmcp_gbx_servers_managed`                         | gauge     | Servers with a runtime in the process.                                                                    |
| `tmcp_gbx_servers_connected`                       | gauge     | Servers connected to their dedicated server.                                                              |
| `tmcp_gbx_connects_total`                          | counter   | Successful connections to a dedicated server.                                                             |
| `tmcp_gbx_disconnects_total`                       | counter   | Connections that ended.                                                                                   |
| `tmcp_gbx_connection_errors_total`                 | counter   | Failed connection attempts.                                                                               |
| `tmcp_gbx_reconnect_attempts_total`                | counter   | Reconnects scheduled after a failed or lost connection.                                                   |
| `tmcp_cluster_leases_owned`                        | gauge     | Server leases held by a worker.                                                                           |
| `tmcp_cluster_lease_acquired_total`                | counter   | Server leases acquired.                                                                                   |
| `tmcp_cluster_lease_lost_total{reason}`            | counter   | Leases given up or lost: `lost`, `overdue`, `released`, `removed` or `shutdown`.                          |
| `tmcp_cluster_workers_live`                        | gauge     | Worker processes running on the node, reported by the front.                                              |
| `tmcp_metrics_worker_up{worker}`                   | gauge     | Whether the worker answered the last scrape.                                                              |
| `tmcp_plugin_errors_total{plugin,kind}`            | counter   | Sandboxed plugin errors: `error`, `timeout` or `fault`.                                                   |
| `tmcp_plugin_sandbox_duration_seconds{plugin}`     | histogram | Time spent executing sandboxed plugin code per entry.                                                     |
| `tmcp_event_archive_spool_bytes`                   | gauge     | Size of the shared event spool directory.                                                                 |
| `tmcp_event_archive_events_total`                  | counter   | Events written to the spool.                                                                              |
| `tmcp_event_archive_dropped_events_total`          | counter   | Events dropped because the spool was full or unwritable.                                                  |
| `tmcp_event_archive_uploaded_bytes_total`          | counter   | Compressed bytes uploaded to the archive bucket.                                                          |
| `tmcp_http_requests_total{method,route,status}`    | counter   | HTTP requests handled on the service port.                                                                |
| `tmcp_http_request_duration_seconds{method,route}` | histogram | HTTP request latency.                                                                                     |
| `tmcp_ws_connections{channel}`                     | gauge     | Open live WebSocket connections.                                                                          |
| `tmcp_ws_connections_total{channel}`               | counter   | WebSocket connections accepted.                                                                           |
| `tmcp_ws_messages_sent_total{channel}`             | counter   | WebSocket messages sent.                                                                                  |
| `process_resident_memory_bytes`                    | gauge     | Resident memory of the process.                                                                           |
| `nodejs_heap_used_bytes`                           | gauge     | V8 heap in use.                                                                                           |
| `process_cpu_seconds_total`                        | counter   | User and system CPU time.                                                                                 |
| `process_start_time_seconds`                       | gauge     | Process start time since the Unix epoch.                                                                  |
| `nodejs_eventloop_delay_seconds{quantile}`         | gauge     | Event loop delay over the current window (reset every minute): quantiles `0.5`, `0.99` and `1` (maximum). |

The event archive metrics exist only when the [event archive](event-archive.md) is on.
