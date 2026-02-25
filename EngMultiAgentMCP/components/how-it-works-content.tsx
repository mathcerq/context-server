'use client';

import { HowItWorksButton, Section, Diagram, Concept, IntegrationNote } from './how-it-works';

/* ═══════════════════════════════════════════════════════════════════════════
   How it Works content for every page in the platform.
   Each export is a ready-to-use <HowItWorksButton> with full content.
   ═══════════════════════════════════════════════════════════════════════════ */

/* ─── /dashboard ──────────────────────────────────────────────────────────── */

export function HowItWorksDashboard() {
  return (
    <HowItWorksButton title="Como Funciona: Dashboard">
      <Section title="O que e o Dashboard?">
        <p>O Dashboard e a visao central da plataforma Buddy. Ele consolida metricas de todos os componentes do ecossistema em KPIs visuais, permitindo acompanhar a saude e evolucao da plataforma em tempo real.</p>
      </Section>

      <Section title="Arquitetura Interna do Context-Server">
        <Diagram>{`
                    CONTEXT-SERVER  (Node.js / NestJS)
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│  ┌──────────────┐  ┌──────────────────────────┐  ┌───────────┐ │
│  │ Auth Module  │  │  MCP Runtime Orchestrator │  │UI Resolver│ │
│  │              │  │                           │  │           │ │
│  │ JWT Valid.   │  │  1. Load Memory Context   │  │ Registry  │ │
│  │ Role Enforc. │  │  2. Detect Intent (LLM)   │  │ Lookup    │ │
│  │              │  │  3. Call Journey Engine    │  │ Schema    │ │
│  └──────────────┘  │  4. Run Capability        │  │ Valid.    │ │
│                     │  5. Resolve UI Component  │  └───────────┘ │
│  ┌──────────────┐  │  6. Persist Memory        │                 │
│  │Session Serv. │  └──────────────────────────┘  ┌───────────┐ │
│  │              │                                 │Audit &    │ │
│  │ Sessions     │                                 │Telemetry  │ │
│  │ Track SLA    │                                 │Logs+Metrics│ │
│  └──────────────┘                                 └───────────┘ │
│                                                                 │
│  ┌──────────────┐    Fetch & Store    ┌───────────────────────┐ │
│  │Memory Service│ ←────────────────→  │  UI Component         │ │
│  │              │  UI Comp. Request   │  Registry             │ │
│  │ Events       │                     │  Components + Version │ │
│  │ Summary      │                     └───────────────────────┘ │
│  │ Retention    │                                               │
│  └──────────────┘                                               │
└─────────────────────────────────────────────────────────────────┘
        │                     │                       │
        ▼                     ▼                       ▼
┌──────────────┐  ┌───────────────────┐  ┌───────────────────────┐
│  MEMORY DB   │  │      TOOLS        │  │  CAPABILITY ENGINE    │
│              │  │                   │  │                       │
│ Session Data │  │ CRM API           │  │ Execute Tools         │
│ Event Logs   │  │ Billing API       │  │ Business Logic        │
│ Persistent   │  │ Network API       │  │                       │
│ Memory       │  │ External Systems  │  │                       │
└──────────────┘  └───────────────────┘  └───────────────────────┘
        `}</Diagram>
        <div className="flex items-center gap-2 mt-2 text-[10px] text-muted">
          <span className="px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300">EOIW Frontend</span>
          <span>→ API Calls →</span>
          <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-300">Context-Server</span>
          <span>→</span>
          <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300">External Services</span>
        </div>
      </Section>

      <Section title="Componentes Internos">
        <Concept label="Auth Module" description="Valida JWT tokens e aplica controle de acesso por role (admin, tech_lead, agent)." />
        <Concept label="MCP Runtime Orchestrator" description="Coracao do sistema. Executa o pipeline completo: memoria → intent → journey → capability → UI → persistencia." />
        <Concept label="Session Service" description="Gerencia sessoes de atendimento, vinculando cliente + atendente + canal. Rastreia SLA." />
        <Concept label="UI Resolver" description="Consulta o UI Component Registry para encontrar o componente correto para renderizar o resultado." />
        <Concept label="Audit & Telemetry" description="Registra logs de execucao, metricas de performance e eventos para observabilidade." />
        <Concept label="Memory Service" description="Persiste eventos de sessao, gera sumarios com LLM e aplica politicas de retencao." />
      </Section>

      <Section title="Servicos Externos">
        <Concept label="Memory DB" description="Banco de dados para sessoes, event logs e memoria persistente entre atendimentos." />
        <Concept label="UI Component Registry" description="Catalogo de componentes de interface versionados para renderizar dados na tela." />
        <Concept label="Capability Engine" description="Motor que executa Tools (APIs) encapsuladas em logica de negocio." />
        <Concept label="Tools" description="APIs externas consumidas: CRM, Billing, Network, e outros sistemas legados." />
      </Section>

      <Section title="Pipeline de Execucao">
        <Diagram>{`
EOIW (Atendente envia mensagem)
  │
  ▼
Auth Module ──→ Valida JWT + role
  │
  ▼
Session Service ──→ Carrega sessao ativa (cliente, canal, contexto)
  │
  ▼
MCP Runtime Orchestrator
  │
  ├─ 1. Memory Service   → Carrega historico e sumario da sessao
  ├─ 2. LLM              → Detecta intent da mensagem
  ├─ 3. Journey Engine    → Resolve stage atual + transicoes
  ├─ 4. Capability Engine → Executa tools via APIs externas
  ├─ 5. UI Resolver       → Seleciona componente de interface
  └─ 6. Memory Service    → Persiste evento e atualiza sumario
        │
        ▼
  Resposta → UI Component → Tela do Atendente
        `}</Diagram>
      </Section>

      <IntegrationNote>
        <p><strong>Na aplicacao do Atendente (EOIW):</strong> O atendente humano interage com MCP Apps que, por tras, executam Journeys compostas de Capabilities. Cada Capability retorna dados que sao renderizados por UI Components na tela do atendente. O Dashboard permite ao time tecnico monitorar quantos desses componentes estao ativos e funcionando.</p>
      </IntegrationNote>
    </HowItWorksButton>
  );
}

