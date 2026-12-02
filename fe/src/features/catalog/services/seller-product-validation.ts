import type { CreateSellerProductInput, ProductFormErrors, SellerProductFormData } from '../types/seller-product-types';
export const emptyProductForm: SellerProductFormData = {
  productName: '', description: '', categoryId: '', basePrice: '', quantity: '', warehouseId: '',
  conditionType: 'NEW', brand: '', weightGrams: '', skuCode: '',
};
export function validateProductForm(form: SellerProductFormData, status: 'ACTIVE' | 'DRAFT'): ProductFormErrors {
  const errors: ProductFormErrors = {};
  if (form.productName.trim().length < 3 || form.productName.trim().length > 255) errors.productName = 'Tên sản phẩm cần từ 3 đến 255 ký tự.';
  if (!form.description.trim() || form.description.trim().length > 5000) errors.description = 'Nhập mô tả sản phẩm, tối đa 5.000 ký tự.';
  if (!form.categoryId) errors.categoryId = 'Vui lòng chọn danh mục.';
  if (!form.warehouseId) errors.warehouseId = 'Vui lòng chọn kho hàng.';
  if (!/^(0|[1-9]\d{0,11})$/.test(form.basePrice.trim())) errors.basePrice = 'Nhập giá nguyên bằng VND, tối đa 12 chữ số.';
  else if (status === 'ACTIVE' && form.basePrice.trim() === '0') errors.basePrice = 'Giá bán phải lớn hơn 0 để đăng bán.';
  if (!/^\d+$/.test(form.quantity) || Number(form.quantity) > 2147483647 || (status === 'ACTIVE' && Number(form.quantity) < 1)) errors.quantity = 'Nhập số lượng nguyên hợp lệ; đăng bán cần ít nhất 1 sản phẩm.';
  if (!/^\d+$/.test(form.weightGrams) || Number(form.weightGrams) < 1 || Number(form.weightGrams) > 2000000) errors.weightGrams = 'Khối lượng từ 1 đến 2.000.000 gram.';
  if (form.brand.trim().length > 120) errors.brand = 'Thương hiệu tối đa 120 ký tự.';
  if (form.skuCode.trim() && !/^[A-Za-z0-9_-]{1,100}$/.test(form.skuCode.trim())) errors.skuCode = 'SKU tối đa 100 ký tự: chữ, số, dấu gạch ngang hoặc gạch dưới.';
  return errors;
}
export function productPayload(form: SellerProductFormData, status: 'ACTIVE' | 'DRAFT'): CreateSellerProductInput {
  return { ...form, productName: form.productName.trim(), description: form.description.trim(),
    basePrice: form.basePrice.trim(), brand: form.brand.trim(), quantity: Number(form.quantity),
    weightGrams: Number(form.weightGrams), skuCode: form.skuCode.trim() || undefined, status, images: [] };
}
