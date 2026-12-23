# Reorganização da aplicação e dos coletores — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Organizar `src/` e usar classes para que novas fontes possam reutilizar estratégias de coleta e declarar suas próprias regras.

**Architecture:** O runner recebe um registro de coletores com contrato único. Uma classe base coordena busca, filtragem e normalização; classes concretas adaptam as plataformas e definem as regras das fontes. A composição da API, do agendamento e da infraestrutura fica no ponto de entrada atual.

**Tech Stack:** Node.js 22, TypeScript, Hono, PostgreSQL, Pino, Prometheus, Resend e node-cron.

**Spec:** [`docs/superpowers/specs/2026-12-20-collector-architecture-design.md`](../specs/2026-12-20-collector-architecture-design.md).

## Restrições globais

- Manter Node.js, TypeScript, bibliotecas, dependências, configuração de ambiente e comandos atuais, inclusive o caminho `dist/src/index.js`.
- Preservar a ordem dos dez coletores, filtros, formatação, IDs persistidos, rotas, respostas, horários, métricas, e-mails e tratamento de falhas.
- Não adicionar ou executar testes automatizados nem criar worktrees. Não incluir os documentos de planejamento em commits.

## Pontos de revisão

- **Identidade de persistência:** verificar `source`, `company` e `externalId` de cada fonte, inclusive Embraer/Izi RH, Tekno/Mindsight e o uso de `idAzure` na Prezensa.
- **Limite de sincronização:** comparar rotas de sucesso e falha. Uma falha em uma das empresas da Gupy não pode disparar sincronização parcial de `gupy`; uma fonte vazia que finalizou sem erro continua tendo o mesmo tratamento de antes.
- **Paginação e detalhes:** comparar condição de parada, incremento de página, atraso, repetição e estratégia de detalhes para Oracle, Embraer, Liebherr, Santander, J&J, Danfoss e Prezensa.
- **Filtros:** conferir campo, antes/depois da normalização, sensibilidade a acentos e correspondência literal ou parcial contra o código anterior.
- **Entradas e observabilidade:** conferir as rotas e os códigos HTTP, a origem da execução, os horários, a configuração e o significado das métricas e e-mails.

---

### Tarefa 1: Separar modelo e infraestrutura

**Arquivos:** mover `src/jobs.ts` para `src/jobs/job.ts`; mover `src/database.ts`, `src/email.ts`, `src/logger.ts` e `src/metrics.ts` para `src/infrastructure/`. Atualizar `src/config.ts` e os chamadores provisórios.

**Interfaces:** `ConfigLoader.load(): AppConfig`; `JobRepository.ensureSchema()`, `.checkDatabase()`, `.listJobs()` e `.syncJobs(jobs, syncedSources)`; `JobEmailNotifier.sendNewJobsEmail(jobs, failedSources)`; `Logger.log(level, event, message, data?)`; `Metrics.startServer(port)`, contadores e medidores mantidos na instância. Preservar `NormalizedJob`, `JobSource` e `buildJobId`.

- [ ] Converter os módulos em classes e passar pool, configuração, logger ou métricas no construtor quando forem dependências do componente. Manter as queries, o formato de e-mail e os nomes, labels e pontos de atualização de métricas. Usar o mesmo cliente do pool do início ao fim de cada transação de sincronização, liberando-o ao final.
- [ ] Atualizar os chamadores para consumir as instâncias, sem mudar a ordem de inicialização. Rodar `pnpm build` e confirmar que `dist/src/index.js` é gerado.

### Tarefa 2: Criar o contrato e migrar as dez fontes

**Arquivos:** criar `src/collectors/{collector,http-client,filters,registry}.ts`, `src/collectors/platforms/{workday,next-data}.ts` e `src/collectors/sources/{oracle,gupy,embraer,tekno,liebherr,ashby,santander,jnj,danfoss,prezensa}.ts`. Mover a lógica dos dez módulos anteriores para essas classes, mantendo os chamadores compiláveis até substituir o registro do runner.