/* ─── /tech/assistants ────────────────────────────────────────────────────── */

export function HowItWorksAssistants() {
  return (
    <HowItWorksButton title="Como Funciona: Assistants">
      <Section title="O que e um Assistant?">
        <p>Um Assistant define a <strong>persona e comportamento</strong> de um agente de IA. Ele configura como o agente fala, pensa e age durante uma sessao de atendimento.</p>
      </Section>

      <Section title="Configuracoes do Assistant">
        <Concept label="Persona" description="A identidade do agente (ex: 'Voce e um especialista em cobranca empatetico e resolutivo')." />
        <Concept label="Tom (Tone)" description="Formal, informal, tecnico, amigavel — define o estilo de comunicacao." />
        <Concept label="Temperature" description="Controla a criatividade das respostas (0 = deterministico, 1 = criativo)." />
        <Concept label="Guardrails" description="Regras de seguranca que o agente NUNCA deve violar (ex: nao prometer descontos, nao compartilhar dados sigilosos)." />
        <Concept label="Max Tokens" description="Limite de tokens por resposta para controlar custos." />
      </Section>

      <Section title="Onde o Assistant se Encaixa">
        <Diagram>{`
┌──────────────┐     ┌──────────┐     ┌──────────────┐
│   MCP App    │────→│ Assistant │────→│  LLM (GPT/   │
│  (sessao)    │     │ (persona) │     │  Claude)     │
└──────┬───────┘     └──────────┘     └──────────────┘
       │
       ├── Journey (fluxo de atendimento)
       ├── Capabilities (acoes disponiveis)
       └── Memoria (contexto do cliente)
        `}</Diagram>
        <p>O MCP App usa o Assistant para configurar o modelo de IA antes de cada interacao. A persona e guardrails sao injetados como system prompt.</p>
      </Section>

      <IntegrationNote>
        <p><strong>Na aplicacao do Atendente (EOIW):</strong> Quando o atendente abre uma sessao de atendimento, o MCP App carrega o Assistant configurado. O tom do agente, suas restricoes e persona determinam como ele responde ao atendente e sugere acoes. Assistants com guardrails bem definidos evitam que o agente faca promessas indevidas.</p>
      </IntegrationNote>
    </HowItWorksButton>
  );
}

/* ─── /studio/journeys ────────────────────────────────────────────────────── */

