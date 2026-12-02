import type { OpenConversationPayload } from '../types/chat-types';

export function triggerOpenChat(payload?: OpenConversationPayload): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<OpenConversationPayload | undefined>('nexus:open-chat', {
      detail: payload,
    }),
  );
}
