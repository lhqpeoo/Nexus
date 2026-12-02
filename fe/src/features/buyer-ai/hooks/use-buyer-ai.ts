import { useCallback, useEffect, useRef, useState } from 'react';
import { buyerAiService } from '../services/buyer-ai-service';
import type { AiInput, AiMessage } from '../types/buyer-ai-types';

export function useBuyerAi(userId: string | undefined, active: boolean) {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [available, setAvailable] = useState<boolean>();
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState('');
  const [statusRevision, setStatusRevision] = useState(0);
  const [cartResults, setCartResults] = useState<Record<string, number>>({});
  const pending = useRef<AiInput | undefined>(undefined);
  const controller = useRef<AbortController | undefined>(undefined);
  const locked = useRef(false);
  const generation = useRef(0);
  const owner = useRef(userId);
  owner.current = userId;

  const reset = useCallback(() => {
    generation.current++;
    controller.current?.abort(); locked.current = false; pending.current = undefined;
    setMessages([]); setDraft(''); setError(''); setBusy(false); setCartResults({});
  }, []);
  useEffect(() => {
    reset(); setAvailable(undefined); setStatusError('');
    return () => { generation.current++; controller.current?.abort(); };
  }, [userId, reset]);

  useEffect(() => {
    if (!active || !userId) return;
    const check = new AbortController();
    setChecking(true); setStatusError('');
    void buyerAiService.status(check.signal).then(value => {
      if (!check.signal.aborted) setAvailable(value);
    }).catch(failure => {
      if (!check.signal.aborted) setStatusError(failure instanceof Error ? failure.message : 'Không kiểm tra được trạng thái trợ lý AI.');
    }).finally(() => { if (!check.signal.aborted) setChecking(false); });
    return () => check.abort();
  }, [active, userId, statusRevision]);

  const run = async (input: AiInput) => {
    if (locked.current || !userId || available !== true) return;
    locked.current = true; setBusy(true); setError('');
    pending.current = input;
    const identity = userId, current = ++generation.current;
    const abort = new AbortController(); controller.current = abort;
    const bounded = AbortSignal.any([abort.signal, AbortSignal.timeout(60000)]);
    try {
      const result = await buyerAiService.send(input, bounded);
      if (owner.current !== identity || generation.current !== current || abort.signal.aborted) return;
      setMessages(items => [...items, { id: crypto.randomUUID(), role: 'assistant', text: result.answer, products: result.products, auctions: result.auctions, actions: result.actions }]);
      pending.current = undefined;
    } catch (failure) {
      if (owner.current === identity && generation.current === current && !abort.signal.aborted) {
        setError(bounded.aborted ? 'AI phản hồi quá lâu. Bạn có thể thử lại.' : failure instanceof Error ? failure.message : 'Chưa nhận được phản hồi AI. Bạn có thể thử lại.');
      }
    } finally {
      if (generation.current === current) { locked.current = false; setBusy(false); }
    }
  };
  const send = (text = draft) => {
    const message = text.trim();
    if (!message || message.length > 1200 || locked.current || available !== true) return;
    const base = pending.current ? messages.slice(0, -1) : messages;
    const history = base.slice(-6).map(({ role, text }) => ({ role, text: text.slice(0, 600) }));
    const productIds = [...new Set(base.flatMap(item => item.products ?? []).map(p => p.productId).reverse())].slice(0, 4).reverse();
    const auctionIds = [...new Set(base.flatMap(item => item.auctions ?? []).map(a => a.auctionId).reverse())].slice(0, 4).reverse();
    setMessages([...base, { id: crypto.randomUUID(), role: 'user', text: message }]); setDraft('');
    void run({ message, history, context: { productIds, auctionIds } });
  };
  const stop = () => {
    generation.current++; controller.current?.abort(); locked.current = false;
    setBusy(false); setError('Đã dừng phản hồi. Bạn có thể thử lại hoặc gửi câu hỏi khác.');
  };
  return { messages, draft, setDraft, available, checking, busy, error, statusError, send,
    cartResults, markCartResult: (key: string, quantity: number) => {
      if (userId && owner.current === userId) setCartResults(results => ({ ...results, [key]: quantity }));
    },
    retry: () => { if (pending.current) void run(pending.current); },
    checkStatus: () => setStatusRevision(v => v + 1), reset, stop };
}
export type BuyerAiState = ReturnType<typeof useBuyerAi>;