**Interfaces:**

```ts
interface JobCollector {
  readonly name: string;
  readonly source: JobSource;
  collect(): Promise<NormalizedJob[]>;
}
```

`BaseJobCollector<RawJob>` fornece `collect()` com os pontos de extensão `fetchJobs(): Promise<RawJob[]>`, `shouldInclude(job: RawJob): boolean` e `normalizeJob(job: RawJob): NormalizedJob`. `HttpClient.request(url: string, init?: RequestInit): Promise<Response>` verifica o status HTTP e disponibiliza o código para quem registra falhas. `NextDataReader.read<T>(html: string): T` extrai o conteúdo de `__NEXT_DATA__`.

- [ ] Implementar o contrato, a classe base e o cliente HTTP usando `fetch`. Preservar a distinção da Oracle entre falha de rede e resposta HTTP e o tempo medido por página. Compartilhar operações de texto somente onde o comportamento é o mesmo.
- [ ] Migrar Gupy e Tekno para usar `NextDataReader`, preservando `jobs` e `publicJobPostings`, respectivamente. Na Gupy, consultar Stefanini e Topaz em sequência e aplicar o filtro de remoto ou São Paulo só a Topaz, dentro de uma única coleta.
- [ ] Implementar `WorkdayCollector` com paginação e detalhes por vaga em comum. Migrar Santander com busca `technology` e faceta Brasil; J&J com as duas facetas existentes, sem palavra de busca, pausa de 2 segundos e repetição de páginas vazias conforme o código atual. Preservar as alternativas para obter o ID e construir a URL pública de cada empresa.
- [ ] Migrar as seis fontes restantes, preservando os campos usados na normalização: Oracle com localização/palavra-chave configuráveis; Embraer com São José dos Campos e exclusão de vagas afirmativas para PcD; Liebherr e Danfoss com Guaratinguetá; Ashby/Nubank com São Paulo e Belo Horizonte em localizações principais ou secundárias; Prezensa com exclusão de `senior`, `lead` e `lider` em nível e título.
- [ ] Montar o registro na ordem Oracle, Gupy, Embraer, Tekno, Liebherr, Ashby, Santander, J&J, Danfoss e Prezensa. Distinguir a chave de persistência do nome de execução: Santander mantém `workday`, Embraer mantém `izirh` e Tekno mantém `mindsight`.

### Tarefa 3: Integrar runner, API e agendador

**Arquivos:** mover `src/runner.ts` e `src/scheduler.ts` para `src/jobs/`, mover `src/app.ts` para `src/api/app.ts` e atualizar `src/index.ts`. Remover os módulos antigos quando não houver chamadores. Atualizar os parágrafos de arquitetura e fontes do `README.md` para refletir os caminhos novos.

**Interfaces:** `ScrapeRunner.run(source: RunSource): Promise<RunResult>`, `ScrapeRunner.getState(): LastRunState`, `JobsApi.app: Hono`; `JobScheduler.start()` e `.stop()`. API e agendador usam a mesma instância de `ScrapeRunner`. `Application` em `src/index.ts` compõe e encerra os componentes.

- [ ] Substituir a lista de funções nomeadas no runner por `readonly JobCollector[]`. Manter a execução sequencial, o bloqueio de concorrência no processo, a falha isolada por coletor, a passagem das fontes bem-sucedidas ao banco e a notificação única. Preservar os status `idle`, `running`, `success` e `error` e os totais de coleta.
- [ ] Instanciar e conectar os componentes no ponto de entrada. Preservar `GET /health`, `GET /jobs`, `POST /run`, o endpoint separado `/metrics`, os códigos HTTP de cada resultado, os horários 9h/14h/19h, o fuso configurável e o encerramento por `SIGINT`/`SIGTERM`.
- [ ] Rodar `pnpm build` e `git diff --check`. Conferir todos os pontos de revisão contra os módulos anteriores, verificar os imports do código movido e confirmar que a lista de arquivos contém os dez coletores esperados.
