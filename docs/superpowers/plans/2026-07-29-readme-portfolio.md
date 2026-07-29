# README Portfolio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create a Portuguese portfolio-oriented `README.md` that accurately presents the project and gives minimal setup guidance.

**Architecture:** This is a documentation-only change. The README will summarize the existing TypeScript/Hono application, PostgreSQL persistence, scheduled scraping, email notifications, Docker deployment, and observability stack without changing runtime code.

**Tech Stack:** Markdown, Node.js, TypeScript, Hono, PostgreSQL, Docker, Prometheus, Grafana, Loki, Resend, pnpm.

---

## File Structure

- Create or modify: `README.md` - main project documentation for portfolio readers and developers.
- Reference only: `package.json`, `.env.example`, `src/index.ts`, `src/app.ts`, `src/runner.ts`, `src/scheduler.ts`, `src/database.ts`, `src/metrics.ts`, `Dockerfile`, `docker-compose.yml`, `docker-compose.deploy.yml`.

### Task 1: Write Portfolio README

**Files:**
- Create or modify: `README.md`

- [ ] **Step 1: Add the README content**

Write `README.md` with these sections:

```markdown
# Vagas

Sistema em Node.js e TypeScript para monitorar vagas de emprego em múltiplas plataformas, consolidar os resultados em PostgreSQL e notificar novas oportunidades por e-mail.

## Visão Geral

Este projeto automatiza a busca por vagas em diferentes fontes, normaliza os dados em um modelo único e expõe uma pequena API HTTP para consultar o estado da aplicação, listar vagas salvas e disparar uma execução manual.

A proposta é demonstrar uma aplicação backend prática, com integração externa, persistência, agendamento, observabilidade e deploy via Docker.

## Principais Recursos

- Coleta de vagas em múltiplas fontes.
- Normalização dos dados em um formato comum.
- Persistência em PostgreSQL com sincronização por fonte.
- Remoção de vagas que não aparecem mais nas fontes sincronizadas.
- Agendamento automático em horários definidos.
- Execução manual por endpoint HTTP.
- Notificação por e-mail quando novas vagas são encontradas.
- Métricas Prometheus e dashboards Grafana para acompanhamento.
- Deploy containerizado com Docker.

## Arquitetura

O serviço principal inicializa a configuração, conecta ao PostgreSQL, garante o schema da tabela `jobs`, cria o runner de scraping, sobe a API Hono e inicia o servidor de métricas.

O runner consulta cada fonte integrada, transforma os resultados para o tipo `NormalizedJob`, sincroniza o banco e envia e-mail quando existem vagas novas. Um scheduler executa o processo automaticamente às 09h, 14h e 19h no timezone configurado.

## Tecnologias

- Node.js 22
- TypeScript
- Hono
- PostgreSQL
- node-cron
- Resend
- Pino
- Prometheus
- Grafana
- Loki e Promtail
- Docker e Docker Compose
- pnpm

## Fontes de Vagas

O projeto possui integrações para fontes baseadas em Oracle, Gupy, Embraer, Tekno/Mindsight, Liebherr, Ashby e Workday. Cada integração é responsável por buscar os dados brutos e convertê-los para o modelo comum usado pela aplicação.

## Executando Localmente

Crie um arquivo `.env` a partir do exemplo:

```bash
cp .env.example .env
```

Instale as dependências:

```bash
pnpm install
```

Execute em modo desenvolvimento:

```bash
pnpm dev
```

Também é possível subir a aplicação e os serviços auxiliares com Docker Compose:

```bash
docker compose up --build
```

## Variáveis de Ambiente

As principais variáveis estão documentadas em `.env.example`. A aplicação exige `DATABASE_URL` e usa valores padrão para portas, timezone e parâmetros das fontes quando possível.

Para envio de e-mails, configure:

- `RESEND_API_KEY`
- `EMAIL_FROM`
- `EMAIL_TO`

## API

- `GET /health`: retorna o estado da aplicação, banco de dados e última execução.
- `GET /jobs`: lista as vagas salvas no PostgreSQL.
- `POST /run`: dispara uma execução manual do scraper.

## Observabilidade

A aplicação expõe métricas Prometheus em `/metrics` no servidor de métricas configurado por `METRICS_PORT`. O ambiente Docker inclui Prometheus, Grafana, Loki, Promtail e cAdvisor para acompanhar execução, logs e métricas de containers.

## Deploy

O projeto inclui um `Dockerfile` multi-stage e arquivos Compose para execução local e deploy. A imagem de produção executa o código compilado em `dist/src/index.js` com dependências de produção.

## Próximos Passos

- Adicionar autenticação para endpoints administrativos.
- Criar filtros de consulta para `/jobs`.
- Expandir métricas por fonte de vagas.
- Melhorar a documentação dos critérios de filtro de cada integração.
```

- [ ] **Step 2: Review for accuracy**

Compare the README against the referenced files and confirm it does not claim missing behavior. Do not run automated tests for this documentation-only change unless explicitly requested.

## Self-Review

- Spec coverage: The plan creates the requested portfolio-oriented README with minimal setup and sections from the approved design.
- Placeholder scan: No placeholders remain.
- Type consistency: Runtime code is not changed.
