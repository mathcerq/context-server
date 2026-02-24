'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

/* ─── ASCII Diagram Helper ────────────────────────────────────────────────── */
function Diagram({ children, title }: { children: string; title?: string }) {
  return (
    <div className="my-4 overflow-x-auto">
      {title && <p className="text-xs font-semibold text-accent-light mb-2 uppercase tracking-wide">{title}</p>}
      <pre className="bg-[#0a0c16] border border-border rounded-xl px-5 py-4 text-[11px] leading-relaxed font-mono text-cyan-300 whitespace-pre overflow-x-auto">
        {children}
      </pre>
    </div>
  );
}

/* ─── Collapsible Section ─────────────────────────────────────────────────── */
function Section({ id, title, defaultOpen = false, children }: {
  id: string;
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-2xl border border-border bg-surface-raised shadow-soft overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-6 py-4 text-left hover:bg-surface-hover/50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-accent bg-accent/15 px-2 py-0.5 rounded">{id}</span>
          <h3 className="text-base font-semibold text-slate-100">{title}</h3>
        </div>
        {open ? <ChevronDown size={18} className="text-muted" /> : <ChevronRight size={18} className="text-muted" />}
      </button>
      {open && (
        <div className="px-6 pb-6 space-y-4 text-sm text-slate-300 leading-relaxed border-t border-border/50 pt-4">
          {children}
        </div>
      )}
    </div>
  );
}