export function HowItWorksJourneys() {
  return (
    <HowItWorksButton title="Como Funciona: Journeys">
      <Section title="O que e uma Journey?">
        <p>Uma Journey define um <strong>fluxo de atendimento passo-a-passo</strong>. E um grafo dirigido onde cada no (stage) executa uma Capability e decide para qual proximo no ir.</p>
      </Section>

      <Section title="Estrutura de uma Journey">
        <Diagram>{`
     ┌─────────────────┐
     │   ENTRY POINT   │
     │  (Identificar    │
     │   Cliente)       │
     └────────┬────────┘
              │
     ┌────────▼────────┐
     │  STAGE 1        │──── Capability: GetCustomerContext
     │  Analisar       │
     │  Contexto       │
     └────────┬────────┘
              │
      ┌───────┴───────┐
      │               │
┌─────▼─────┐  ┌─────▼─────┐
│ STAGE 2a  │  │ STAGE 2b  │
│ Cobranca  │  │ Retencao  │
│           │  │           │
└─────┬─────┘  └─────┬─────┘
      │               │
      └───────┬───────┘
     ┌────────▼────────┐
     │   END POINT     │
     │  (Registrar     │
     │   Resultado)    │
     └─────────────────┘
        `}</Diagram>
      </Section>

      <Section title="Conceitos-Chave">
        <Concept label="Stage" description="Cada no do grafo — executa uma Capability e tem condicoes de transicao." />
        <Concept label="Decision" description="No condicional que avalia dados do contexto e direciona o fluxo (if/else). Sem capabilities — puro roteamento." />
        <Concept label="Transicao" description="Regra que decide o proximo Stage (ex: se score_risco > 80, ir para Retencao). Suporta AND/OR compostos." />
        <Concept label="Versao" description="Journeys sao versionadas. Versoes DRAFT podem ser editadas; ACTIVE sao executadas em producao." />
        <Concept label="Simulacao" description="Permite testar o fluxo com dados mockados antes de publicar." />
      </Section>

      <Section title="Integracao com o MCP">
        <p>Quando o atendente envia uma mensagem, a Journey orquestra todo o fluxo de dados entre os microsservicos da plataforma:</p>
        <Diagram>{`
  ┌──────────────────────────────────────────────────────────────┐
  │                    EOIW (Tela do Atendente)                  │
  │  Operador envia mensagem ──────────────────────────────────► │
  └──────────────────────────┬───────────────────────────────────┘
                             │  POST /v2/message
                             ▼
  ┌──────────────────────────────────────────────────────────────┐
  │                   MCP App (Backend)                           │
  │                                                              │
  │  1. Identifica sessao, produto e intent                      │
  │  2. Chama Journey Designer para resolver o stage atual       │
  │  3. Auto-avanca por START e DECISION nodes                   │
  └──────────────────────────┬───────────────────────────────────┘
                             │  POST /api/journey/resolve
                             ▼
  ┌──────────────────────────────────────────────────────────────┐
  │                  Journey Designer                            │
  │                                                              │
  │  1. Encontra versao ACTIVE da journey                        │
  │  2. Localiza stage atual (via stageHint)                     │
  │  3. Avalia gates de cada Capability                          │
  │  4. Avalia conditions das transitions de saida               │
  │  5. Retorna: executionBlueprint { steps, transitions }       │
  └────────┬───────────────────────────────────┬─────────────────┘
           │                                   │
           ▼                                   ▼
  ┌─────────────────┐              ┌─────────────────────┐
  │  Capability     │              │  Context Server     │
  │  Registry       │              │                     │
  │                 │              │  Carrega dados do   │
  │  Resolve tool + │              │  cliente (CPF) e    │
  │  executa via    │              │  enriquece contexto │
  │  resource       │              │  da sessao          │
  └────────┬────────┘              └─────────────────────┘
           │
           ▼
  ┌──────────────────────────────────────────────────────────────┐
  │                   UI Component                               │
  │                                                              │
  │  Renderiza o resultado da Capability na tela do atendente    │
  │  (cards, formularios, alertas, tabelas)                      │
  └──────────────────────────────────────────────────────────────┘
        `}</Diagram>
      </Section>

      <Section title="Fluxo de Execucao Detalhado">
        <Concept label="1. Mensagem" description="Atendente envia mensagem → Backend identifica intent e produto → resolve Journey." />
        <Concept label="2. Resolve" description="Journey Designer encontra o stage atual, avalia capabilities e transitions." />
        <Concept label="3. Decision" description="Se o stage e DECISION, o backend auto-avanca seguindo a primeira transition que passa." />
        <Concept label="4. Execucao" description="Capabilities do stage sao executadas (tools do Registry + dados do Context Server)." />
        <Concept label="5. Resultado" description="Saida formatada via UI Component e enviada para a tela do atendente." />
        <Concept label="6. Avanco" description="Backend salva o stage atual na sessao. Proxima mensagem continua de onde parou." />
      </Section>

      <IntegrationNote>
        <p><strong>Na aplicacao do Atendente (EOIW):</strong> O atendente nao precisa conhecer o fluxo — a Journey guia automaticamente. O MCP App carrega a Journey ativa, executa Capabilities em cada Stage, resolve nodes Decision sem intervencao, e apresenta resultados via UI Components. O atendente ve o fluxo progredindo no painel lateral.</p>
      </IntegrationNote>
    </HowItWorksButton>
  );
}

