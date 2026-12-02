import { useRef,useState } from 'react';
import { AdminRowAction } from '../../../components/shared/AdminRowAction';
import type { ProductInput } from '../types/admin-catalog-types';
import { adminCatalogService,catalogError } from '../services/admin-catalog-service';
import { catalogInput,catalogButton } from './AdminCatalogDialog';
export function AdminProductMediaFields({form,onChange,busy,maxImages,onBusy}:{form:ProductInput;onChange:(value:ProductInput)=>void;busy:boolean;maxImages:number;onBusy:(value:boolean)=>void}){
  const [error,setError]=useState(''),uploading=useRef(false);
  const skuKeys=useRef<string[]>([]);
  const fileInput=useRef<HTMLInputElement>(null);
  const existingCodes=useRef(new Set(form.skus.map(s=>s.skuCode).filter(Boolean)));
  while(skuKeys.current.length<form.skus.length)skuKeys.current.push(crypto.randomUUID());
  async function upload(file?:File){if(!file||uploading.current)return;setError('');if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){setError('Chọn ảnh JPG, PNG hoặc WebP, tối đa 5 MB.');return;}
    uploading.current=true;onBusy(true);try{const image=await adminCatalogService.upload(file);onChange({...form,images:[...form.images,{imageUrl:image.imageUrl,altText:''}]});}catch(e){setError(catalogError(e));}finally{uploading.current=false;onBusy(false);}}
  return <><section className="space-y-3 border-t border-slate-100 pt-5"><h3 className="font-semibold">Phiên bản / SKU</h3>{form.skus.map((sku,index)=><fieldset disabled={busy} key={skuKeys.current[index]} className="grid gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
    <label className="text-sm">Mã SKU<span aria-hidden="true" className="ml-1 text-red-600">*</span><input required readOnly={existingCodes.current.has(sku.skuCode)} pattern="[A-Za-z0-9_-]{1,100}" value={sku.skuCode} onChange={e=>onChange({...form,skus:form.skus.map((s,i)=>i===index?{...s,skuCode:e.target.value}:s)})} className={catalogInput}/></label>
    <label className="text-sm">Tên phiên bản<span aria-hidden="true" className="ml-1 text-red-600">*</span><input required maxLength={255} value={sku.variantName} onChange={e=>onChange({...form,skus:form.skus.map((s,i)=>i===index?{...s,variantName:e.target.value}:s)})} className={catalogInput}/></label>
    <label className="text-sm">Giá phiên bản (VNĐ)<span aria-hidden="true" className="ml-1 text-red-600">*</span><input required inputMode="numeric" pattern="(0|[1-9][0-9]{0,11})" value={sku.price} onChange={e=>onChange({...form,skus:form.skus.map((s,i)=>i===index?{...s,price:e.target.value}:s)})} className={catalogInput}/></label>
    <label className="text-sm">Trạng thái<span aria-hidden="true" className="ml-1 text-red-600">*</span><select required value={sku.status} onChange={e=>onChange({...form,skus:form.skus.map((s,i)=>i===index?{...s,status:e.target.value}:s)})} className={catalogInput}><option value="ACTIVE">Hoạt động</option><option value="INACTIVE">Ngừng hoạt động</option><option value="OUT_OF_STOCK">Hết hàng</option></select></label>
    {!existingCodes.current.has(sku.skuCode)&&form.skus.length>1&&<button type="button" className="text-left text-sm text-red-700" onClick={()=>{skuKeys.current.splice(index,1);onChange({...form,skus:form.skus.filter((_,i)=>i!==index)});}}>Gỡ phiên bản mới</button>}
  </fieldset>)}<button type="button" disabled={busy} className={catalogButton} onClick={()=>onChange({...form,skus:[...form.skus,{skuCode:'',variantName:'',price:form.basePrice,status:'ACTIVE'}]})}>Thêm phiên bản</button></section>
  <section className="space-y-3 border-t border-slate-100 pt-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="font-semibold">Ảnh sản phẩm <span className="ml-1 text-sm font-normal text-slate-500">{form.images.length}/{maxImages}</span></h3>
      <button type="button" disabled={busy || form.images.length >= maxImages} onClick={() => fileInput.current?.click()} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
        <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4" /></svg>
        {uploading.current ? 'Đang tải ảnh…' : 'Tải ảnh'}
      </button>
    </div>
    <input ref={fileInput} type="file" aria-label="Chọn ảnh sản phẩm" accept="image/jpeg,image/png,image/webp" disabled={busy || form.images.length >= maxImages} onChange={event => { void upload(event.target.files?.[0]); event.target.value = ''; }} className="hidden" />
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {form.images.length > 0 && (
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-3">
        {form.images.map((image, index) => (
          <li key={image.imageUrl} className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3">
            <img src={image.imageUrl} alt={image.altText || form.productName} className="size-full object-contain" />
            <div className="absolute right-2 top-2">
              <AdminRowAction action="delete" label={`Gỡ ảnh ${index + 1}`} disabled={busy} onClick={() => onChange({ ...form, images: form.images.filter((_, i) => i !== index) })} />
            </div>
          </li>
        ))}
      </ul>
    )}
  </section></>;
}
