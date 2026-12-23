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

O `ScrapeRunner`, em `src/jobs/`, recebe os coletores registrados em `src/collectors/registry.ts`, executa cada fonte em sequência, sincroniza as fontes bem-sucedidas com o banco e envia e-mail quando há vagas novas ou falhas de coleta. O `JobScheduler` executa o processo às 09h, 14h e 19h no fuso configurado. A API fica em `src/api/`, e PostgreSQL, e-mail, logs e métricas ficam em `src/infrastructure/`.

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

Os coletores concretos em `src/collectors/sources/` seguem a mesma sequência: buscar, filtrar e normalizar para `NormalizedJob`. Os filtros e mapeamentos ficam junto à fonte. Santander e Johnson & Johnson compartilham o adaptador Workday; Gupy e Tekno compartilham o leitor de JSON embutido no HTML. Para incluir uma fonte, defina seu coletor e registre sua instância em `src/collectors/registry.ts`.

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

- `GET /health`: retorna o estado da aplicação, do banco e da última execução. `lastRun.sources` informa o estado de cada fonte e `lastSuccessAt`, a data da última coleta completa.
- `GET /jobs`: lista as vagas salvas no PostgreSQL.
- `POST /run`: dispara uma execução manual. Retorna `partial` quando há problemas em uma ou mais fontes, mesmo que outras vagas tenham sido salvas.

## Observabilidade

A aplicação expõe métricas Prometheus em `/metrics` no servidor de métricas configurado por `METRICS_PORT`. O ambiente Docker inclui Prometheus, Grafana, Loki, Promtail e cAdvisor para acompanhar execução, logs e métricas de containers.

## Deploy

O projeto inclui um `Dockerfile` multi-stage e arquivos Compose para execução local e deploy. A imagem de produção executa o código compilado em `dist/src/index.js` com dependências de produção.

## Próximos Passos

- Adicionar autenticação para endpoints administrativos.
- Criar filtros de consulta para `/jobs`.
- Expandir métricas por fonte de vagas.
- Melhorar a documentação dos critérios de filtro de cada integração.
