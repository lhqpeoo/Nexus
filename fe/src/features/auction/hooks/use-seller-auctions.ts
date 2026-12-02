import { useCallback, useEffect, useState } from 'react';
import { useDebounce } from '../../../hooks/use-debounce';
import { getSellerAuctions,getSellerAuctionById } from '../services/auction-service';
import type { AuctionStatus,PaginatedResponse,SellerAuctionDetail,SellerAuctionItem } from '../types/seller-auction-types';

export function useAuctionClock() {
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),30000);return()=>window.clearInterval(timer);},[]);
  return now;
}
export function useSellerAuctions(paused=false) {
  const [data,setData]=useState<PaginatedResponse<SellerAuctionItem>|null>(null);
  const [loading,setLoading]=useState(true),[error,setError]=useState('');
  const [search,setSearch]=useState(''),[status,setStatus]=useState<AuctionStatus|'ALL'>('ALL'),[page,setPage]=useState(1),[revision,setRevision]=useState(0);
  const query=useDebounce(search);
  const refresh=useCallback(()=>setRevision(value=>value+1),[]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');
    void getSellerAuctions({page,pageSize:10,q:query,status},{signal:controller.signal})
      .then(value=>{if(!controller.signal.aborted){setData(value);if(value.totalPages>0&&page>value.totalPages)setPage(value.totalPages);}})
      .catch(cause=>{if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:'Không tải được danh sách đấu giá.');})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[page,query,status,revision]);
  useEffect(()=>{
    const update=()=>{if(!paused&&document.visibilityState==='visible')refresh();};
    const timer=window.setInterval(update,30000);window.addEventListener('focus',update);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',update);};
  },[paused,refresh]);
  return {data,loading,error,search,status,page,setPage,refresh,
    setSearch:(value:string)=>{setSearch(value);setPage(1);},setStatus:(value:AuctionStatus|'ALL')=>{setStatus(value);setPage(1);}};
}
export function useSellerAuctionDetail(id:string,paused=false) {
  const [detail,setDetail]=useState<SellerAuctionDetail|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  const refresh=useCallback(()=>setRevision(value=>value+1),[]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');setDetail(null);
    if(!id){setError('Không tìm thấy mã phiên đấu giá.');setLoading(false);return()=>controller.abort();}
    void getSellerAuctionById(id,{signal:controller.signal}).then(value=>{if(!controller.signal.aborted)setDetail(value);})
      .catch(cause=>{if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:'Không tải được chi tiết phiên.');})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[id,revision]);
  useEffect(()=>{const update=()=>{if(!paused&&document.visibilityState==='visible')refresh();};window.addEventListener('focus',update);return()=>window.removeEventListener('focus',update);},[paused,refresh]);
  return {detail,loading,error,refresh};
}
