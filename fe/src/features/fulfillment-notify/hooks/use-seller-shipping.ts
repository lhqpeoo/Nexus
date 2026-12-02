import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import { shippingService, type EligibleShippingOrder, type Shipment, type ShipmentStatus } from '../../../services/shipping.service';
import { labels, transitions, money, dateTime, errorMessage, normalizeSearchText, isDefinitiveShippingError, type GhnStagingStatus, type PendingOperation } from '../types/shipping-presentation';

export function useSellerShipping(initialTracking: string | undefined, onClearTarget: () => void) {
  const [shipments, setShipments] = useState<Shipment[]>([]), [eligibleOrders, setEligibleOrders] = useState<EligibleShippingOrder[]>([]);
  const [selectedId, setSelectedId] = useState(''), [detail, setDetail] = useState<Shipment | null>(null);
  const [search, setSearch] = useState(''), [carrierFilter, setCarrierFilter] = useState<'ALL' | 'GHN' | 'GHTK'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ShipmentStatus>('ALL');
  const [loading, setLoading] = useState(true), [loadFailed, setLoadFailed] = useState(false), [detailLoading, setDetailLoading] = useState(false);
  const [busyKey, setBusyKey] = useState(''), [error, setError] = useState(''), [errorCode, setErrorCode] = useState('');
  const [statusNote, setStatusNote] = useState(''), [pendingOperation, setPendingOperation] = useState<PendingOperation | null>(null);
  const keys = useRef(new Map<string, string>()), locked = useRef(false), alive = useRef(true);
  const action = useRef<AbortController | null>(null), handledTarget = useRef<string | undefined>(undefined);
  useEffect(() => { alive.current = true; return () => { alive.current = false; action.current?.abort(); }; }, []);
  const load = useCallback(async (signal: AbortSignal) => {
    try {
      const [nextShipments, nextEligible] = await Promise.all([shippingService.listShipments(signal), shippingService.listEligibleOrders(signal)]);
      if (signal.aborted || !alive.current) return;
      setShipments(nextShipments); setEligibleOrders(nextEligible); setLoadFailed(false);
    } catch (cause) {
      if (!signal.aborted && alive.current) { setError(errorMessage(cause)); setLoadFailed(true); }
    } finally { if (!signal.aborted && alive.current) setLoading(false); }
  }, []);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);
  useEffect(() => {
    if (!initialTracking) { handledTarget.current = undefined; return; }
    if (handledTarget.current === initialTracking) return;
    const target = shipments.find(item => item.trackingNumber === initialTracking || item.shipmentCode === initialTracking);
    if (target) { handledTarget.current = initialTracking; setSelectedId(target.shipmentId); }
  }, [initialTracking, shipments]);
  useEffect(() => {
    setDetail(null); setStatusNote(''); setError(''); setErrorCode('');
    if (!selectedId) { setDetailLoading(false); return; }
    const controller = new AbortController(); setDetailLoading(true);
    void shippingService.getShipment(selectedId, controller.signal).then(value => { if (!controller.signal.aborted) setDetail(value); })
      .catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [selectedId]);
  async function readDetail(signal: AbortSignal) {
    if (!selectedId) return;
    setDetailLoading(true);
    try { const value = await shippingService.getShipment(selectedId, signal); if (!signal.aborted && alive.current) setDetail(value); }
    finally { if (!signal.aborted && alive.current) setDetailLoading(false); }
  }
  async function run(key: string, work: (signal: AbortSignal) => Promise<void>) {
    if (locked.current) return;
    locked.current = true; setBusyKey(key); setError(''); setErrorCode('');
    const controller = new AbortController(); action.current = controller;
    try { await work(controller.signal); }
    catch (cause) { if (!controller.signal.aborted && alive.current) setError(errorMessage(cause)); }
    finally { locked.current = false; if (!controller.signal.aborted && alive.current) setBusyKey(''); }
  }
  const refresh = () => run('reload', async signal => { setLoading(true); await load(signal); await readDetail(signal); });
  const execute = (operation: PendingOperation) => run(operation.kind === 'create' ? `create:${operation.order.orderId}` : `status:${operation.shipmentId}`, async signal => {
    setPendingOperation(operation);
    try {
      const value = operation.kind === 'create'
        ? await shippingService.createShipment(operation.order.orderId, operation.order.shippingMethod, operation.idempotencyKey, signal)
        : await shippingService.updateStatus(operation.shipmentId, operation.status, operation.eventKey, operation.note, signal, operation.ghnStatus);
      if (signal.aborted || !alive.current) return;
      if (operation.kind === 'create') { keys.current.delete(operation.order.orderId); setSelectedId(value.shipmentId); }
      setDetail(value); setStatusNote(''); setPendingOperation(null);
      if (operation.kind === 'status') await readDetail(signal);
      await load(signal);
    } catch (cause) {
      if (signal.aborted || !alive.current) return;
      if (isDefinitiveShippingError(cause)) {
        setPendingOperation(null);
        if (operation.kind === 'create') keys.current.delete(operation.order.orderId);
        await load(signal);
        if (operation.kind === 'status') await readDetail(signal).catch(() => undefined);
      }
      if (!signal.aborted && alive.current) { setError(errorMessage(cause)); setErrorCode(cause instanceof ApiError ? cause.code : ''); }
    }
  });
  const createShipment = (order: EligibleShippingOrder) => {
    if (locked.current || pendingOperation) return;
    const idempotencyKey = keys.current.get(order.orderId) ?? crypto.randomUUID(); keys.current.set(order.orderId, idempotencyKey);
    return execute({ kind: 'create', order, idempotencyKey });
  };
  const updateStatus = (status: ShipmentStatus) => {
    if (!detail || locked.current || pendingOperation) return;
    return execute({
      kind: 'status',
      shipmentId: detail.shipmentId,
      status,
      eventKey: crypto.randomUUID(),
      note: statusNote.trim() || (status === 'FAILED' ? 'Giao hàng không thành công' : undefined),
    });
  };
  const updateGhnStatus = (status: ShipmentStatus, ghnStatus: GhnStagingStatus) => {
    if (!detail || locked.current || pendingOperation) return;
    return execute({
      kind: 'status',
      shipmentId: detail.shipmentId,
      status,
      eventKey: crypto.randomUUID(),
      ghnStatus,
      note: status === 'FAILED' ? 'Giao hàng không thành công' : undefined,
    });
  };
  const retry = () => pendingOperation ? execute(pendingOperation) : refresh();
  const closeDetail = () => { if (locked.current) return; setSelectedId(''); onClearTarget(); };
  const query = normalizeSearchText(search);
  const filteredShipments = shipments.filter(item => normalizeSearchText([item.trackingNumber, item.shipmentCode, item.orderCode,
    item.carrierCode, item.serviceType, item.status, labels[item.status] ?? item.status, item.recipient.recipientName,
    item.recipient.phone, item.recipient.addressLine, money(item.shippingFee), dateTime(item.updatedAt),
    ...item.products.map(product => product.productName)].join(' ')).includes(query)
    && (carrierFilter === 'ALL' || item.carrierCode === carrierFilter) && (statusFilter === 'ALL' || item.status === statusFilter));
  return { shipments, eligibleOrders, selectedId, setSelectedId, detail, detailLoading, search, setSearch, carrierFilter, setCarrierFilter,
    statusFilter, setStatusFilter, loading, loadFailed, busyKey, error, errorCode, setError, statusNote, setStatusNote, pendingOperation,
    filteredShipments, createShipment, updateStatus, updateGhnStatus, retry, closeDetail,
    detailTransitions: detail ? transitions[detail.status] ?? [] : [], shipmentStatusLabel: (status: ShipmentStatus) => labels[status] ?? status };
}