/* ─── /tech/tools ─────────────────────────────────────────────────────────── */

export function HowItWorksTools() {
  return (
    <HowItWorksButton title="Como Funciona: MCP Tools">
      <Section title="O que e uma MCP Tool?">
        <p>Uma MCP Tool encapsula um <strong>endpoint de API como uma ferramenta invocavel</strong> por agentes de IA. E a ponte entre o mundo das APIs REST e o protocolo MCP (Model Context Protocol).</p>
      </Section>

      <Section title="De API para Tool">
        <Diagram>{`
API Catalog                    MCP Tool
┌────────────────┐            ┌────────────────────────┐
│ GET /api/crm/  │            │ name: getCustomerCRM   │
│   customers/   │  ────→     │ description: "Busca    │
│   :id/summary  │            │   resumo CRM do        │
│                │            │   cliente"             │
└────────────────┘            │ inputSchema: {         │
                              │   customerId: string   │
                              │ }                      │
                              │ endpoint: GET /api/... │
                              └────────────────────────┘
        `}</Diagram>
        <p>Cada Tool tem um <strong>inputSchema</strong> que define os parametros necessarios, uma descricao semantica para o LLM entender quando usa-la, e o mapeamento para o endpoint real.</p>
      </Section>

      <Section title="Geracao com IA">
        <p>A plataforma gera Tools automaticamente a partir do API Catalog. Selecione APIs e o LLM cria Tools com nomes, descricoes e schemas otimizados para uso por agentes.</p>
        <Concept label="1 API = 1 Tool" description="Cada endpoint gera exatamente uma Tool. Ex: GET /api/billing/invoices gera getCustomerInvoices." />
        <Concept label="Status" description="DRAFT (em edicao) → ACTIVE (disponivel para Capabilities) → INACTIVE (desativada)." />
      </Section>

      <IntegrationNote>
        <p><strong>Na aplicacao do Atendente (EOIW):</strong> Tools sao invocadas indiretamente — o atendente nunca ve uma Tool diretamente. Quando o agente executa uma Capability durante o atendimento, a Capability internamente chama as Tools necessarias para buscar dados ou executar acoes nas APIs.</p>
      </IntegrationNote>
    </HowItWorksButton>
  );
}

/* ─── /studio/mcp-apps ────────────────────────────────────────────────────── */

export function HowItWorksMcpApps() {
  return (
    <HowItWorksButton title="Como Funciona: MCP Apps">
      <Section title="O que e um MCP App?">
        <p>Um MCP App e uma <strong>instancia de agente inteligente</strong> que combina um Assistant (persona), Journeys (fluxos) e Capabilities (acoes) em uma aplicacao de atendimento completa.</p>
      </Section>

      <Section title="Composicao de um MCP App">
        <Diagram>{`
┌──────────────────────────────────────────────────┐
│                    MCP APP                        │
│                                                  │
│  ┌─────────────┐  ┌──────────────────────────┐  │
│  │  Assistant   │  │       Journeys           │  │
│  │  (persona,   │  │  ┌─────┐ ┌─────┐       │  │
│  │   tom,       │  │  │ V1  │ │ V2  │ ...   │  │
│  │   guardrails)│  │  └─────┘ └─────┘       │  │
│  └─────────────┘  └──────────────────────────┘  │
│                                                  │
│  ┌─────────────────┐  ┌──────────────────────┐  │
│  │  Capabilities   │  │    Sessoes            │  │
│  │  (acoes         │  │  ┌────┐ ┌────┐      │  │
│  │   disponiveis)  │  │  │ S1 │ │ S2 │ ... │  │
│  │                 │  │  └────┘ └────┘      │  │
│  └─────────────────┘  └──────────────────────┘  │
│                                                  │
│  ┌─────────────────────────────────────────────┐│
│  │  Memoria (contexto persistente por cliente) ││
│  └─────────────────────────────────────────────┘│
└──────────────────────────────────────────────────┘
        `}</Diagram>
      </Section>

      <Section title="Ciclo de Vida de uma Sessao">
        <Concept label="1. Criar Sessao" description="Atendente abre atendimento → sessao criada com CPF do cliente." />
        <Concept label="2. Carregar Contexto" description="Sistema busca contexto do cliente (historico, produtos, dividas)." />
        <Concept label="3. Executar Journey" description="Agente segue fluxo da Journey, executando Capabilities em cada etapa." />
        <Concept label="4. Interagir" description="Atendente e agente trocam mensagens; agente sugere acoes." />
        <Concept label="5. Persistir Memoria" description="Decisoes e resultados sao salvos para futuras sessoes." />
      </Section>

      <IntegrationNote>
        <p><strong>Na aplicacao do Atendente (EOIW):</strong> O EOIW e o frontend que o atendente usa diariamente. Ele se conecta a um MCP App especifico. Quando o atendente busca um cliente e inicia o atendimento, o EOIW cria uma sessao no MCP App, que carrega a Journey ativa e comeca a executar Capabilities. As respostas do agente aparecem no chat, e os UI Components renderizam dados estruturados (dividas, propostas, diagnosticos).</p>
      </IntegrationNote>
    </HowItWorksButton>
  );
}

