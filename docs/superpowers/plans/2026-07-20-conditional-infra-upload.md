# Conditional Infra Upload Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Copy deploy infrastructure files to the VPS only when they changed in the current push.

**Architecture:** Configure checkout to fetch full history so the previous push SHA is available, then add one GitHub Actions shell step that computes whether infrastructure paths changed between `github.event.before` and `github.sha`. Gate only the existing `Upload deploy files` step with that output, leaving the application deploy flow unchanged.

**Tech Stack:** GitHub Actions YAML, shell, `git diff`, `appleboy/scp-action`.

---

### Task 1: Gate Infra Upload

**Files:**
- Modify: `.github/workflows/deploy.yml:17-70`

- [ ] **Step 1: Fetch enough history during checkout**

Update the existing checkout step to include full history:

```yaml
      - name: Checkout
        uses: actions/checkout@v4
        with:
          fetch-depth: 0
```

- [ ] **Step 2: Add an infra-change detection step after checkout**

Add this step immediately after the existing `Checkout` step:

```yaml
      - name: Check infra changes
        id: infra_changes
        run: |
          set -e

          BEFORE="${{ github.event.before }}"
          AFTER="${{ github.sha }}"

          if [ -z "$BEFORE" ] || [ "$BEFORE" = "0000000000000000000000000000000000000000" ] || ! git cat-file -e "$BEFORE^{commit}"; then
            echo "infra_changed=true" >> "$GITHUB_OUTPUT"
            exit 0
          fi

          if git diff --name-only "$BEFORE" "$AFTER" | grep -Eq '^(docker-compose\.deploy\.yml|\.env\.example|prometheus\.yml|loki-config\.yml|promtail-config\.yml|grafana/provisioning/)'; then
            echo "infra_changed=true" >> "$GITHUB_OUTPUT"
          else
            echo "infra_changed=false" >> "$GITHUB_OUTPUT"
          fi
```

- [ ] **Step 3: Gate the existing upload step**

Add this condition to the existing `Upload deploy files` step:

```yaml
        if: steps.infra_changes.outputs.infra_changed == 'true'
```

- [ ] **Step 4: Verify the workflow content**

Run: `git diff -- .github/workflows/deploy.yml`

Expected: Diff shows checkout `fetch-depth: 0`, one new `Check infra changes` step, and one new `if:` on `Upload deploy files`. No other deploy steps are gated.

- [ ] **Step 5: Verify YAML parses**

Run: `ruby -e 'require "yaml"; YAML.load_file(".github/workflows/deploy.yml"); puts "ok"'`

Expected: `ok`
