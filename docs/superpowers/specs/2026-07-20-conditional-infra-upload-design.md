# Conditional Infra Upload Design

## Goal

Avoid copying deploy infrastructure files to the VPS on every push. Copy them only when the current push changed one of the infrastructure files already listed in the deploy upload step.

## Scope

Infrastructure changes are changes to any of these paths:

- `docker-compose.deploy.yml`
- `.env.example`
- `prometheus.yml`
- `loki-config.yml`
- `promtail-config.yml`
- `grafana/provisioning/**`

The application image build, Docker Hub push, deploy directory preparation, image pull, image prune, and `docker compose up -d` continue to run on every push to `main`.

## Design

The workflow checks out full git history with `fetch-depth: 0`, then adds a shell step after checkout that compares `${{ github.event.before }}` with `${{ github.sha }}` using `git diff --name-only`. The step writes `infra_changed=true` to `$GITHUB_OUTPUT` when at least one changed file matches the infrastructure path list. Otherwise it writes `infra_changed=false`.

The existing `Upload deploy files` step receives an `if:` condition tied to that output, so it runs only when infrastructure changed.

## Edge Cases

If `${{ github.event.before }}` is missing, all zeroes, or cannot be resolved locally, the workflow treats infrastructure as changed. This fail-open behavior avoids breaking first deploys or unusual GitHub push events.

## Verification

Verification should cover:

- The workflow YAML remains valid.
- Checkout fetches enough history for `github.event.before` to resolve during normal pushes.
- The upload step is the only step gated by the infrastructure-change output.
- The path matching includes all currently uploaded infrastructure files.