/* ─── /tech/capabilities ──────────────────────────────────────────────────── */

export function HowItWorksCapabilities() {
  return (
    <HowItWorksButton title="Como Funciona: Capabilities">
      <Section title="O que e uma Capability?">
        <p>Uma Capability e o <strong>contrato funcional</strong> da plataforma. Ela orquestra uma ou mais MCP Tools, aplica regras de negocio e retorna um resultado estruturado.</p>
      </Section>

      <Section title="Tool vs Capability">
        <Diagram>{`
     Tool (API atomica)              Capability (regra de negocio)
┌──────────────────────┐      ┌──────────────────────────────────┐
│ getCustomerInvoices  │      │ LoadDebtSummary                  │
│                      │      │                                  │
│ Faz: GET /api/       │      │ Faz:                             │
│   billing/invoices   │      │  1. getCustomerInvoices          │
│                      │      │  2. getCustomerProducts          │
│ Retorna: [{invoice}] │      │  3. Calcula total em aberto      │
│                      │      │  4. Classifica risco              │
└──────────────────────┘      │  5. Retorna DebtSummary          │
                              │                                  │
                              │ ui_hint: "DebtSummaryPanel"      │
                              └──────────────────────────────────┘
        `}</Diagram>
      </Section>

      <Section title="Ciclo de Vida">
        <Concept label="DRAFT" description="Em desenvolvimento. Pode ser editada, testada, mas nao invocada por Journeys." />
        <Concept label="ACTIVE" description="Publicada e disponivel. Journeys e MCP Apps podem invocar." />
        <Concept label="DEPRECATED" description="Desativada. Journeys existentes continuam, mas novas nao podem usar." />
      </Section>

      <Section title="Geracao com IA">
        <p>Selecione uma ou mais Tools e o LLM gera automaticamente uma Capability que as compoe. Cada Tool gera exatamente uma Capability.</p>
        <Concept label="1 Tool = 1 Capability" description="Ex: getCustomerInvoices → LoadInvoiceData. A Capability adiciona regras de negocio sobre a Tool." />
      </Section>

      <IntegrationNote>
        <p><strong>Na aplicacao do Atendente (EOIW):</strong> Capabilities sao o motor do atendimento. Quando o agente decide executar uma acao (ex: "consultar divida do cliente"), ele invoca a Capability correspondente. O resultado e renderizado por um UI Component na tela do atendente. Cada Stage de uma Journey mapeia para uma Capability especifica.</p>
      </IntegrationNote>
    </HowItWorksButton>
  );
}

/* ─── /studio/ui-components ───────────────────────────────────────────────── */

export function HowItWorksUIComponents() {
  return (
    <HowItWorksButton title="Como Funciona: UI Components">
      <Section title="O que e um UI Component?">
        <p>Um UI Component e a <strong>camada de apresentacao</strong> da plataforma. Ele renderiza o resultado estruturado de uma Capability em uma interface visual rica — tabelas, graficos, formularios, paineis.</p>
      </Section>

      <Section title="Relacao Tool → Capability → UI Component">
        <Diagram>{`
Tool (API externa)           Capability                UI Component
┌────────────────┐    ┌──────────────────┐    ┌──────────────────────┐
│getCustomer     │    │LoadDebtSummary   │    │DebtSummaryPanel      │
│  Invoices      │───→│                  │───→│                      │
│                │    │ Orquestra Tools  │    │ Renderiza resultado  │
│getCustomer     │───→│ Aplica regras    │    │ Schema esperado      │
│  Products      │    │ Retorna result   │    │ Actions → outras     │
│                │    │ ui_hint: "Debt   │    │   Capabilities       │
│                │    │  SummaryPanel"   │    │                      │
└────────────────┘    └──────────────────┘    └──────────────────────┘
        `}</Diagram>
      </Section>

      <Section title="Estrutura de um UI Component">
        <Concept label="Schema" description="Define a estrutura de dados que o componente espera receber (campos, tipos)." />
        <Concept label="UI Contract" description="Define as secoes visuais (header, body, actions) e como renderizar cada campo." />
        <Concept label="Actions" description="Botoes que disparam outras Capabilities (ex: 'Gerar Proposta' executa GenerateSettlementProposal)." />
        <Concept label="Bindings" description="Regras de resolucao: qual componente usar para qual contexto (dominio, produto, journey, stage)." />
      </Section>

      <Section title="Versionamento">
        <Concept label="DRAFT" description="Em edicao no editor visual. Pode ser alterado livremente." />
        <Concept label="ACTIVE" description="Publicado. O EOIW usa esta versao para renderizar." />
        <Concept label="DEPRECATED" description="Desativado. Novas sessoes nao usam mais." />
      </Section>

      <IntegrationNote>
        <p><strong>Na aplicacao do Atendente (EOIW):</strong> Quando uma Capability e executada durante o atendimento, o EOIW busca o UI Component adequado via Binding Resolution (baseado em dominio, produto e capability_code). O componente renderiza os dados retornados pela Capability na tela do atendente — seja uma tabela de faturas, um painel de diagnostico ou um formulario de proposta. Os Actions do componente permitem ao atendente executar acoes de follow-up sem sair da tela.</p>
      </IntegrationNote>
    </HowItWorksButton>
  );
}

