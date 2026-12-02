import { useCallback, useEffect, useState } from 'react';
import { useOperatorOrderUpdates, type OrderPortal } from './use-operator-order-updates';
import { orderReceiptService } from '../services/order-receipt-service';
import type { OrderReceiptSummary } from '../types/order-receipt-types';
export function useOrderReceipt(orderId:string,portal:OrderPortal) {
  const [data,setData]=useState<OrderReceiptSummary>();
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [revision,setRevision]=useState(0);
  const refresh=useCallback(()=>setRevision(value=>value+1),[]);
  useOperatorOrderUpdates(portal,refresh);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');
    void orderReceiptService.forOrder(orderId,controller.signal).then(result=>{
      if(!controller.signal.aborted)setData(result);
    }).catch(failure=>{
      if(!controller.signal.aborted)setError(failure instanceof Error?failure.message:'Không tải được biên nhận.');
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[orderId,revision]);
  return {data,error,loading,refresh};
}
