import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/api-client';
import { useDebounce } from '../../../hooks/use-debounce';
import { sellerOrderService } from '../services/seller-order-service';
import type { SellerOrderDetail, SellerOrderFilters, SellerOrderPage } from '../types/seller-order-types';
export function useSellerOrders(initialOrderId?: string) {
  const [filters,setFilters] = useState<SellerOrderFilters>({q:'',status:'',paymentStatus:'',from:'',to:''});
  const [page,setPage] = useState(1), [revision,setRevision] = useState(0), [selectedId,setSelectedId] = useState(initialOrderId ?? '');
  const [list,setList] = useState<SellerOrderPage | null>(null), [detail,setDetail] = useState<SellerOrderDetail | null>(null);
  const [loading,setLoading] = useState(true), [detailLoading,setDetailLoading] = useState(false), [busy,setBusy] = useState(false);
  const [listError,setListError] = useState(''), [detailError,setDetailError] = useState(''), [actionError,setActionError] = useState(''), [success,setSuccess] = useState('');
  const [command,setCommand] = useState<'cancel'|null>(null);
  const [uncertain,setUncertain] = useState(false);
  const locked = useRef(false), alive = useRef(true);
  const pending = useRef<{kind:'cancel';id:string;version:string;note:string;key:string}|null>(null);
  const q = useDebounce(filters.q);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{setSelectedId(initialOrderId ?? '');},[initialOrderId]);
  const refresh = useCallback(()=>setRevision(value=>value+1),[]);
  useEffect(()=>{
    const controller = new AbortController(); setLoading(true); setListError('');
    void sellerOrderService.list({...filters,q},page,controller.signal).then(value=>{
      if (!controller.signal.aborted) setList(value);
    }).catch(error=>{if(!controller.signal.aborted)setListError(error instanceof Error?error.message:'Không tải được danh sách đơn hàng.');})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[filters.status,filters.paymentStatus,filters.from,filters.to,q,page,revision]);
  useEffect(()=>{
    const controller = new AbortController(); setDetail(null); setDetailError('');
    if(!selectedId){setDetailLoading(false);return()=>controller.abort();}
    setDetailLoading(true);
    void sellerOrderService.detail(selectedId,controller.signal).then(value=>{if(!controller.signal.aborted)setDetail(value);})
      .catch(error=>{if(!controller.signal.aborted)setDetailError(error instanceof Error?error.message:'Không tải được chi tiết đơn hàng.');})
      .finally(()=>{if(!controller.signal.aborted)setDetailLoading(false);});
    return()=>controller.abort();
  },[selectedId,revision]);
  useEffect(()=>{
    const update = ()=>{if(!command && !locked.current && !pending.current && document.visibilityState==='visible')refresh();};
    const timer = window.setInterval(update,30000); window.addEventListener('focus',update);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',update);};
  },[refresh,command]);
  async function confirm(note: string) {
    if(locked.current || !detail || !command)return;
    locked.current=true;setBusy(true);setActionError('');setSuccess('');
    const task = pending.current ?? {kind:command,id:detail.orderId,version:detail.version,note:note.trim(),key:crypto.randomUUID()};
    pending.current=task;
    try {
      await sellerOrderService.cancel(task.id,task.version,task.note);
      pending.current=null;
      if(alive.current){setCommand(null);setUncertain(false);setSuccess('Đã hủy đơn và giải phóng hàng giữ thành công.');refresh();}
    } catch(error) {
      const unknown = !(error instanceof ApiError) || error.status===0 || error.status>=500;
      if(!unknown)pending.current=null;
      if(alive.current){setUncertain(unknown);setActionError(error instanceof Error?error.message:'Thao tác chưa thành công.');}
    } finally {locked.current=false;if(alive.current)setBusy(false);}
  }
  function closeCommand() { if(locked.current || pending.current)return;setCommand(null);setActionError('');refresh(); }
  function requestCommand(kind:'cancel') {if(locked.current || pending.current)return;setActionError('');setUncertain(false);setCommand(kind);}
  return {filters,setFilter:(key:keyof SellerOrderFilters,value:string)=>{setFilters(current=>({...current,[key]:value}));setPage(1);},
    page,list,detail,loading,detailLoading,busy,listError,detailError,actionError,success,selectedId,setSelectedId,setPage,refresh,
    command,requestCommand,closeCommand,confirm,uncertain};
}