/* ─── Info Box ────────────────────────────────────────────────────────────── */
function InfoBox({ type, children }: { type: 'tip' | 'warning' | 'info'; children: React.ReactNode }) {
  const styles = {
    tip: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300',
    warning: 'bg-amber-500/10 border-amber-500/30 text-amber-300',
    info: 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300',
  };
  const labels = { tip: 'Dica', warning: 'Atencao', info: 'Info' };
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${styles[type]}`}>
      <span className="font-semibold uppercase text-[10px] tracking-wider">{labels[type]}</span>
      <div className="mt-1">{children}</div>
    </div>
  );
}

/* ─── Table Component ─────────────────────────────────────────────────────── */
function Table({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-surface-hover/50 text-left">
            {headers.map((h, i) => (
              <th key={i} className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50">
          {rows.map((row, i) => (
            <tr key={i} className="hover:bg-surface-hover/30 transition-colors">
              {row.map((cell, j) => (
                <td key={j} className="px-4 py-2.5 text-slate-300">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════ */

export default function ManualPage() {
  return (
    <section className="space-y-5 max-w-5xl">
      {/* Header */}
      <div className="rounded-2xl border border-border bg-surface-raised p-6 shadow-soft">
        <p className="text-xs uppercase tracking-[0.2em] text-accent-light font-semibold">Documentacao</p>
        <h2 className="mt-2 text-3xl font-bold text-white">Manual do Atendente</h2>
        <p className="mt-2 text-sm text-muted leading-relaxed">
          Guia completo de operacao do EOIW — Eng Operational Intelligence Workspace.
          Este manual cobre conceitos fundamentais, pre-requisitos de acesso, operacao diaria
          e dicas avancadas para maximizar a produtividade no atendimento.
        </p>
      </div>

      {/* Table of Contents */}
      <div className="rounded-2xl border border-border bg-surface-raised p-5 shadow-soft">
        <h3 className="text-sm font-semibold text-slate-100 mb-3">Indice</h3>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
          {[
            ['01', 'Visao Geral do EOIW'],
            ['02', 'Arquitetura da Plataforma'],
            ['03', 'Pre-requisitos e Acesso'],
            ['04', 'Interface — Visao Geral'],
            ['05', 'Workspace de Atendimentos'],
            ['06', 'Sessao de Atendimento'],
            ['07', 'Chat com IA — Como Funciona'],
            ['08', 'Painel de UI Dinamica'],
            ['09', 'Memoria e Contexto'],
            ['10', 'Timeline e Notas'],
            ['11', 'SLA e Indicadores'],
            ['12', 'Encerramento e Limpeza'],
            ['13', 'Roles e Permissoes'],
            ['14', 'Supervisao e Qualidade'],
            ['15', 'Troubleshooting'],
          ].map(([id, title]) => (
            <span key={id} className="flex items-center gap-2 text-muted hover:text-slate-200 transition-colors">
              <span className="text-[10px] font-mono text-accent bg-accent/15 px-1.5 py-0.5 rounded">{id}</span>
              {title}
            </span>
          ))}
        </div>
      </div>

      {/* ─── 01. Visao Geral ────────────────────────────────────────────────── */}
      <Section id="01" title="Visao Geral do EOIW" defaultOpen={true}>
        <p>
          O <strong className="text-white">EOIW (Eng Operational Intelligence Workspace)</strong> e a plataforma
          unificada de atendimento ao cliente, projetada para capacitar atendentes com inteligencia artificial
          em tempo real. A aplicacao combina:
        </p>
        <ul className="list-disc list-inside space-y-1 ml-2">
          <li><strong className="text-slate-100">Chat assistido por IA</strong> — Um agente MCP (Model Context Protocol) analisa cada mensagem do cliente, identifica a intencao, executa capabilities automaticamente e sugere respostas.</li>
          <li><strong className="text-slate-100">UI Dinamica</strong> — Paineis visuais que mudam automaticamente conforme o contexto da conversa (dados do cliente, formularios, acoes disponiveis).</li>
          <li><strong className="text-slate-100">Jornadas Guiadas</strong> — O sistema segue jornadas pre-definidas (ex: "Suporte Fibra"), navegando automaticamente entre etapas (triagem, diagnostico, resolucao).</li>
          <li><strong className="text-slate-100">Memoria Persistente</strong> — Cada sessao acumula contexto (fatos aprendidos, preferencias do cliente, historico de capabilities executadas), mantendo coerencia ao longo da conversa.</li>
          <li><strong className="text-slate-100">Supervisao em Tempo Real</strong> — Supervisores podem monitorar filas, qualidade e SLA de todas as sessoes ativas.</li>
        </ul>

        <InfoBox type="info">
          O EOIW nao substitui o atendente — ele amplifica suas capacidades. O atendente sempre tem controle
          total sobre as respostas enviadas ao cliente e pode intervir em qualquer decisao da IA.
        </InfoBox>
      </Section>

      {/* ─── 02. Arquitetura ────────────────────────────────────────────────── */}
      <Section id="02" title="Arquitetura da Plataforma">
        <p>O EOIW opera como um frontend conectado a uma plataforma de microservicos. Entender a arquitetura ajuda a compreender por que certos recursos existem e como os dados fluem.</p>

        <Diagram title="Arquitetura de Alto Nivel">{`
  ┌─────────────────────────────────────────────────────────────────────┐
  │                         EOIW (Frontend)                            │
  │  ┌────────────┐  ┌──────────────┐  ┌──────────┐  ┌─────────────┐  │
  │  │ Workspace  │  │ Sessao Ativa │  │ Supervisao│  │   Manual    │  │
  │  │  (Lista)   │  │  (Chat+UI)   │  │  (Fila)  │  │ (este doc)  │  │
  │  └─────┬──────┘  └──────┬───────┘  └────┬─────┘  └─────────────┘  │
  └────────┼────────────────┼───────────────┼──────────────────────────┘
           │                │               │
           ▼                ▼               ▼
  ┌─────────────────────────────────────────────────────┐
  │              API Proxy  (/api/proxy/...)             │
  │   Rota unificada que encaminha para cada servico     │
  └────────┬────────┬──────────┬────────┬───────────────┘
           │        │          │        │
     ┌─────▼──┐ ┌───▼───┐ ┌───▼───┐ ┌──▼──────────────┐
     │Context │ │Capabi- │ │Journey│ │  UI Component   │
     │Server  │ │lity    │ │Design.│ │  Registry       │
     │(Backend)│ │Registry│ │       │ │                 │
     └───┬────┘ └───┬───┘  └───┬───┘ └────────────────┘
         │          │          │
         ▼          ▼          ▼
  ┌─────────────────────────────────────┐
  │         PostgreSQL + pgvector       │
  │  (sessions, messages, KB, embeddings│
  │   capabilities, journeys, UI, etc.) │
  └─────────────────────────────────────┘
        `}</Diagram>

        <Table
          headers={['Servico', 'Responsabilidade', 'Exemplos']}
          rows={[
            ['Context Server (Backend)', 'Sessoes, mensagens, MCP Apps, Knowledge Base, memoria', 'Criar sessao, enviar mensagem, buscar KB'],
            ['Capability Registry', 'Registro e execucao de capabilities (funcionalidades)', 'Consultar saldo, emitir 2a via, verificar status'],
            ['Journey Designer', 'Jornadas de atendimento com etapas e transicoes', 'Fluxo "Suporte Fibra": triagem → diagnostico → resolucao'],
            ['UI Component Registry', 'Componentes visuais dinamicos (cards, forms, tabelas)', 'Card de dados do cliente, formulario de endereco'],
            ['Resource Registry', 'Provedores de LLM, configuracoes de recursos', 'OpenAI GPT-4o, Claude, configuracoes de embedding'],
          ]}
        />
      </Section>

      {/* ─── 03. Pre-requisitos ─────────────────────────────────────────────── */}
      <Section id="03" title="Pre-requisitos e Acesso">
        <p>Para utilizar o EOIW, voce precisa:</p>

        <Table
          headers={['Requisito', 'Detalhe']}
          rows={[
            ['Navegador', 'Chrome, Firefox, Edge ou Safari (versao recente). Mobile nao e suportado oficialmente.'],
            ['Credenciais', 'Email e senha fornecidos pelo administrador. Ex: agent@eoiw.local / agent123'],
            ['Rede', 'Acesso a rede interna ou VPN configurada para alcancar o servidor EOIW.'],
            ['Role atribuida', 'CALL_CENTER_AGENT, SUPERVISOR ou ADMIN — determina o que voce ve e pode fazer.'],
          ]}
        />

        <h4 className="text-white font-semibold mt-4">Como fazer login</h4>
        <ol className="list-decimal list-inside space-y-1.5 ml-2">
          <li>Acesse a URL do EOIW fornecida pelo administrador.</li>
          <li>Na tela de login, insira seu <strong className="text-slate-100">email</strong> e <strong className="text-slate-100">senha</strong>.</li>
          <li>Clique em <strong className="text-accent-light">Entrar</strong>.</li>
          <li>Voce sera redirecionado para o <strong className="text-slate-100">Workspace</strong>.</li>
        </ol>

        <InfoBox type="tip">
          A sessao dura 60 minutos. O sistema renova automaticamente o token 5 minutos antes de expirar.
          Se voce ficar inativo por mais de 60 minutos, sera redirecionado para o login.
        </InfoBox>
      </Section>

      {/* ─── 04. Interface ──────────────────────────────────────────────────── */}
      <Section id="04" title="Interface — Visao Geral">
        <Diagram title="Layout da Tela Principal">{`
  ┌───────────────────────────────────────────────────────────┐
  │                       TOPBAR                              │
  │  [Status: Disponivel ▼] [Ambiente: DEV] [Role] [Logout]  │
  ├──────────┬────────────────────────────────────────────────┤
  │          │                                                │
  │ SIDEBAR  │              AREA DE CONTEUDO                  │
  │          │                                                │
  │ ○ Works- │   (Aqui aparece a pagina selecionada:          │
  │   pace   │    Workspace, Sessao, Supervisao, etc.)        │
  │ ○ Sessao │                                                │
  │   Ativa  │                                                │
  │          │                                                │
  │ ─────── │                                                │
  │ SUPER-   │                                                │
  │ VISAO    │                                                │
  │ ○ Fila   │                                                │
  │ ○ Qualid.│                                                │
  │          │                                                │
  │ [Recolh.]│                                                │
  └──────────┴────────────────────────────────────────────────┘
        `}</Diagram>

        <Table
          headers={['Elemento', 'Descricao']}
          rows={[
            ['Sidebar (menu lateral)', 'Navegacao principal. Pode ser recolhida para modo icone. Secoes mudam conforme sua Role.'],
            ['Topbar (barra superior)', 'Mostra seu status (Disponivel/Ocupado/Pausa), ambiente (DEV/PRD), role e botao de logout.'],
            ['Area de Conteudo', 'Exibe a pagina ativa — Workspace (lista de sessoes) ou Sessao Ativa (chat + paineis).'],
            ['Status do Agente', 'Dropdown na topbar: Disponivel (verde), Ocupado (amarelo), Pausa (vermelho). Afeta a distribuicao de chamados.'],
          ]}
        />
      </Section>

      {/* ─── 05. Workspace ──────────────────────────────────────────────────── */}
      <Section id="05" title="Workspace de Atendimentos">
        <p>
          O Workspace e a tela inicial apos o login. Ele mostra <strong className="text-slate-100">todos os atendimentos</strong> (sessoes)
          atribuidos a voce, com atualizacao automatica a cada 10 segundos.
        </p>

        <h4 className="text-white font-semibold mt-4">Funcionalidades</h4>

        <Table
          headers={['Acao', 'Como Fazer', 'Detalhe']}
          rows={[
            ['Criar sessao', 'Botao "+ Nova Sessao" (canto superior direito)', 'Preencha canal (CALL/CHAT/WHATSAPP), produto, jornada, SLA e CPF do cliente.'],
            ['Filtrar sessoes', 'Dropdowns de Canal, Status e Produto', 'Combine filtros para encontrar sessoes especificas.'],
            ['Abrir sessao', 'Clique na linha da sessao na tabela', 'Navega para a tela de Sessao Ativa com chat e paineis.'],
            ['Atualizar lista', 'Botao de refresh (icone circular)', 'Forca atualizacao imediata (normalmente e automatico a cada 10s).'],
            ['Limpar sessoes', 'Botao "Limpar" (vermelho)', 'Remove sessoes fechadas (CLOSED) com mais de X horas. Util para manter a lista organizada.'],
          ]}
        />

        <h4 className="text-white font-semibold mt-4">Colunas da Tabela</h4>
        <Table
          headers={['Coluna', 'Significado']}
          rows={[
            ['Cliente', 'Nome do cliente (ou "Desconhecido" se nao identificado). CPF aparece como subtexto.'],
            ['Canal', 'CALL (telefone), CHAT (web) ou WHATSAPP.'],
            ['Produto', 'Produto associado ao atendimento (ex: FIBRA_500M, TV_HD).'],
            ['Status', 'OPEN (em andamento), ON_HOLD (em espera), CLOSED (finalizado).'],
            ['SLA', 'Indicador de tempo: OK (verde), WARNING (amarelo, proximo do limite), BREACH (vermelho, SLA estourado).'],
            ['Duracao', 'Tempo decorrido desde o inicio da sessao.'],
            ['Mensagens', 'Contagem de mensagens trocadas na sessao.'],
          ]}
        />

        <Diagram title="Fluxo de Criacao de Sessao">{`
  Atendente                   EOIW                       Backend
     │                         │                            │
     │  Clica "+ Nova Sessao"  │                            │
     │────────────────────────>│                            │
     │                         │                            │
     │  Preenche formulario    │                            │
     │  (canal, produto, CPF,  │                            │
     │   jornada, SLA)         │                            │
     │────────────────────────>│                            │
     │                         │  POST /eoiw/sessions       │
     │                         │───────────────────────────>│
     │                         │                            │
     │                         │  Cria sessao + MCP session │
     │                         │  + busca dados do cliente  │
     │                         │<───────────────────────────│
     │                         │                            │
     │  Redireciona para       │                            │
     │  /workspace/session?id= │                            │
     │<────────────────────────│                            │
        `}</Diagram>
      </Section>

      {/* ─── 06. Sessao de Atendimento ──────────────────────────────────────── */}
      <Section id="06" title="Sessao de Atendimento">
        <p>
          A tela de Sessao Ativa e o <strong className="text-slate-100">cerne do atendimento</strong>. Ela e dividida
          em tres areas principais:
        </p>

        <Diagram title="Layout da Sessao de Atendimento">{`
  ┌─────────────────────────────────────────────────────────────┐
  │  SESSION TOP BAR                                            │
  │  [← Voltar] Cliente: Joao Silva | Canal: CHAT | SLA: OK    │
  ├──────────────────┬──────────────────┬───────────────────────┤
  │                  │                  │                       │
  │  PAINEL ESQUERDO │  CHAT CENTRAL    │  PAINEL DIREITO       │
  │                  │                  │                       │
  │  ┌────────────┐  │  ┌────────────┐  │  [Insights] [Timeline]│
  │  │ Dados do   │  │  │ Mensagens  │  │  [Notas]              │
  │  │ Cliente    │  │  │ do chat    │  │                       │
  │  │            │  │  │            │  │  ┌───────────────┐    │
  │  │ Produtos   │  │  │ IA sugere  │  │  │ Memoria       │    │
  │  │ Tickets    │  │  │ respostas  │  │  │ - Flags       │    │
  │  │ Faturas    │  │  │            │  │  │ - Fatos       │    │
  │  │            │  │  │            │  │  │ - Preferencias│    │
  │  └────────────┘  │  │            │  │  │               │    │
  │                  │  │            │  │  │ Journey Map   │    │
  │  ┌────────────┐  │  ├────────────┤  │  │ - Etapas      │    │
  │  │ UI Dinamica│  │  │ Input +    │  │  │ - Capabilities│    │
  │  │ (Cards,    │  │  │ Enviar     │  │  └───────────────┘    │
  │  │ Forms etc) │  │  └────────────┘  │                       │
  │  └────────────┘  │                  │                       │
  └──────────────────┴──────────────────┴───────────────────────┘
        `}</Diagram>

        <Table
          headers={['Area', 'Conteudo', 'Interacao']}
          rows={[
            ['Painel Esquerdo — Dados do Cliente', 'Nome, CPF, email, telefone, endereco, segmento, produtos contratados, tickets abertos, faturas.', 'Somente leitura. Atualizado automaticamente ao abrir a sessao.'],
            ['Painel Esquerdo — UI Dinamica', 'Cards e formularios que mudam conforme o contexto (ex: card de diagnostico, form de endereco).', 'Pode ter botoes de acao que executam capabilities.'],
            ['Chat Central', 'Historico de mensagens entre atendente, cliente e sistema. IA aparece como "assistant".', 'Digite no campo de input e clique Enviar (ou Enter).'],
            ['Painel Direito — Insights', 'Memoria da sessao: flags de alerta, fatos aprendidos, preferencias detectadas, mapa da jornada.', 'Somente leitura. Atualizado apos cada interacao.'],
            ['Painel Direito — Timeline', 'Historico cronologico de todos os eventos da sessao (mensagens, capabilities, transicoes de etapa).', 'Somente leitura. Scroll para navegar.'],
            ['Painel Direito — Notas', 'Area para o atendente registrar notas internas sobre o atendimento.', 'Escreva e salve notas que ficam associadas a sessao.'],
          ]}
        />
      </Section>

      {/* ─── 07. Chat com IA ────────────────────────────────────────────────── */}
      <Section id="07" title="Chat com IA — Como Funciona">
        <p>O chat e o canal principal de interacao. Quando voce envia uma mensagem representando o que o cliente disse, a IA processa e responde com inteligencia.</p>

        <Diagram title="Fluxo de Processamento de Mensagem">{`
  Atendente                  EOIW                    MCP Agent (IA)
     │                        │                          │
     │  Digita mensagem       │                          │
     │  "Cliente quer 2a via" │                          │
     │───────────────────────>│                          │
     │                        │  POST /process           │
     │                        │─────────────────────────>│
     │                        │                          │
     │                        │  1. Analisa intencao      │
     │                        │  2. Identifica capability │
     │                        │     (emitir_2a_via)       │
     │                        │  3. Executa capability    │
     │                        │  4. Gera resposta + UI    │
     │                        │  5. Atualiza jornada      │
     │                        │<─────────────────────────│
     │                        │                          │
     │  Recebe:               │                          │
     │  - Resposta da IA      │                          │
     │  - UI Dinamica (card)  │                          │
     │  - Estado da jornada   │                          │
     │<───────────────────────│                          │
        `}</Diagram>

        <h4 className="text-white font-semibold mt-4">O que a IA faz automaticamente</h4>
        <ul className="list-disc list-inside space-y-1.5 ml-2">
          <li><strong className="text-slate-100">Deteccao de Intencao</strong> — Identifica o que o cliente deseja (consultar saldo, reclamar, cancelar, etc.).</li>
          <li><strong className="text-slate-100">Execucao de Capabilities</strong> — Aciona funcoes do sistema automaticamente (buscar dados, emitir boleto, abrir ticket).</li>
          <li><strong className="text-slate-100">Resolucao de UI</strong> — Escolhe o melhor componente visual para exibir os dados (card de cliente, tabela de faturas, formulario).</li>
          <li><strong className="text-slate-100">Transicao de Jornada</strong> — Move a conversa entre etapas da jornada (triagem → diagnostico → resolucao → encerramento).</li>
          <li><strong className="text-slate-100">Geracao de Resposta</strong> — Sugere uma resposta adequada ao contexto, que o atendente pode enviar, editar ou ignorar.</li>
        </ul>

        <InfoBox type="warning">
          Lembre-se: a IA e uma assistente. Sempre revise as respostas antes de enviar ao cliente.
          Em caso de duvida, consulte um supervisor.
        </InfoBox>

        <h4 className="text-white font-semibold mt-4">Tipos de Mensagem no Chat</h4>
        <Table
          headers={['Remetente', 'Cor/Estilo', 'Descricao']}
          rows={[
            ['Voce (Agente)', 'Bolha azul/teal, alinhada a direita', 'Mensagens que voce envia representando o que o cliente disse ou pediu.'],
            ['IA (Assistente)', 'Bolha escura, alinhada a esquerda', 'Resposta da IA com sugestao de resposta ao cliente.'],
            ['Sistema', 'Texto pequeno centralizado', 'Eventos automaticos (capability executada, transicao de etapa, etc.).'],
          ]}
        />
      </Section>

      {/* ─── 08. UI Dinamica ────────────────────────────────────────────────── */}
      <Section id="08" title="Painel de UI Dinamica">
        <p>
          Abaixo dos dados do cliente (painel esquerdo), aparece a <strong className="text-slate-100">UI Dinamica</strong> — componentes
          visuais que mudam automaticamente conforme o contexto da conversa.
        </p>

        <h4 className="text-white font-semibold mt-4">Como funciona</h4>
        <ol className="list-decimal list-inside space-y-1.5 ml-2">
          <li>A IA processa a mensagem e determina qual componente visual e relevante.</li>
          <li>O sistema consulta o <strong className="text-slate-100">UI Component Registry</strong> para encontrar o componente adequado.</li>
          <li>O componente e renderizado com os dados reais do cliente (preenchido dinamicamente).</li>
          <li>Botoes de acao no componente podem executar capabilities adicionais.</li>
        </ol>

        <Diagram title="Fluxo de Resolucao de UI">{`
  Mensagem processada
         │
         ▼
  ┌──────────────┐     ┌─────────────────────┐
  │ UI Resolver  │────>│ UI Component        │
  │ (score > 0)  │     │ Registry            │
  └──────────────┘     │                     │
                       │ Busca componente    │
                       │ por dominio,        │
                       │ produto, jornada,   │
                       │ capability          │
                       └─────────┬───────────┘
                                 │
                                 ▼
                       ┌─────────────────────┐
                       │ Componente Resolvido │
                       │ - Schema (campos)   │
                       │ - Contract (layout) │
                       │ - Data (valores)    │
                       │ - Actions (botoes)  │
                       └─────────────────────┘
        `}</Diagram>

        <h4 className="text-white font-semibold mt-4">Exemplos de UI Dinamica</h4>
        <Table
          headers={['Contexto', 'Componente Exibido', 'Conteudo']}
          rows={[
            ['Cliente identificado', 'Card de Cliente', 'Nome, CPF, segmento, produtos ativos, faturas pendentes'],
            ['Solicitacao de 2a via', 'Card de Fatura', 'Detalhes da fatura, valor, vencimento, botao "Emitir 2a Via"'],
            ['Diagnostico de rede', 'Card de Diagnostico', 'Status da conexao, velocidade, latencia, botao "Agendar Visita"'],
            ['Troca de endereco', 'Formulario de Endereco', 'Campos para novo endereco, botao "Confirmar Alteracao"'],
          ]}
        />

        <InfoBox type="tip">
          Se a UI Dinamica nao aparecer, pode ser que nenhum componente foi registrado para o contexto atual.
          Isso nao impede o atendimento — o chat continua funcionando normalmente.
        </InfoBox>
      </Section>

      {/* ─── 09. Memoria e Contexto ─────────────────────────────────────────── */}
      <Section id="09" title="Memoria e Contexto">
        <p>
          Cada sessao de atendimento acumula <strong className="text-slate-100">memoria</strong> ao longo da conversa.
          Essa memoria e visivel no painel direito (aba "Insights") e e usada pela IA para manter coerencia.
        </p>

        <h4 className="text-white font-semibold mt-4">Componentes da Memoria</h4>
        <Table
          headers={['Componente', 'Descricao', 'Exemplo']}
          rows={[
            ['Flags', 'Alertas coloridos sobre o estado da sessao ou do cliente.', 'FLAG: "Cliente insatisfeito" (vermelho), "Aguardando callback" (amarelo)'],
            ['Fatos Aprendidos (Learned Facts)', 'Informacoes que a IA extraiu da conversa.', '"motivo_contato: reclamacao velocidade", "plano_atual: FIBRA_500M"'],
            ['Preferencias', 'Preferencias do cliente detectadas pela IA.', '"canal_preferido: whatsapp", "horario_contato: manha"'],
            ['Resumo da Conversa', 'Sintese automatica do que foi discutido ate o momento.', '"Cliente ligou para reclamar de velocidade. Diagnostico realizado..."'],
            ['Jornada (Journey Map)', 'Mapa visual das etapas percorridas e a etapa atual.', 'triagem → diagnostico (ATUAL) → resolucao → encerramento'],
            ['Capabilities Executadas', 'Lista das funcionalidades acionadas pela IA durante a sessao.', 'consultar_velocidade (SUCCESS), abrir_ticket (SUCCESS)'],
          ]}
        />

        <Diagram title="Ciclo de Memoria">{`
  ┌─────────────┐     ┌──────────────┐     ┌──────────────┐
  │  Mensagem   │────>│  IA Processa │────>│  Atualiza    │
  │  do Agente  │     │  + Executa   │     │  Memoria     │
  └─────────────┘     └──────────────┘     └──────┬───────┘
                                                   │
        ┌──────────────────────────────────────────┘
        │
        ▼
  ┌──────────────────────────────────────────────┐
  │              Memoria da Sessao                │
  │                                              │
  │  Fatos: {motivo: "velocidade", plano: "500M"}│
  │  Prefs: {canal: "whatsapp"}                  │
  │  Flags: ["cliente_insatisfeito"]             │
  │  Resumo: "Cliente reclamou de velocidade..." │
  │  Jornada: triagem → [diagnostico] → ...      │
  │  Caps: [consultar_velocidade ✓]              │
  └──────────────────────────────────────────────┘
        │
        │  Proxima mensagem usa este contexto
        ▼
  ┌──────────────┐
  │  IA tem mais │
  │  contexto p/ │
  │  responder   │
  └──────────────┘
        `}</Diagram>

        <InfoBox type="info">
          A memoria e visivel para voce no painel direito, mas tambem e usada internamente pela IA.
          Quanto mais conversa acumulada, mais precisa a IA se torna nas sugestoes.
        </InfoBox>
      </Section>

      {/* ─── 10. Timeline e Notas ───────────────────────────────────────────── */}
      <Section id="10" title="Timeline e Notas">
        <h4 className="text-white font-semibold">Timeline</h4>
        <p>
          A aba <strong className="text-slate-100">Timeline</strong> no painel direito mostra um historico cronologico
          de todos os eventos da sessao — nao apenas mensagens, mas tambem execucoes de capabilities,
          transicoes de jornada e eventos de sistema.
        </p>
        <ul className="list-disc list-inside space-y-1 ml-2">
          <li>Cada evento mostra tipo, horario e duracao (quando aplicavel).</li>
          <li>Capabilities executadas mostram se foram SUCCESS ou FAILED.</li>
          <li>Transicoes de jornada mostram a etapa anterior e a nova etapa.</li>
        </ul>

        <h4 className="text-white font-semibold mt-4">Notas</h4>
        <p>
          A aba <strong className="text-slate-100">Notas</strong> permite que voce registre observacoes internas
          sobre o atendimento. Essas notas:
        </p>
        <ul className="list-disc list-inside space-y-1 ml-2">
          <li>Ficam associadas a sessao e sao persistidas no banco de dados.</li>
          <li>Sao visiveis para supervisores que consultarem a sessao.</li>
          <li>Nao sao enviadas ao cliente — sao estritamente internas.</li>
          <li>Uteis para registrar decisoes, combinados ou observacoes importantes.</li>
        </ul>

        <InfoBox type="tip">
          Use notas para registrar qualquer acordo verbal feito com o cliente,
          especialmente em atendimentos por telefone (CALL). Isso facilita o trabalho
          de qualidade e auditoria.
        </InfoBox>
      </Section>

      {/* ─── 11. SLA e Indicadores ──────────────────────────────────────────── */}
      <Section id="11" title="SLA e Indicadores">
        <p>
          O EOIW monitora o SLA (Service Level Agreement) de cada sessao em tempo real.
          O indicador aparece tanto na lista do Workspace quanto na barra da sessao ativa.
        </p>

        <Table
          headers={['Indicador', 'Cor', 'Significado', 'Acao Recomendada']}
          rows={[
            ['OK', 'Verde', 'Tempo dentro do limite do SLA.', 'Continue o atendimento normalmente.'],
            ['WARNING', 'Amarelo', 'Atingiu 80% do tempo de SLA.', 'Priorize a resolucao. Considere escalar se necessario.'],
            ['BREACH', 'Vermelho', 'SLA estourado — tempo excedeu o limite.', 'Documente o motivo. Supervisor sera notificado.'],
          ]}
        />

        <Diagram title="Calculo do SLA">{`
  SLA definido na criacao da sessao (ex: 15 minutos)

  Tempo decorrido = (agora) - (sessao.started_at)

  ┌────────────────────────────────────────────────────┐
  │  0%              80%              100%             │
  │  ├────── OK ──────┤── WARNING ──┤── BREACH ──────>  │
  │  │                │             │                  │
  │  │  Verde         │  Amarelo    │  Vermelho        │
  └────────────────────────────────────────────────────┘

  Sessoes CLOSED: SLA calculado com duracao total.
  Sessoes OPEN: SLA calculado em tempo real.
        `}</Diagram>
      </Section>

      {/* ─── 12. Encerramento ───────────────────────────────────────────────── */}
      <Section id="12" title="Encerramento e Limpeza">
        <h4 className="text-white font-semibold">Encerrando um Atendimento</h4>
        <p>Para encerrar uma sessao de atendimento:</p>
        <ol className="list-decimal list-inside space-y-1.5 ml-2">
          <li>Na sessao ativa, a IA normalmente sugere o encerramento quando identifica que o assunto foi resolvido.</li>
          <li>Voce pode enviar uma mensagem como "encerrar sessao" ou "cliente satisfeito, encerrar".</li>
          <li>A IA executara a capability de encerramento e mudara o status para CLOSED.</li>
          <li>A sessao aparecera como CLOSED na lista do Workspace.</li>
        </ol>

        <h4 className="text-white font-semibold mt-4">Limpeza de Sessoes</h4>
        <p>
          Sessoes finalizadas podem ser removidas da lista usando o botao <strong className="text-rose-300">Limpar</strong>
          no Workspace. Isso remove sessoes CLOSED com mais de um numero configurado de horas.
        </p>

        <InfoBox type="warning">
          A limpeza e irreversivel. Os dados das sessoes removidas nao podem ser recuperados.
          Use apenas quando tiver certeza de que nao precisa mais consultar o historico.
        </InfoBox>
      </Section>

      {/* ─── 13. Roles ──────────────────────────────────────────────────────── */}
      <Section id="13" title="Roles e Permissoes">
        <p>O EOIW possui tres niveis de acesso:</p>

        <Table
          headers={['Role', 'Acesso', 'Descricao']}
          rows={[
            ['CALL_CENTER_AGENT', 'Workspace + Sessao Ativa + Manual', 'Role padrao do atendente. Ve apenas seus proprios atendimentos.'],
            ['SUPERVISOR', 'Tudo do Agent + Supervisao (Fila + Qualidade)', 'Ve todos os atendimentos da equipe. Pode monitorar filas e qualidade.'],
            ['ADMIN', 'Tudo do Supervisor + configuracoes avancadas', 'Acesso total. Pode gerenciar usuarios, configuracoes e parametros do sistema.'],
          ]}
        />

        <Diagram title="Hierarquia de Permissoes">{`
  ┌─────────────────────────────────────┐
  │              ADMIN                  │
  │  Tudo + configuracoes              │
  │  ┌───────────────────────────────┐  │
  │  │         SUPERVISOR            │  │
  │  │  Fila + Qualidade             │  │
  │  │  ┌─────────────────────────┐  │  │
  │  │  │   CALL_CENTER_AGENT    │  │  │
  │  │  │   Workspace + Sessao   │  │  │
  │  │  │   + Manual             │  │  │
  │  │  └─────────────────────────┘  │  │
  │  └───────────────────────────────┘  │
  └─────────────────────────────────────┘
        `}</Diagram>
      </Section>

      {/* ─── 14. Supervisao ─────────────────────────────────────────────────── */}
      <Section id="14" title="Supervisao e Qualidade">
        <p>
          As funcionalidades de supervisao sao acessiveis apenas para as roles <strong className="text-slate-100">SUPERVISOR</strong> e <strong className="text-slate-100">ADMIN</strong>.
        </p>

        <h4 className="text-white font-semibold mt-4">Fila de Atendimento</h4>
        <ul className="list-disc list-inside space-y-1 ml-2">
          <li>Visao geral de <strong className="text-slate-100">todas as sessoes ativas</strong> de todos os atendentes.</li>
          <li>Filtros por canal, status, produto e agente.</li>
          <li>Indicadores de SLA em tempo real por sessao.</li>
          <li>Capacidade de identificar rapidamente sessoes em BREACH.</li>
        </ul>

        <h4 className="text-white font-semibold mt-4">Qualidade</h4>
        <ul className="list-disc list-inside space-y-1 ml-2">
          <li>Metricas de atendimento por agente.</li>
          <li>Tempo medio de resolucao.</li>
          <li>Taxa de SLA cumprido vs. estourado.</li>
          <li>Revisao de sessoes finalizadas para avaliacao de qualidade.</li>
        </ul>
      </Section>

      {/* ─── 15. Troubleshooting ────────────────────────────────────────────── */}
      <Section id="15" title="Troubleshooting">
        <Table
          headers={['Problema', 'Causa Provavel', 'Solucao']}
          rows={[
            ['Login falha com "Login failed"', 'Credenciais incorretas ou usuario nao cadastrado.', 'Verifique email/senha. Contate o admin se persistir.'],
            ['Sessoes nao carregam', 'Backend indisponivel ou erro de rede.', 'Verifique sua conexao. Tente recarregar a pagina (F5).'],
            ['Chat nao responde ao enviar mensagem', 'MCP session nao inicializada ou MCP App indisponivel.', 'Recarregue a pagina. Se persistir, crie nova sessao.'],
            ['UI Dinamica nao aparece', 'Nenhum componente registrado para o contexto ou UI resolver score = 0.', 'Normal em alguns contextos. O chat continua funcionando.'],
            ['SLA mostra BREACH imediatamente', 'SLA configurado com tempo muito baixo (ex: 1 minuto).', 'Crie nova sessao com SLA adequado ao tipo de atendimento.'],
            ['Redirecionado para login inesperadamente', 'Token expirou (mais de 60min inativo) ou cookie apagado.', 'Faca login novamente. E um mecanismo de seguranca normal.'],
            ['Painel de memoria vazio', 'Primeira mensagem ainda nao foi enviada ou endpoint de memoria indisponivel.', 'Envie pelo menos uma mensagem para iniciar a memoria.'],
            ['Notas nao salvam', 'Erro de comunicacao com o backend.', 'Copie o texto da nota, recarregue e tente novamente.'],
          ]}
        />

        <InfoBox type="info">
          Para problemas nao listados aqui, contate o suporte tecnico ou seu supervisor.
          Informe o ID da sessao (visivel na barra superior) para facilitar a investigacao.
        </InfoBox>
      </Section>

      {/* Footer */}
      <div className="rounded-2xl border border-border bg-surface-raised p-5 shadow-soft text-center">
        <p className="text-xs text-muted">
          EOIW — Eng Operational Intelligence Workspace &bull; Manual do Atendente &bull; v1.0
        </p>
      </div>
    </section>
  );
}