/* ─── /tech/apis ──────────────────────────────────────────────────────────── */

export function HowItWorksAPICatalog() {
  return (
    <HowItWorksButton title="Como Funciona: API Catalog">
      <Section title="O que e o API Catalog?">
        <p>O API Catalog e o <strong>inventario de todas as APIs</strong> disponiveis na plataforma — tanto internas (Context Server, CRM, Billing) quanto externas (BFF, Orchestrator). E o ponto de partida para criar MCP Tools.</p>
      </Section>

      <Section title="Servicos Catalogados">
        <Diagram>{`
┌─────────────────────────────────────────────────────────┐
│                    API CATALOG                           │
│                                                         │
│  ┌─────────────┐  ┌─────────┐  ┌───────────────────┐  │
│  │  Context    │  │  CRM    │  │  Billing          │  │
│  │  Server     │  │         │  │                   │  │
│  │ - /context  │  │ - CRUD  │  │ - Faturas         │  │
│  │ - /customers│  │ - phones│  │ - Itens           │  │
│  │ - /assistants│ │ - tickets│ │ - Summary         │  │
│  └─────────────┘  └─────────┘  └───────────────────┘  │
│                                                         │
│  ┌──────────────┐ ┌───────────┐ ┌────────────────┐    │
│  │  Recovery    │ │ Contacts  │ │ Capability     │    │
│  │  (Cobranca)  │ │           │ │ Registry       │    │
│  └──────────────┘ └───────────┘ └────────────────┘    │
│                                                         │
│  ┌──────────────┐ ┌───────────┐ ┌────────────────┐    │
│  │ Orchestrator │ │  Journey  │ │ Resource       │    │
│  │              │ │  Designer │ │ Registry       │    │
│  └──────────────┘ └───────────┘ └────────────────┘    │
└─────────────────────────────────────────────────────────┘
        `}</Diagram>
      </Section>

      <Section title="Health Check">
        <p>O Catalog monitora a saude de cada servico em tempo real via health endpoints. O indicador verde/vermelho mostra se o servico esta respondendo.</p>
      </Section>

      <Section title="Fluxo de Uso">
        <Concept label="1. Catalogar" description="APIs sao registradas no catalogo com seus endpoints, metodos e descricoes." />
        <Concept label="2. Gerar Tools" description="A partir dos endpoints catalogados, MCP Tools sao geradas automaticamente com IA." />
        <Concept label="3. Compor Capabilities" description="Tools sao combinadas em Capabilities com regras de negocio." />
      </Section>

      <IntegrationNote>
        <p><strong>Na aplicacao do Atendente (EOIW):</strong> O API Catalog nao aparece diretamente no EOIW, mas e fundamental: todas as APIs que o agente de IA consegue acessar durante o atendimento estao catalogadas aqui. Se uma API nao esta no catalogo, nenhuma Tool pode ser criada para ela, e consequentemente nenhuma Capability pode usa-la.</p>
      </IntegrationNote>
    </HowItWorksButton>
  );
}

/* ─── /tech/resources ─────────────────────────────────────────────────────── */

