# Lightweight Oracle Deploy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep the production deployment practical for an Oracle free tier VPS while preserving Grafana Alloy log shipping.

**Architecture:** The application remains a three-container deployment: API, Postgres, and Grafana Alloy. Resource controls and Docker log rotation are applied in Compose, the API runtime image is kept production-only, and GitHub Actions avoids redundant build work before building the Docker image.

**Tech Stack:** Docker, Docker Compose, Node.js 22 Alpine, pnpm, PostgreSQL 17 Alpine, Grafana Alloy, GitHub Actions.

---

### Task 1: Optimize API Runtime Image

**Files:**
- Modify: `Dockerfile`

- [ ] **Step 1: Keep the multi-stage build but reduce runtime install weight**

Change the runtime dependency install to avoid lifecycle scripts and keep the production install deterministic:

```dockerfile
RUN pnpm install --frozen-lockfile --prod --ignore-scripts
```

- [ ] **Step 2: Verify Dockerfile syntax manually**

Run: `docker build --target runtime -t vagas-api:local .`
Expected: Docker builds the runtime image successfully.

### Task 2: Add VPS-Safe Compose Limits And Log Rotation

**Files:**
- Modify: `docker-compose.deploy.yml`

- [ ] **Step 1: Add limits and log rotation to `api`**

Add conservative resource limits and JSON log rotation:

```yaml
    mem_limit: 256m
    cpus: 0.50
    pids_limit: 128
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
```

- [ ] **Step 2: Add limits and log rotation to `postgres`**

Use slightly higher memory for Postgres and keep logs bounded:

```yaml
    mem_limit: 384m
    cpus: 0.75
    pids_limit: 128
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
```

- [ ] **Step 3: Add limits and log rotation to `alloy`**

Keep Alloy small while preserving Docker log collection:

```yaml
    mem_limit: 128m
    cpus: 0.25
    pids_limit: 64
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
```

- [ ] **Step 4: Validate Compose syntax**

Run: `docker compose -f docker-compose.deploy.yml config`
Expected: Docker Compose renders the final configuration without errors.

### Task 3: Simplify GitHub Actions Deploy

**Files:**
- Modify: `.github/workflows/deploy.yml`

- [ ] **Step 1: Remove Node setup and duplicate TypeScript build**

Delete these workflow steps because the Dockerfile already installs dependencies and runs `pnpm build` inside the image build:

```yaml
      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Install dependencies
        run: |
          corepack enable
          pnpm install --frozen-lockfile

      - name: Build TypeScript
        run: pnpm build
```

- [ ] **Step 2: Make remote image cleanup less aggressive**

Replace:

```bash
docker image prune -af
```

with:

```bash
docker image prune -af --filter "until=24h"
```

- [ ] **Step 3: Validate workflow YAML by inspection**

Read `.github/workflows/deploy.yml` and ensure indentation remains valid and deploy still pulls `api alloy` before `up -d`.

---

## Self-Review

- Spec coverage: Covers keeping Alloy, adding limits, adding log rotation, reducing CI duplication, and avoiding overly aggressive image prune.
- Placeholder scan: No TBD/TODO placeholders remain.
- Type consistency: File paths and commands match the repository files read before planning.
