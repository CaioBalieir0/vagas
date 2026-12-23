# Reorganização da aplicação e dos coletores

## Objetivo

Facilitar a inclusão e manutenção de fontes de vagas. Ao adicionar uma empresa a uma plataforma já integrada, a mudança deve caber na definição da fonte e no registro de coletores. Organizar a aplicação por responsabilidade e usar classes para os componentes, conforme solicitado.

## Abordagens consideradas

- **Só padronizar a interface.** Simplificaria o `runner`, mas deixaria duplicadas a consulta ao Workday e a extração de dados do HTML.
- **Compartilhar as estratégias por plataforma e manter as regras por fonte (aprovada).** Reduz as duplicações existentes sem forçar todas as fontes a usar a mesma paginação, filtragem ou forma de enriquecer vagas.

## Estrutura e padrões

- `src/index.ts` conecta os componentes; `src/config.ts` carrega as configurações; `src/api/` contém a API Hono; `src/jobs/` tem o modelo, o runner e o agendamento; `src/infrastructure/` tem o banco, o e-mail, os logs e as métricas.
- `src/collectors/` contém o contrato, a classe base, o cliente HTTP e o registro; `src/collectors/platforms/` tem o coletor Workday e a extração de JSON embutido; `src/collectors/sources/` contém os dez coletores concretos.
- **Strategy:** `ScrapeRunner` usa o mesmo contrato para qualquer fonte. O registro contém instâncias na ordem atual de execução.
- **Template Method:** `BaseJobCollector` implementa a sequência de buscar, filtrar e normalizar. Coletores concretos fornecem os dados e as regras da fonte. Filtros ficam próximos de suas fontes; só as operações comuns de texto são compartilhadas.
- **Adapter:** `WorkdayCollector` adapta a plataforma para Santander e J&J, com as opções de cada empresa, inclusive localização e política de repetição. Um leitor de `__NEXT_DATA__` atende Gupy e Tekno. As demais fontes continuam com suas próprias consultas.
- Classes representam os componentes da aplicação e os coletores, com dependências recebidas nos construtores. Tipos de dados, constantes e funções puras, como `buildJobId`, não precisam de classes.

## Compatibilidade e limites

- Manter Node.js, TypeScript, bibliotecas, dependências, configuração de ambiente e comandos atuais, inclusive o caminho `dist/src/index.js`.
- Preservar os dez coletores, sua ordem, os filtros existentes, a formatação dos dados e os identificadores persistidos (`source`, `company` e `externalId`). As duas empresas da Gupy continuam sendo sincronizadas juntas como `gupy`.
- Preservar rotas, respostas, horários de execução, métricas, e-mails e tratamento de falhas. O runner só informa ao banco as fontes cuja coleta finalizou sem erro; uma fonte que falhou mantém suas vagas já gravadas.
- Não adicionar ou executar testes automatizados nem criar worktrees, conforme `AGENTS.md`. A verificação usa compilação e revisão das regras migradas.