export function HowItWorksResources() {
  return (
    <HowItWorksButton title="Como Funciona: Resources">
      <Section title="O que sao Resources?">
        <p>Resources sao <strong>configuracoes e credenciais</strong> que a plataforma precisa para funcionar — provedores de LLM (OpenAI, Anthropic), webhooks, conexoes externas e metadados de servicos.</p>
      </Section>

      <Section title="Tipos de Resources">
        <Diagram>{`
┌────────────────────────────────────────────────┐
│              RESOURCE REGISTRY                  │
│                                                │
│  ┌─────────────────┐  ┌─────────────────────┐ │
│  │  LLM_PROVIDER   │  │  WEBHOOK            │ │
│  │                 │  │                     │ │
│  │ - OpenAI GPT-4  │  │ - Slack Notifier    │ │
│  │ - Claude Sonnet │  │ - Email Gateway     │ │
│  │ - API Key       │  │ - URL + Token       │ │
│  │ - Model Config  │  │                     │ │
│  └─────────────────┘  └─────────────────────┘ │
│                                                │
│  ┌─────────────────┐  ┌─────────────────────┐ │
│  │  SERVICE        │  │  CUSTOM             │ │
│  │                 │  │                     │ │
│  │ - API endpoints │  │ - Feature flags     │ │
│  │ - Health checks │  │ - Config values     │ │
│  └─────────────────┘  └─────────────────────┘ │
└────────────────────────────────────────────────┘
        `}</Diagram>
      </Section>

      <Section title="Versionamento">
        <p>Cada Resource possui versoes. Isso permite rotacionar chaves de API, atualizar configuracoes e fazer rollback se necessario, sem afetar o servico em producao.</p>
      </Section>

      <IntegrationNote>
        <p><strong>Na aplicacao do Atendente (EOIW):</strong> O Resource mais critico para o EOIW e o LLM_PROVIDER — ele define qual modelo de IA responde durante o atendimento. Se o resource do OpenAI estiver inativo, os MCP Apps que dependem dele param de funcionar. Resources tambem configuram webhooks para notificacoes em tempo real.</p>
      </IntegrationNote>
    </HowItWorksButton>
  );
}

/* ─── /governance/dashboard ───────────────────────────────────────────────── */

export function HowItWorksGovernanceDashboard() {
  return (
    <HowItWorksButton title="Como Funciona: Governance Dashboard">
      <Section title="O que e o Governance Dashboard?">
        <p>O Governance Dashboard e o <strong>painel de observabilidade</strong> da plataforma. Ele mostra metricas de execucao de Capabilities, status de Journeys, planos de orquestracao e tendencias ao longo do tempo.</p>
      </Section>

      <Section title="Metricas Monitoradas">
        <Diagram>{`
┌─────────────────────────────────────────────────────┐
│              GOVERNANCE DASHBOARD                    │
│                                                     │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────┐│
│  │Execucoes │ │Capabilities│ │ Journeys │ │ Plans  ││
│  │ totais   │ │  ativas   │ │  ativas  │ │ totais ││
│  │          │ │           │ │          │ │        ││
│  │  1,234   │ │    15     │ │     8    │ │   45   ││
│  └──────────┘ └──────────┘ └──────────┘ └────────┘│
│                                                     │
│  ┌──────────────────────────────────────────────┐  │
│  │ Execucoes por dia (ultimos 30 dias)          │  │
│  │ ████████████████████                         │  │
│  └──────────────────────────────────────────────┘  │
│                                                     │
│  ┌──────────────────────────────────────────────┐  │
│  │ Top Capabilities Executadas                  │  │
│  │ 1. LoadDebtSummary ─── 342 execucoes        │  │
│  │ 2. GetCustomerContext ─── 298 execucoes     │  │
│  └──────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────┘
        `}</Diagram>
      </Section>

      <IntegrationNote>
        <p><strong>Na aplicacao do Atendente (EOIW):</strong> Cada atendimento no EOIW gera execucoes de Capabilities que aparecem aqui. O time de governanca usa este dashboard para identificar gargalos (Capabilities lentas), falhas frequentes e oportunidades de otimizacao. Se uma Capability tem alta taxa de erro, isso impacta diretamente a experiencia do atendente.</p>
      </IntegrationNote>
    </HowItWorksButton>
  );
}

/* ─── /governance/insights ────────────────────────────────────────────────── */

