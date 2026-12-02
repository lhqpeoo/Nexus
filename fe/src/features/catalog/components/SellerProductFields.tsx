import type { ReactNode } from 'react';
import type { CategoryResponse } from '../types/catalog-types';
import type { ProductFormErrors, SellerProductFormData, SellerProductOptions } from '../types/seller-product-types';
interface FieldProps { name: string; label: string; error?: string; children: ReactNode; hint?: string }
function Field({ name, label, error, children, hint }: FieldProps) {
  return <div className="space-y-2"><label htmlFor={name} className="block text-sm font-semibold text-slate-700">{label}</label>
    {children}{hint && <p className="text-xs text-slate-500">{hint}</p>}
    {error && <p id={`${name}-error`} className="text-xs text-red-700">{error}</p>}</div>;
}
function categoryOptions(categories: CategoryResponse[], prefix = ''): ReactNode[] {
  return categories.flatMap(category => [
    <option key={category.categoryId} value={category.categoryId}>{prefix}{category.categoryName}</option>,
    ...categoryOptions(category.children ?? [], `${prefix}— `),
  ]);
}
export interface SellerProductFieldsProps {
  form: SellerProductFormData; errors: ProductFormErrors; categories: CategoryResponse[]; options?: SellerProductOptions;
  change: (field: keyof SellerProductFormData, value: string) => void;
}
const control = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 aria-invalid:border-red-400 disabled:bg-slate-50';
export function SellerProductFields({ form, errors, categories, options, change }: SellerProductFieldsProps) {
  const attrs = (name: keyof SellerProductFormData) => ({ id: name, name, value: form[name], className: control,
    'aria-invalid': !!errors[name], 'aria-describedby': errors[name] ? `${name}-error` : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => change(name, e.target.value) });
  return <div className="space-y-6">
    <section className="space-y-5 rounded-xl border border-emerald-900/10 bg-white p-5 sm:p-6">
      <div><h2 className="text-base font-bold text-slate-800">Thông tin sản phẩm</h2><p className="mt-1 text-xs text-slate-500">Các trường có dấu * là bắt buộc.</p></div>
      <Field name="productName" label="Tên sản phẩm *" error={errors.productName}><input {...attrs('productName')} maxLength={255} placeholder="Nhập tên rõ ràng, dễ tìm kiếm" /></Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field name="categoryId" label="Danh mục *" error={errors.categoryId}><select {...attrs('categoryId')}><option value="">Chọn danh mục</option>{categoryOptions(categories)}</select></Field>
        <Field name="conditionType" label="Tình trạng *" error={errors.conditionType}><select {...attrs('conditionType')}><option value="NEW">Mới</option><option value="LIKE_NEW">Như mới</option><option value="USED">Đã qua sử dụng</option><option value="REFURBISHED">Đã tân trang</option></select></Field>
      </div>
      <Field name="brand" label="Thương hiệu" error={errors.brand}><input {...attrs('brand')} maxLength={120} placeholder="Không bắt buộc" /></Field>
      <Field name="description" label="Mô tả sản phẩm *" error={errors.description} hint={`${form.description.length.toLocaleString('vi-VN')} / 5.000 ký tự`}><textarea {...attrs('description')} rows={6} maxLength={5000} placeholder="Giới thiệu đặc điểm, thông số, tình trạng và những gì người mua sẽ nhận được…" /></Field>
    </section>
    <section className="space-y-5 rounded-xl border border-emerald-900/10 bg-white p-5 sm:p-6">
      <h2 className="text-base font-bold text-slate-800">Giá bán & tồn kho</h2>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field name="basePrice" label="Giá bán (VND) *" error={errors.basePrice} hint="Nhập số nguyên, không có dấu phân cách."><input {...attrs('basePrice')} inputMode="numeric" maxLength={12} placeholder="Ví dụ: 250000" /></Field>
        <Field name="quantity" label="Số lượng *" error={errors.quantity}><input {...attrs('quantity')} inputMode="numeric" maxLength={10} placeholder="Ví dụ: 10" /></Field>
        <Field name="warehouseId" label="Kho hàng *" error={errors.warehouseId}><select {...attrs('warehouseId')}><option value="">Chọn kho hàng</option>{options?.warehouses.map(w => <option key={w.warehouseId} value={w.warehouseId}>{w.warehouseName} ({w.warehouseCode})</option>)}</select></Field>
        <Field name="weightGrams" label="Khối lượng (gram) *" error={errors.weightGrams} hint="Dùng để tính vận chuyển khi thanh toán."><input {...attrs('weightGrams')} inputMode="numeric" maxLength={7} placeholder="Ví dụ: 500" /></Field>
      </div>
      <Field name="skuCode" label="Mã SKU" error={errors.skuCode} hint="Để trống để hệ thống tự tạo mã SKU duy nhất."><input {...attrs('skuCode')} maxLength={100} placeholder="Ví dụ: SP-001" /></Field>
    </section>
  </div>;
}
