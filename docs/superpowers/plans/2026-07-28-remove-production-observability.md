# Remove Production Observability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove Grafana Alloy log shipping from production deploy while preserving local observability and app metrics.

**Architecture:** Production deploy remains a Docker Compose stack with only the API and Postgres services. Container logs stay local through Docker's existing `json-file` driver rotation. Local Prometheus, Grafana, Loki, Promtail, and app `/metrics` remain unchanged.

**Tech Stack:** Docker Compose, Grafana Alloy removal, Node.js/TypeScript app left unchanged.

---

## File Structure

- Modify: `docker-compose.deploy.yml` removes the `alloy` service, inline `alloy_config`, `alloy_data` volume, and production monitoring aliases that only supported Alloy/log shipping.
- Modify: `.env` removes `GRAFANA_LOKI_*` values from the production environment.
- Modify: `.env.example` removes `GRAFANA_LOKI_*` placeholders from documented configuration.
- No change: `docker-compose.yml` keeps local observability.
- No change: `src/metrics.ts`, `src/index.ts`, and `package.json` keep app metrics and `prom-client`.

### Task 1: Remove Production Alloy

**Files:**
- Modify: `docker-compose.deploy.yml:17-128`

- [ ] **Step 1: Remove Alloy-only API network alias**

Change the `api` service network block from:

```yaml
    networks:
      monitoring:
        aliases:
          - scraper
```

to:

```yaml
    networks:
      - monitoring
```

- [ ] **Step 2: Remove the Alloy service**

Delete this entire service block from `docker-compose.deploy.yml`:

```yaml
  alloy:
    container_name: vagas-alloy
    image: grafana/alloy:latest
    restart: unless-stopped
    mem_limit: 128m
    cpus: 0.25
    pids_limit: 64
    env_file:
      - .env
    command:
      - run
      - --server.http.listen-addr=0.0.0.0:12345
      - --storage.path=/var/lib/alloy/data
      - /etc/alloy/config.alloy
    configs:
      - source: alloy_config
        target: /etc/alloy/config.alloy
    volumes:
      - alloy_data:/var/lib/alloy/data
      - /var/run/docker.sock:/var/run/docker.sock:ro
    networks:
      - monitoring
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
```

- [ ] **Step 3: Remove the inline Alloy config**

Delete this entire top-level `configs` block:

```yaml
configs:
  alloy_config:
    content: |
      discovery.docker "containers" {
        host = "unix:///var/run/docker.sock"
      }

      discovery.relabel "containers" {
        targets = discovery.docker.containers.targets

        rule {
          source_labels = ["__meta_docker_container_name"]
          regex         = "/(.*)"
          target_label  = "container"
        }

        rule {
          source_labels = ["__meta_docker_container_log_stream"]
          target_label  = "stream"
        }
      }

      loki.source.docker "containers" {
        host       = "unix:///var/run/docker.sock"
        targets    = discovery.relabel.containers.output
        forward_to = [loki.write.grafana_cloud.receiver]
      }

      loki.write "grafana_cloud" {
        endpoint {
          url = sys.env("GRAFANA_LOKI_URL")

          basic_auth {
            username = sys.env("GRAFANA_LOKI_USER")
            password = sys.env("GRAFANA_LOKI_TOKEN")
          }
        }
      }
```

- [ ] **Step 4: Remove the Alloy volume**

Change the `volumes` block from:

```yaml
volumes:
  postgres_data:
  alloy_data:
```

to:

```yaml
volumes:
  postgres_data:
```

- [ ] **Step 5: Validate compose syntax**

Run:

```bash
docker compose -f docker-compose.deploy.yml config
```

Expected: command exits with status 0 and the rendered config contains `api` and `postgres`, with no `alloy`, no `alloy_config`, and no `alloy_data`.

### Task 2: Remove Grafana Loki Environment Variables

**Files:**
- Modify: `.env:27-29`
- Modify: `.env.example:27-29`

- [ ] **Step 1: Remove production Grafana Loki variables**

Delete these lines from `.env`:

```dotenv
GRAFANA_LOKI_URL=https://logs-prod-024.grafana.net/loki/api/v1/push
GRAFANA_LOKI_USER=1691772
GRAFANA_LOKI_TOKEN=<existing-token-value>
```

- [ ] **Step 2: Remove documented Grafana Loki placeholders**

Delete these lines from `.env.example`:

```dotenv
GRAFANA_LOKI_URL=
GRAFANA_LOKI_USER=
GRAFANA_LOKI_TOKEN=
```

- [ ] **Step 3: Validate compose syntax again**

Run:

```bash
docker compose -f docker-compose.deploy.yml config
```

Expected: command exits with status 0 and the rendered `api.environment` contains no `GRAFANA_LOKI_URL`, `GRAFANA_LOKI_USER`, or `GRAFANA_LOKI_TOKEN`.

## Self-Review

- Spec coverage: Task 1 removes production Alloy, inline config, Docker socket mount, and persistent Alloy volume. Task 2 removes unused Grafana Loki environment variables while preserving local observability and app metrics.
- Placeholder scan: no placeholders remain.
- Type consistency: not applicable; this plan only changes Docker Compose YAML.