export function HowItWorksInsights() {
  return (
    <HowItWorksButton title="Como Funciona: Insights">
      <Section title="O que sao Insights?">
        <p>Insights sao <strong>analises automaticas</strong> geradas pela plataforma sobre o comportamento do sistema — padroes de uso, anomalias, recomendacoes de otimizacao.</p>
      </Section>

      <Section title="Tipos de Insights">
        <Concept label="Performance" description="Capabilities lentas, endpoints com alta latencia, gargalos." />
        <Concept label="Uso" description="Features mais usadas, fluxos abandonados, padrao de horario." />
        <Concept label="Erros" description="Capabilities com alta taxa de falha, APIs instaveis." />
        <Concept label="Recomendacoes" description="Sugestoes de otimizacao baseadas em padroes detectados." />
      </Section>

      <IntegrationNote>
        <p><strong>Na aplicacao do Atendente (EOIW):</strong> Insights revelam como os atendentes usam a plataforma. Ex: se o Insight mostra que "80% dos atendentes executam GetCustomerContext antes de LoadDebtSummary", isso pode sugerir criar uma Journey que automatize essa sequencia.</p>
      </IntegrationNote>
    </HowItWorksButton>
  );
}

/* ─── /governance/plans ───────────────────────────────────────────────────── */

export function HowItWorksPlans() {
  return (
    <HowItWorksButton title="Como Funciona: Plans">
      <Section title="O que e um Plan?">
        <p>Um Plan e um <strong>plano de execucao</strong> gerado pelo Orchestrator. Quando um intent e submetido (ex: "resolver reclamacao do cliente"), o Orchestrator cria um Plan com as Capabilities necessarias na ordem correta.</p>
      </Section>

      <Section title="Estrutura de um Plan">
        <Diagram>{`
┌──────────────────────────────────────────────┐
│  PLAN: resolver-reclamacao-12345             │
│  Status: COMPLETED                           │
│                                              │
│  Step 1: GetCustomerContext     ✓ OK (120ms) │
│  Step 2: LoadTicketHistory      ✓ OK (85ms)  │
│  Step 3: AnalyzeComplaint       ✓ OK (340ms) │
│  Step 4: GenerateResolution     ✓ OK (890ms) │
│  Step 5: NotifyCustomer         ✓ OK (45ms)  │
│                                              │
│  Total: 1,480ms | 5/5 steps completed       │
└──────────────────────────────────────────────┘
        `}</Diagram>
      </Section>

      <Section title="Status de um Plan">
        <Concept label="PENDING" description="Criado, aguardando execucao." />
        <Concept label="RUNNING" description="Em execucao — steps sendo processados." />
        <Concept label="COMPLETED" description="Todos os steps executados com sucesso." />
        <Concept label="FAILED" description="Um ou mais steps falharam. Pode ser retentado." />
      </Section>

      <IntegrationNote>
        <p><strong>Na aplicacao do Atendente (EOIW):</strong> Cada interacao complexa do agente no EOIW pode gerar um Plan no Orchestrator. Enquanto o atendente ve o resultado final, o Plan registra cada passo intermediario — util para auditoria, debugging e entender por que o agente tomou determinada decisao.</p>
      </IntegrationNote>
    </HowItWorksButton>
  );
}

/* ─── /governance/traces ──────────────────────────────────────────────────── */

export function HowItWorksTraces() {
  return (
    <HowItWorksButton title="Como Funciona: Traces">
      <Section title="O que sao Traces?">
        <p>Traces sao <strong>registros detalhados de execucao</strong> — cada chamada de API, cada invocacao de Capability, cada mensagem trocada. E o log completo para debugging e auditoria.</p>
      </Section>

      <Section title="Niveis de Trace">
        <Diagram>{`
Sessao (Atendimento)
  └── Mensagem 1: "Qual a divida do cliente?"
       └── Plan: resolver-consulta-divida
            ├── Capability: GetCustomerContext
            │    ├── Tool: getCustomerByCPF  (45ms)
            │    └── Tool: getCustomerRisk   (32ms)
            │
            └── Capability: LoadDebtSummary
                 ├── Tool: getCustomerInvoices (67ms)
                 ├── Tool: getCustomerProducts (41ms)
                 └── Calculo: total_divida = R$ 1.234,56
        `}</Diagram>
      </Section>

      <Section title="Para que servem?">
        <Concept label="Debugging" description="Encontrar exatamente onde uma execucao falhou." />
        <Concept label="Auditoria" description="Rastrear quem fez o que, quando e com quais dados." />
        <Concept label="Performance" description="Identificar chamadas lentas na cadeia de execucao." />
        <Concept label="Compliance" description="Garantir que dados sensiveis foram tratados corretamente." />
      </Section>

      <IntegrationNote>
        <p><strong>Na aplicacao do Atendente (EOIW):</strong> Cada atendimento no EOIW gera traces completos. Se um atendente reporta que "o sistema nao mostrou a divida do cliente", o time tecnico pode abrir o trace daquela sessao e ver exatamente qual Capability falhou, qual Tool retornou erro e por que.</p>
      </IntegrationNote>
    </HowItWorksButton>
  );
}
