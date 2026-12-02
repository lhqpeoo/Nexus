import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/api-client';
import { useDebounce } from '../../../hooks/use-debounce';
import { createSellerAuction, getSellerAuctionById, getSellerAuctionCreateOptions, updateSellerAuction } from '../services/auction-service';
import { toAuctionLocalDate, validateAuctionForm } from '../services/seller-auction-validation';
import type { SellerAuctionCreateOptions, SellerAuctionFormData, SellerAuctionFormErrors } from '../types/seller-auction-types';

export function useSellerAuctionForm(isEdit: boolean, id: string | undefined, onSuccess: () => void) {
  const [form, setForm] = useState<SellerAuctionFormData>(()=>({ product_id:'',sku_id:'',starting_price:'',bid_increment:'',reserve_price:'',
    start_at:toAuctionLocalDate(new Date(Date.now()+3600000).toISOString()),end_at:toAuctionLocalDate(new Date(Date.now()+86400000).toISOString()),status:'DRAFT' }));
  const [options,setOptions] = useState<SellerAuctionCreateOptions | null>(null);
  const [loading,setLoading] = useState(true), [pending,setPending] = useState(false);
  const [error,setError] = useState(''), [fields,setFields] = useState<SellerAuctionFormErrors>({});
  const [search,setSearch] = useState(''), [page,setPage] = useState(1), [attempt,setAttempt] = useState(0);
  const query = useDebounce(search);
  const locked = useRef(false), mounted = useRef(false), serverOffset = useRef(0);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    const controller = new AbortController();setLoading(true);setError('');
    async function load() {
      if (isEdit && id) {
        const detail = await getSellerAuctionById(id,{signal:controller.signal});
        if (controller.signal.aborted) return;
        if (detail.status !== 'DRAFT' && detail.status !== 'SCHEDULED') {
          setError('Phiên đấu giá đã bắt đầu hoặc kết thúc, không thể chỉnh sửa cấu hình theo quy định SRS.');
        }
        setForm({product_id:detail.product_id,sku_id:detail.sku_id,starting_price:detail.starting_price,bid_increment:detail.bid_increment,
          reserve_price:detail.reserve_price ?? '',start_at:toAuctionLocalDate(detail.start_at),end_at:toAuctionLocalDate(detail.end_at),
          status:detail.status === 'SCHEDULED' ? 'SCHEDULED' : 'DRAFT'});
        return;
      }
      const data = await getSellerAuctionCreateOptions(page,query,controller.signal);
      if (controller.signal.aborted) return;
      serverOffset.current = Date.parse(data.serverTime)-Date.now();setOptions(data);
      setForm(current=>({...current,product_id:'',sku_id:'',bid_increment:current.bid_increment || String(data.policy.minIncrement)}));
    }
    void load().catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Không tải được dữ liệu tạo đấu giá.');})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[isEdit,id,page,query,attempt]);
  function update<K extends keyof SellerAuctionFormData>(key: K, value: SellerAuctionFormData[K]) {
    setForm(current=>{
      if(key==='product_id') {
        const sku=options?.items.find(p=>p.productId===value)?.skus[0];
        return {...current,product_id:String(value),sku_id:sku?.skuId ?? '',starting_price:sku?.price ?? ''};
      }
      return {...current,[key]:value};
    });
    setError('');
    setFields(current=>Object.fromEntries(Object.entries(current).filter(([field])=>field!==key && !(key==='product_id' && field==='sku_id'))));
  }
  async function submit() {
    if(locked.current || loading || (!isEdit && !options))return;
    const errors=validateAuctionForm(form,options?.policy,Date.now()+serverOffset.current,isEdit);
    setFields(errors);setError('');
    if(Object.keys(errors).length)return;
    locked.current=true;setPending(true);
    try {
      const payload={starting_price:form.starting_price.trim(),bid_increment:form.bid_increment.trim(),reserve_price:form.reserve_price.trim() || null,
        start_at:new Date(form.start_at).toISOString(),end_at:new Date(form.end_at).toISOString(),status:form.status};
      if(isEdit && id)await updateSellerAuction(id,payload);
      else await createSellerAuction({...payload,product_id:form.product_id,sku_id:form.sku_id});
      if(mounted.current)onSuccess();
    } catch(e) {
      if(!mounted.current)return;
      setError(e instanceof Error?e.message:'Không tạo được phiên đấu giá. Vui lòng thử lại.');
      if(e instanceof ApiError && e.errors)setFields(Object.fromEntries(e.errors.map(item=>[item.field,item.message])));
    } finally {locked.current=false;if(mounted.current)setPending(false);}
  }
  return {form,options,loading,pending,error,fields,search,page,isEdit,update,submit,
    setSearch:(value:string)=>{setSearch(value);setPage(1);},setPage,retry:()=>setAttempt(n=>n+1)};
}
