'use client';

import { useState, useCallback } from 'react';
import { linkMcpSession, sendMcpMessage, executeMcpAction, getMcpSessionState } from '@/lib/api';
import type { V2UIBlock, V2JourneyState, V2Response, V2Event, V2UIAction, ChatMessage } from '@/lib/types';

interface McpSessionState {
  mcpSessionId: string | null;
  mcpAppId: string | null;
  uiBlock: V2UIBlock | null;
  journeyState: V2JourneyState | null;
  chatMessages: ChatMessage[];
  events: V2Event[];
  debugInfo: V2Response['debug'] | null;
  sending: boolean;
  error: string | null;
}

export function useMcpSession() {
  const [state, setState] = useState<McpSessionState>({
    mcpSessionId: null,
    mcpAppId: null,
    uiBlock: null,
    journeyState: null,
    chatMessages: [],
    events: [],
    debugInfo: null,
    sending: false,
    error: null,
  });

  const initSession = useCallback(async (eoiwSessionId: string, existingMcpSessionId?: string | null, existingMcpAppId?: string | null) => {
    try {
      let mcpSessionId = existingMcpSessionId || null;
      let mcpAppId = existingMcpAppId || null;

      if (!mcpSessionId) {
        const link = await linkMcpSession(eoiwSessionId);
        mcpSessionId = link.mcp_session_id;
        mcpAppId = link.mcp_app_id;
      }

      setState(prev => ({ ...prev, mcpSessionId, mcpAppId, error: null }));

      // Load existing state if session was already active
      if (mcpSessionId && mcpAppId) {
        try {
          const s = await getMcpSessionState(mcpAppId, mcpSessionId);
          // Ignore cached GenericFallbackPanel — it means the resolver
          // couldn't find a match at the time. A new message will re-resolve.
          const lastUI = s.last_ui;
          const validUI = lastUI && lastUI.component !== 'GenericFallbackPanel' ? lastUI : null;
          setState(prev => ({
            ...prev,
            events: s.events || [],
            uiBlock: validUI,
            journeyState: s.journey_state || null,
          }));
        } catch { /* fresh session, no state yet */ }
      }

      return { mcpSessionId, mcpAppId };
    } catch (err) {
      setState(prev => ({ ...prev, error: (err as Error).message }));
      return null;
    }
  }, []);

  const sendMessage = useCallback(async (text: string, customerCpf?: string) => {
    if (!state.mcpSessionId || !state.mcpAppId || state.sending) return;

    setState(prev => ({
      ...prev,
      sending: true,
      error: null,
      chatMessages: [...prev.chatMessages, { role: 'user', content: text }],
    }));

    try {
      const response: V2Response = await sendMcpMessage(state.mcpAppId, state.mcpSessionId, {
        message: text,
        customerCpf,
      });

      setState(prev => ({
        ...prev,
        sending: false,
        uiBlock: response.ui || prev.uiBlock,
        journeyState: response.journey_state || prev.journeyState,
        debugInfo: response.debug || prev.debugInfo,
        chatMessages: [...prev.chatMessages, {
          role: 'assistant',
          content: response.chat_message,
          meta: {
            intent: response.debug?.intent || undefined,
            capabilities: response.debug?.capabilities_executed?.map(k => ({ key: k, status: 'SUCCEEDED' })),
          },
        }],
      }));

      // Refresh events
      try {
        const s = await getMcpSessionState(state.mcpAppId!, state.mcpSessionId!);
        setState(prev => ({ ...prev, events: s.events || [] }));
      } catch { /* non-critical */ }
    } catch (err) {
      setState(prev => ({
        ...prev,
        sending: false,
        error: (err as Error).message,
        chatMessages: [...prev.chatMessages, { role: 'system', content: `Erro: ${(err as Error).message}` }],
      }));
    }
  }, [state.mcpSessionId, state.mcpAppId, state.sending]);

  const executeAction = useCallback(async (action: V2UIAction) => {
    if (!state.mcpSessionId || !state.mcpAppId || state.sending) return;

    setState(prev => ({ ...prev, sending: true, error: null }));

    try {
      const response: V2Response = await executeMcpAction(state.mcpAppId, state.mcpSessionId, action.action_key);

      setState(prev => ({
        ...prev,
        sending: false,
        uiBlock: response.ui || prev.uiBlock,
        journeyState: response.journey_state || prev.journeyState,
        debugInfo: response.debug || prev.debugInfo,
        chatMessages: [...prev.chatMessages, { role: 'system', content: response.chat_message }],
      }));

      // Refresh events
      try {
        const s = await getMcpSessionState(state.mcpAppId!, state.mcpSessionId!);
        setState(prev => ({ ...prev, events: s.events || [] }));
      } catch { /* non-critical */ }
    } catch (err) {
      setState(prev => ({
        ...prev,
        sending: false,
        error: (err as Error).message,
        chatMessages: [...prev.chatMessages, { role: 'system', content: `Erro na ação: ${(err as Error).message}` }],
      }));
    }
  }, [state.mcpSessionId, state.mcpAppId, state.sending]);

  return {
    ...state,
    initSession,
    sendMessage,
    executeAction,
  };
}
