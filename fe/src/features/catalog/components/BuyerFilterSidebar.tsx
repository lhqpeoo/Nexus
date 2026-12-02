import { Button, Icon } from '../../../components/common/primitives';
import { tailwindClasses } from '../../../styles/tailwind-variants';
import type { CatalogFilterState, CategoryResponse } from '../types/catalog-types';

export interface BuyerFilterSidebarProps {
  filters: CatalogFilterState;
  categories: CategoryResponse[];
  totalAvailable: number;
  onUpdateFilter: <K extends keyof CatalogFilterState>(key: K, value: CatalogFilterState[K]) => void;
  onResetFilters: () => void;
}

const FILTER_GROUP_CLASS =
  'p-[14px_0] [border-bottom:1px_solid_#e8ecf2] [&>strong]:block [&>strong]:text-[8px] [&>strong]:mb-[10px] [&>strong]:[color:#26334a] [&_label]:min-h-[24px] [&_label]:flex [&_label]:items-center [&_label]:gap-[7px] [&_label]:text-[8px] [&_label]:[color:#5f6d83] [&_label]:cursor-pointer [&_label_input]:[accent-color:#16835d] [&_label_input]:w-[13px] [&_label_input]:h-[13px] [&_label_span]:[flex:1] [&_label_small]:[color:#96a1b3]';

