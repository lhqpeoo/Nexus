import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server, Widget, HeaderButton;
before(async () => {
  server = await createServer({ configFile: false, envDir: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false }, esbuild: { jsx: 'automatic' }, plugins: [{
    name: 'buyer-chat-render-fixtures', enforce: 'pre',
    resolveId(source) {
      if (/\/context\/AuthContext(?:\.tsx)?$/.test(source)) return '\0restore-auth';
      if (/\/context\/ChatContext(?:\.tsx)?$/.test(source)) return '\0restore-chat';
    },
    load(id) {
      if (id === '\0restore-auth') return 'export const useAuth = () => globalThis.restoreChatAuth';
      if (id === '\0restore-chat') return 'export const useChat = () => globalThis.restoreChatState';
    },
  }] });
  ({ ShopeeChatWidget: Widget } = await server.ssrLoadModule('/src/features/chat/components/ShopeeChatWidget.tsx'));
  ({ HeaderChatButton: HeaderButton } = await server.ssrLoadModule('/src/features/chat/components/HeaderChatButton.tsx'));
});
after(async () => { await server?.close(); delete globalThis.restoreChatAuth; delete globalThis.restoreChatState; });
function fixture(overrides = {}, roles = ['BUYER']) {
  globalThis.restoreChatAuth = { session: { user: { id: 'buyer-fixture', roles } } };
  globalThis.restoreChatState = { canUseBuyerAi: true, isOpen: true, isExpanded: false, activeTab: 'CHAT', conversations: [], messages: [],
    activeConversation: null, activeConversationId: null, activeContext: null, unreadSummary: { totalUnread: 3, buyerUnread: 3 },
    peerTyping: {}, sellerFaqs: [], searchQuery: '', filterMode: 'ALL', wsConnected: true, ...overrides };
}
test('Buyer can see Seller messaging and AI as distinct tabs, with real chat status and unread badge', () => {
  fixture();
  const html = renderToStaticMarkup(createElement(Widget));
  assert.match(html, /Nhắn người bán \(3\)/); assert.match(html, /✦ Trợ lý AI/);
  assert.match(html, /Trực tuyến/); assert.match(html, /Chưa có cuộc trò chuyện/);
  assert.doesNotMatch(html, /Bạn đang tìm món gì/);
  assert.match(renderToStaticMarkup(createElement(HeaderButton)), /Tin nhắn, 3 tin nhắn chưa đọc/);
});
test('AI tab keeps the assistant panel separate from Seller conversation contents', () => {
  fixture({ activeTab: 'AI_ASSISTANT' });
  const html = renderToStaticMarkup(createElement(Widget));
  assert.match(html, /Nhắn người bán/); assert.match(html, /Bạn đang tìm món gì/);
  assert.doesNotMatch(html, /Chưa có cuộc trò chuyện/); assert.doesNotMatch(html, /Trực tuyến/);
});
test('Seller retains its existing chat and FAQ controls without the Buyer AI tabs', () => {
  fixture({ canUseBuyerAi: false }, ['SELLER']);
  const html = renderToStaticMarkup(createElement(Widget));
  assert.match(html, /FAQ/); assert.match(html, /Chưa có cuộc trò chuyện/);
  assert.doesNotMatch(html, /role="tablist"/); assert.doesNotMatch(html, /Trợ lý AI/);
});
