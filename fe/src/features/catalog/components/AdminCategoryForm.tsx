import { useState,type FormEvent } from 'react';
import type { AdminCategory,CategoryInput } from '../types/admin-catalog-types';
import { adminCatalogService,catalogError } from '../services/admin-catalog-service';
import { catalogInput,catalogButton } from './AdminCatalogDialog';
export function AdminCategoryForm({category,rows,onClose,onSaved}:{category:AdminCategory|null;rows:AdminCategory[];onClose:()=>void;onSaved:()=>void}){
  const [form,setForm]=useState<CategoryInput>({categoryName:category?.categoryName??'',description:category?.description??'',parentCategoryId:category?.parentCategoryId??null,sortOrder:category?.sortOrder??0,status:category?.status??'ACTIVE'});
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const descendant=(id:string)=>{let current:string|null=id;const seen=new Set<string>();while(current){if(current===category?.categoryId||seen.has(current))return true;seen.add(current);current=rows.find(r=>r.categoryId===current)?.parentCategoryId??null;}return false;};
  async function submit(event:FormEvent){event.preventDefault();if(busy)return;setBusy(true);setError('');try{await adminCatalogService.saveCategory(category?.categoryId??null,form);onSaved();}catch(e){setError(catalogError(e));}finally{setBusy(false);}}
  return <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="mb-6 text-base font-semibold">{category?'Sửa danh mục':'Tạo danh mục'}</h2><form onSubmit={submit} className="space-y-5"><fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
    <label className="block text-sm">Tên danh mục<span aria-hidden="true" className="ml-1 text-red-600">*</span><input required maxLength={255} value={form.categoryName} onChange={e=>setForm({...form,categoryName:e.target.value})} className={catalogInput}/></label>
    <label className="block text-sm">Danh mục cha<select value={form.parentCategoryId??''} onChange={e=>setForm({...form,parentCategoryId:e.target.value||null})} className={catalogInput}><option value="">Không có</option>{rows.filter(r=>!descendant(r.categoryId)).map(r=><option key={r.categoryId} value={r.categoryId}>{r.categoryName}</option>)}</select></label>
    <label className="block text-sm sm:col-span-2">Mô tả<textarea rows={4} maxLength={5000} value={form.description} onChange={e=>setForm({...form,description:e.target.value})} className={catalogInput}/></label>
    <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2"><label className="text-sm">Thứ tự<span aria-hidden="true" className="ml-1 text-red-600">*</span><input type="number" min={0} max={2147483647} required value={form.sortOrder} onChange={e=>setForm({...form,sortOrder:Number(e.target.value)})} className={catalogInput}/></label><label className="text-sm">Trạng thái<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})} className={catalogInput}><option value="ACTIVE">Hoạt động</option><option value="INACTIVE">Ngừng hoạt động</option></select></label></div>
    </fieldset><footer className="flex justify-end gap-3 border-t border-slate-100 pt-5"><button type="button" disabled={busy} onClick={onClose} className={catalogButton}>Hủy</button><button disabled={busy} className="rounded-xl bg-emerald-700 px-5 py-2 text-sm text-white disabled:opacity-50">{busy?'Đang lưu…':'Lưu danh mục'}</button></footer>
  </form></section>;
}
