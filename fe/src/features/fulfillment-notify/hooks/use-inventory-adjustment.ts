import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/api-client';
import { sellerInventoryService } from '../services/seller-inventory-service';
import { validateInventoryAdjustment, type InventoryAction, type InventoryItem } from '../types/seller-inventory-types';
export function useInventoryAdjustment(item: InventoryItem, onSaved: () => void) {
  const [action, setAction] = useState<InventoryAction>('INBOUND'), [quantity, setQuantity] = useState(''), [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [stale, setStale] = useState(false);
  const locked = useRef(false), request = useRef<{ serialized: string; key: string } | undefined>(undefined), controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function submit() {
    if (locked.current || stale) return;
    const message = validateInventoryAdjustment(action, quantity, reason, item);
    if (message) { setError(message); return; }
    const payload = { action, quantity: Number(quantity), reason: reason.trim(), expectedVersion: item.version };
    const serialized = JSON.stringify(payload);
    if (request.current?.serialized !== serialized) request.current = { serialized, key: crypto.randomUUID() };
    locked.current = true; setBusy(true); setError('');
    const abort = new AbortController(); controller.current = abort;
    try { await sellerInventoryService.adjust(item.inventoryId, payload, request.current.key, abort.signal); if (!abort.signal.aborted) onSaved(); }
    catch (e) {
      if (!abort.signal.aborted) { setError(e instanceof Error ? e.message : 'Không lưu được thay đổi. Vui lòng thử lại.');
        if (e instanceof ApiError && ['INVENTORY_CHANGED', 'IDEMPOTENCY_CONFLICT', 'INVENTORY_INACTIVE', 'INVENTORY_NOT_FOUND'].includes(e.code)) setStale(true); }
    } finally { locked.current = false; if (!abort.signal.aborted) setBusy(false); }
  }
  return { action, setAction, quantity, setQuantity, reason, setReason, busy, error, stale, submit };
}
