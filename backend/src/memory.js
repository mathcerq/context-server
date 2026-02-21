// ─── Memory Layer Module ─────────────────────────────────────────────────────
// Provides structured memory persistence for MCP sessions:
// - Conversational Memory (per-turn records with metadata)
// - Journey State Memory (stage transitions and capability results)
// - Operational Event Memory (unified audit log)
// - Customer Memory (cross-session learned facts, preferences, risk flags)
// - LLM Context Pack builder (compact context injected into system prompt)

export function createMemoryModule(pool) {

  // ─── Auto-create memory tables ───────────────────────────────────────────────
  async function ensureTables() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS memory_conversational (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        session_id UUID NOT NULL REFERENCES mcp_sessions(id) ON DELETE CASCADE,
        turn_index INTEGER NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('user','assistant','system')),
        content TEXT NOT NULL,
        intent TEXT,
        confidence REAL,
        capabilities_used TEXT[],
        journey_stage TEXT,
        is_summarized BOOLEAN DEFAULT false,
        summary TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_mem_conv_session ON memory_conversational(session_id, turn_index);

      CREATE TABLE IF NOT EXISTS memory_journey_state (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        session_id UUID NOT NULL REFERENCES mcp_sessions(id) ON DELETE CASCADE,
        journey_id UUID,
        journey_name TEXT,
        stage_key TEXT NOT NULL,
        stage_name TEXT,
        stage_type TEXT,
        capabilities_executed JSONB DEFAULT '[]',
        transition_from TEXT,
        transition_reason TEXT,
        context_snapshot JSONB DEFAULT '{}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_mem_journey_session ON memory_journey_state(session_id, created_at);

      CREATE TABLE IF NOT EXISTS memory_operational_events (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        session_id UUID NOT NULL REFERENCES mcp_sessions(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL,
        event_data JSONB NOT NULL DEFAULT '{}',
        actor TEXT DEFAULT 'system',
        duration_ms INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_mem_ops_session ON memory_operational_events(session_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_mem_ops_type ON memory_operational_events(event_type);

      CREATE TABLE IF NOT EXISTS memory_customer (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        customer_cpf TEXT NOT NULL,
        memory_type TEXT NOT NULL CHECK (memory_type IN ('learned_fact','preference','risk_flag','interaction_note')),
        key TEXT NOT NULL,
        value JSONB NOT NULL,
        source_session_id UUID REFERENCES mcp_sessions(id),
        confidence REAL DEFAULT 1.0,
        expires_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_mem_customer_key ON memory_customer(customer_cpf, memory_type, key);
      CREATE INDEX IF NOT EXISTS idx_mem_customer_cpf ON memory_customer(customer_cpf);
    `).catch(e => console.error('Memory tables auto-create:', e.message));
  }

  // ─── Load Memory ─────────────────────────────────────────────────────────────
  async function loadMemory(sessionId, customerCpf) {
    const [convResult, journeyResult, customerResult] = await Promise.all([
      // Recent conversational turns (last 10 non-summarized)
      pool.query(
        `SELECT * FROM memory_conversational WHERE session_id = $1 ORDER BY turn_index DESC LIMIT 20`,
        [sessionId]
      ),
      // Journey state history
      pool.query(
        `SELECT * FROM memory_journey_state WHERE session_id = $1 ORDER BY created_at ASC`,
        [sessionId]
      ),
      // Customer memory (if CPF known)
      customerCpf
        ? pool.query(
            `SELECT * FROM memory_customer WHERE customer_cpf = $1 AND (expires_at IS NULL OR expires_at > NOW()) ORDER BY memory_type, key`,
            [customerCpf]
          )
        : Promise.resolve({ rows: [] })
    ]);

    const allTurns = convResult.rows.reverse();
    const summarized = allTurns.filter(t => t.is_summarized && t.summary);
    const recentTurns = allTurns.filter(t => !t.is_summarized).slice(-10);
    const latestSummary = summarized.length > 0 ? summarized[summarized.length - 1].summary : null;

    const journeyStates = journeyResult.rows;
    const lastJourneyState = journeyStates.length > 0 ? journeyStates[journeyStates.length - 1] : null;

    const customerRows = customerResult.rows;
    const learnedFacts = {};
    const preferences = {};
    const riskFlags = {};
    const interactionNotes = [];

    for (const row of customerRows) {
      switch (row.memory_type) {
        case 'learned_fact': learnedFacts[row.key] = row.value; break;
        case 'preference': preferences[row.key] = row.value; break;
        case 'risk_flag': riskFlags[row.key] = row.value; break;
        case 'interaction_note': interactionNotes.push({ key: row.key, ...row.value }); break;
      }
    }

    return {
      conversational: {
        recentTurns,
        summary: latestSummary,
        turnCount: allTurns.length
      },
      journeyState: {
        currentStage: lastJourneyState?.stage_key || null,
        currentStageName: lastJourneyState?.stage_name || null,
        stagesVisited: journeyStates.map(s => ({
          stageKey: s.stage_key,
          stageName: s.stage_name,
          stageType: s.stage_type,
          capabilities: s.capabilities_executed,
          transitionFrom: s.transition_from,
          timestamp: s.created_at
        })),
        lastCapabilities: lastJourneyState?.capabilities_executed || []
      },
      customer: {
        learnedFacts,
        preferences,
        riskFlags,
        interactionNotes
      }
    };
  }

  // ─── Build LLM Context Pack ──────────────────────────────────────────────────
  function buildContextPack(memory, app, customerData) {
    const sections = [];

    // Customer context from operational data
    if (customerData && !customerData.notFound) {
      const c = customerData.customer;
      const lines = [`## Contexto do Cliente`];
      if (c) {
        lines.push(`- Nome: ${c.full_name || c.name} | Segmento: ${c.segment || 'N/A'} | Risco: ${c.risk_level || 'N/A'}`);
      }

      const activeProducts = (customerData.tickets || [])
        .filter(t => t.status === 'OPEN' || t.status === 'ABERTO' || t.status === 'EM_ANDAMENTO');
      if (activeProducts.length > 0) {
        lines.push(`- Tickets abertos: ${activeProducts.length}`);
      }

      const pendingInvoices = (customerData.invoices || [])
        .filter(i => i.status === 'PENDENTE' || i.status === 'ATRASADA');
      if (pendingInvoices.length > 0) {
        lines.push(`- Faturas pendentes/atrasadas: ${pendingInvoices.length}`);
      }

      sections.push(lines.join('\n'));
    }

    // Customer memory (cross-session learned facts)
    const { learnedFacts, preferences, riskFlags } = memory.customer;
    if (Object.keys(learnedFacts).length > 0 || Object.keys(preferences).length > 0 || Object.keys(riskFlags).length > 0) {
      const lines = [`## Memória do Cliente`];

      if (Object.keys(learnedFacts).length > 0) {
        const facts = Object.entries(learnedFacts).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`);
        lines.push(`- Fatos conhecidos: ${facts.join('; ')}`);
      }

      if (Object.keys(preferences).length > 0) {
        const prefs = Object.entries(preferences).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`);
        lines.push(`- Preferências: ${prefs.join('; ')}`);
      }

      if (Object.keys(riskFlags).length > 0) {
        const flags = Object.entries(riskFlags).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`);
        lines.push(`- Alertas: ${flags.join('; ')}`);
      }

      sections.push(lines.join('\n'));
    }

    // Journey state
    if (memory.journeyState.currentStage) {
      const lines = [`## Estado da Jornada`];
      lines.push(`- Estágio atual: ${memory.journeyState.currentStage} (${memory.journeyState.currentStageName || ''})`);
      if (memory.journeyState.stagesVisited.length > 1) {
        const path = memory.journeyState.stagesVisited.map(s => s.stageKey).join(' → ');
        lines.push(`- Caminho: ${path}`);
      }
      sections.push(lines.join('\n'));
    }

    // Conversation summary
    if (memory.conversational.summary) {
      sections.push(`## Resumo da Conversa\n${memory.conversational.summary}`);
    } else if (memory.conversational.turnCount > 0) {
      sections.push(`## Conversa\n- ${memory.conversational.turnCount} turnos até agora.`);
    }

    if (sections.length === 0) return '';
    return '\n\n---\n' + sections.join('\n\n');
  }

  // ─── Save Conversational Memory ──────────────────────────────────────────────
  async function saveConversationalMemory(sessionId, turn) {
    await pool.query(
      `INSERT INTO memory_conversational (session_id, turn_index, role, content, intent, confidence, capabilities_used, journey_stage)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        sessionId,
        turn.turnIndex,
        turn.role,
        turn.content,
        turn.intent || null,
        turn.confidence || null,
        turn.capabilitiesUsed || null,
        turn.journeyStage || null
      ]
    );
  }

  // ─── Save Journey State ──────────────────────────────────────────────────────
  async function saveJourneyState(sessionId, journeyResult, capabilities, previousStage) {
    if (!journeyResult?.stage) return;

    const capabilitiesExecuted = capabilities.map(c => ({
      capabilityKey: c.capabilityKey,
      status: c.status,
      duration_ms: c.duration_ms
    }));

    await pool.query(
      `INSERT INTO memory_journey_state (session_id, journey_id, journey_name, stage_key, stage_name, stage_type, capabilities_executed, transition_from)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        sessionId,
        journeyResult.journey?.id || null,
        journeyResult.journey?.name || null,
        journeyResult.stage.stageKey,
        journeyResult.stage.stageName || null,
        journeyResult.stage.stageType || null,
        JSON.stringify(capabilitiesExecuted),
        previousStage || null
      ]
    );
  }

  // ─── Log Operational Event ───────────────────────────────────────────────────
  async function logOperationalEvent(sessionId, eventType, eventData, durationMs) {
    await pool.query(
      `INSERT INTO memory_operational_events (session_id, event_type, event_data, duration_ms)
       VALUES ($1, $2, $3, $4)`,
      [sessionId, eventType, JSON.stringify(eventData || {}), durationMs || null]
    );
  }

  // ─── Update Customer Memory ──────────────────────────────────────────────────
  async function updateCustomerMemory(customerCpf, sessionId, intentResult, capabilities) {
    if (!customerCpf) return;

    const upserts = [];

    // Track intent patterns
    if (intentResult?.intent && intentResult.intent !== 'greeting') {
      upserts.push({
        memoryType: 'interaction_note',
        key: `last_intent_${new Date().toISOString().slice(0, 10)}`,
        value: { intent: intentResult.intent, confidence: intentResult.confidence, timestamp: new Date().toISOString() }
      });
    }

    // Track product mentions
    if (intentResult?.product) {
      upserts.push({
        memoryType: 'learned_fact',
        key: 'last_product_mentioned',
        value: { product: intentResult.product, timestamp: new Date().toISOString() }
      });
    }

    // Extract facts from capability outputs
    for (const cap of capabilities) {
      if (cap.status !== 'SUCCEEDED' || !cap.output) continue;

      // If capability returned customer-related data, extract key facts
      const output = cap.output;

      if (output.riskLevel || output.risk_level) {
        upserts.push({
          memoryType: 'risk_flag',
          key: 'current_risk_level',
          value: { level: output.riskLevel || output.risk_level, source: cap.capabilityKey, timestamp: new Date().toISOString() }
        });
      }

      if (output.segment) {
        upserts.push({
          memoryType: 'learned_fact',
          key: 'customer_segment',
          value: { segment: output.segment, source: cap.capabilityKey }
        });
      }

      if (output.churnScore !== undefined || output.churn_score !== undefined) {
        const score = output.churnScore ?? output.churn_score;
        if (score > 0.7) {
          upserts.push({
            memoryType: 'risk_flag',
            key: 'high_churn_risk',
            value: { score, source: cap.capabilityKey, timestamp: new Date().toISOString() }
          });
        }
      }
    }

    // Track repeated intents as risk flags
    try {
      const recentIntents = await pool.query(
        `SELECT intent, COUNT(*)::int as cnt FROM memory_conversational
         WHERE session_id IN (SELECT id FROM mcp_sessions WHERE customer_cpf = $1)
         AND role = 'user' AND intent IS NOT NULL AND intent != 'greeting'
         AND created_at > NOW() - INTERVAL '7 days'
         GROUP BY intent HAVING COUNT(*) >= 3`,
        [customerCpf]
      );
      for (const row of recentIntents.rows) {
        upserts.push({
          memoryType: 'risk_flag',
          key: `repeated_intent_${row.intent}`,
          value: { intent: row.intent, count: row.cnt, period: '7d', timestamp: new Date().toISOString() }
        });
      }
    } catch {} // Non-critical

    // Execute upserts
    for (const u of upserts) {
      try {
        await pool.query(
          `INSERT INTO memory_customer (customer_cpf, memory_type, key, value, source_session_id)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (customer_cpf, memory_type, key)
           DO UPDATE SET value = $4, source_session_id = $5, updated_at = NOW()`,
          [customerCpf, u.memoryType, u.key, JSON.stringify(u.value), sessionId]
        );
      } catch {} // Non-critical, don't block the response
    }
  }

  // ─── Summarize Older Turns ───────────────────────────────────────────────────
  async function summarizeOlderTurns(sessionId, callLLMFn) {
    const countResult = await pool.query(
      `SELECT COUNT(*)::int as cnt FROM memory_conversational WHERE session_id = $1 AND is_summarized = false`,
      [sessionId]
    );
    const total = countResult.rows[0]?.cnt || 0;
    if (total <= 15) return; // Not enough turns to summarize

    // Get the oldest turns that aren't summarized (keep last 10 unsummarized)
    const toSummarize = await pool.query(
      `SELECT * FROM memory_conversational WHERE session_id = $1 AND is_summarized = false
       ORDER BY turn_index ASC LIMIT $2`,
      [sessionId, total - 10]
    );

    if (toSummarize.rows.length < 5) return;

    const turnsText = toSummarize.rows.map(t => `${t.role}: ${t.content}`).join('\n');

    try {
      const summaryResult = await callLLMFn([
        {
          role: 'system',
          content: `Resuma esta conversa de atendimento ao cliente em 2-3 frases em português. Capture os pontos principais: motivo do contato, ações tomadas, e status atual. Retorne JSON: { "summary": "string" }`
        },
        { role: 'user', content: turnsText }
      ]);

      if (summaryResult?.summary) {
        const lastTurnId = toSummarize.rows[toSummarize.rows.length - 1].id;
        await pool.query(
          `UPDATE memory_conversational SET is_summarized = true WHERE session_id = $1 AND turn_index <= $2`,
          [sessionId, toSummarize.rows[toSummarize.rows.length - 1].turn_index]
        );
        await pool.query(
          `UPDATE memory_conversational SET summary = $2 WHERE id = $1`,
          [lastTurnId, summaryResult.summary]
        );
      }
    } catch {} // Non-critical
  }

  // ─── Get Session Memory (API) ────────────────────────────────────────────────
  async function getSessionMemory(sessionId) {
    const [conv, journey, ops] = await Promise.all([
      pool.query(`SELECT * FROM memory_conversational WHERE session_id = $1 ORDER BY turn_index ASC`, [sessionId]),
      pool.query(`SELECT * FROM memory_journey_state WHERE session_id = $1 ORDER BY created_at ASC`, [sessionId]),
      pool.query(`SELECT * FROM memory_operational_events WHERE session_id = $1 ORDER BY created_at ASC LIMIT 200`, [sessionId])
    ]);

    // Get customer CPF from session to load customer memory
    const sessionResult = await pool.query(`SELECT customer_cpf FROM mcp_sessions WHERE id = $1`, [sessionId]);
    const cpf = sessionResult.rows[0]?.customer_cpf;

    let customerMemory = { learnedFacts: {}, preferences: {}, riskFlags: {}, interactionNotes: [] };
    if (cpf) {
      const custResult = await pool.query(
        `SELECT * FROM memory_customer WHERE customer_cpf = $1 AND (expires_at IS NULL OR expires_at > NOW())`,
        [cpf]
      );
      for (const row of custResult.rows) {
        switch (row.memory_type) {
          case 'learned_fact': customerMemory.learnedFacts[row.key] = row.value; break;
          case 'preference': customerMemory.preferences[row.key] = row.value; break;
          case 'risk_flag': customerMemory.riskFlags[row.key] = row.value; break;
          case 'interaction_note': customerMemory.interactionNotes.push({ key: row.key, ...row.value }); break;
        }
      }
    }

    return {
      conversational: conv.rows,
      journeyState: journey.rows,
      operationalEvents: ops.rows,
      customerMemory
    };
  }

  // ─── Get Customer Memory (API) ───────────────────────────────────────────────
  async function getCustomerMemory(cpf) {
    const [memResult, sessionResult] = await Promise.all([
      pool.query(
        `SELECT * FROM memory_customer WHERE customer_cpf = $1 AND (expires_at IS NULL OR expires_at > NOW()) ORDER BY memory_type, key`,
        [cpf]
      ),
      pool.query(
        `SELECT COUNT(*)::int as session_count, MAX(updated_at) as last_interaction FROM mcp_sessions WHERE customer_cpf = $1`,
        [cpf]
      )
    ]);

    const result = { learnedFacts: {}, preferences: {}, riskFlags: {}, interactionNotes: [], sessionCount: 0, lastInteraction: null };

    for (const row of memResult.rows) {
      switch (row.memory_type) {
        case 'learned_fact': result.learnedFacts[row.key] = row.value; break;
        case 'preference': result.preferences[row.key] = row.value; break;
        case 'risk_flag': result.riskFlags[row.key] = row.value; break;
        case 'interaction_note': result.interactionNotes.push({ key: row.key, ...row.value, updatedAt: row.updated_at }); break;
      }
    }

    result.sessionCount = sessionResult.rows[0]?.session_count || 0;
    result.lastInteraction = sessionResult.rows[0]?.last_interaction || null;

    return result;
  }

  return {
    ensureTables,
    loadMemory,
    buildContextPack,
    saveConversationalMemory,
    saveJourneyState,
    logOperationalEvent,
    updateCustomerMemory,
    summarizeOlderTurns,
    getSessionMemory,
    getCustomerMemory
  };
}