export function BuyerFilterSidebar({
  filters,
  categories,
  totalAvailable,
  onUpdateFilter,
  onResetFilters,
}: BuyerFilterSidebarProps) {
  const applyPricePreset = (min: number, max: number) => {
    onUpdateFilter('minPrice', min);
    onUpdateFilter('maxPrice', max);
  };

  return (
    <aside
      data-ui="filter-panel"
      className="[background:white] [border:1px_solid_#e1e6ee] rounded-[8px] p-[15px] [box-shadow:var(--shadow-panel)]"
    >
      <div
        data-ui="filter-title"
        className="flex justify-between items-center [border-bottom:1px_solid_#e6eaf1] pb-[13px] [&_strong]:flex [&_strong]:items-center [&_strong]:gap-[5px] [&_strong]:text-[9px] [&_button]:[border:0] [&_button]:[color:#16835d] [&_button]:[background:transparent] [&_button]:text-[8px]"
      >
        <strong>
          <Icon name="settings" size={15} /> BỘ LỌC TÌM KIẾM
        </strong>
        <button type="button" className="cursor-pointer" onClick={onResetFilters}>
          Thiết lập lại
        </button>
      </div>

      <div
        data-ui="catalog-filter-search"
        className="h-[34px] m-[11px_0_4px] p-[0_9px] flex items-center gap-[6px] [color:#8491a5] [background:#f8faf9] [border:1px_solid_#dfe5e1] rounded-[5px] [&:focus-within]:[color:#16835d] [&:focus-within]:[border-color:#8bc8af] [&:focus-within]:[box-shadow:0_0_0_2px_#edf8f3] [&_input]:min-w-[0] [&_input]:[flex:1] [&_input]:[border:0] [&_input]:[outline:0] [&_input]:[color:#354258] [&_input]:[background:transparent] [&_input]:text-[7px]"
      >
        <Icon name="search" size={14} />
        <input
          value={filters.search}
          onChange={e => onUpdateFilter('search', e.target.value)}
          placeholder="Tên, thương hiệu, mã SKU..."
        />
      </div>

      <div data-ui="filter-group" className={FILTER_GROUP_CLASS}>
        <strong>DANH MỤC SẢN PHẨM</strong>
        <label>
          <input
            type="checkbox"
            checked={filters.categorySlug === 'ALL'}
            onChange={() => onUpdateFilter('categorySlug', 'ALL')}
          />
          <span>Tất cả danh mục</span>
          <small>{totalAvailable}</small>
        </label>
        {categories.map(cat => {
          const isChecked =
            filters.categorySlug === cat.categorySlug || filters.categorySlug === cat.categoryId;
          return (
            <label key={cat.categoryId}>
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => onUpdateFilter('categorySlug', isChecked ? 'ALL' : cat.categorySlug)}
              />
              <span>{cat.categoryName}</span>
              <small>{cat.productCount}</small>
            </label>
          );
        })}
      </div>

      <div data-ui="filter-group" className={FILTER_GROUP_CLASS}>
        <strong>KHOẢNG GIÁ (VNĐ)</strong>
        <input
          data-ui="range"
          className="w-[100%] [accent-color:#16835d]"
          type="range"
          min="10000000"
          max="1500000000"
          step="5000000"
          value={filters.maxPrice}
          onChange={e => onUpdateFilter('maxPrice', Number(e.target.value))}
        />
        <div
          data-ui="price-range"
          className="flex items-center gap-[5px] mt-[8px] [&_input]:w-[45%] [&_input]:h-[27px] [&_input]:min-w-[0] [&_input]:[border:1px_solid_#dfe5ed] [&_input]:rounded-[4px] [&_input]:p-[0_6px] [&_input]:[color:#68768c] [&_input]:text-[7px] [&_span]:[color:#9aa5b6]"
        >
          <input value={`${filters.minPrice.toLocaleString('vi-VN')} ₫`} readOnly />
          <span>—</span>
          <input value={`${filters.maxPrice.toLocaleString('vi-VN')} ₫`} readOnly />
        </div>
        <div
          data-ui="quick-prices"
          className="flex gap-[4px] mt-[6px] [&_button]:[flex:1] [&_button]:[border:0] [&_button]:[background:#f1f4f8] [&_button]:[color:#657389] [&_button]:rounded-[3px] [&_button]:p-[5px_1px] [&_button]:text-[6px] [&_button:hover]:[color:white] [&_button:hover]:[background:#16835d]"
        >
          <button
            type="button"
            data-ui={filters.minPrice === 0 && filters.maxPrice === 50000000 ? 'active' : ''}
            className={'cursor-pointer ' + tailwindClasses(filters.minPrice === 0 && filters.maxPrice === 50000000 ? 'active' : '')}
            onClick={() => applyPricePreset(0, 50000000)}
          >
            Dưới 50 triệu
          </button>
          <button
            type="button"
            data-ui={filters.minPrice === 50000000 && filters.maxPrice === 200000000 ? 'active' : ''}
            className={'cursor-pointer ' + tailwindClasses(filters.minPrice === 50000000 && filters.maxPrice === 200000000 ? 'active' : '')}
            onClick={() => applyPricePreset(50000000, 200000000)}
          >
            50 - 200 triệu
          </button>
          <button
            type="button"
            data-ui={filters.minPrice === 200000000 ? 'active' : ''}
            className={'cursor-pointer ' + tailwindClasses(filters.minPrice === 200000000 ? 'active' : '')}
            onClick={() => applyPricePreset(200000000, 1500000000)}
          >
            Trên 200 triệu
          </button>
        </div>
      </div>

      <div data-ui="filter-group" className={FILTER_GROUP_CLASS}>
        <strong>TÌNH TRẠNG SẢN PHẨM</strong>
        {[
          { code: 'NEW', label: 'Mới (NEW)', count: '8' },
          { code: 'USED', label: 'Đã qua sử dụng', count: '2' },
        ].map(item => {
          const checked = filters.conditionType === item.code;
          return (
            <label key={item.code}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onUpdateFilter('conditionType', checked ? 'ALL' : item.code)}
              />
              <span>{item.label}</span>
              <small>{item.count}</small>
            </label>
          );
        })}
      </div>

      <div data-ui="filter-group" className={FILTER_GROUP_CLASS}>
        <strong>ĐÁNH GIÁ NGƯỜI BÁN</strong>
        {[
          { code: 'HIGH', label: 'Cấp độ uy tín: Cao' },
          { code: 'STANDARD', label: 'Cấp độ uy tín: Tiêu chuẩn' },
        ].map(item => {
          const checked = filters.trustLevel === item.code;
          return (
            <label key={item.code}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onUpdateFilter('trustLevel', checked ? 'ALL' : item.code)}
              />
              <span>{item.label}</span>
            </label>
          );
        })}
      </div>

      <Button variant="secondary" onClick={onResetFilters}>
        Xóa tất cả bộ lọc
      </Button>
    </aside>
  );
}
