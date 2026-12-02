import {describe,it,expect,vi} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {AdminSummaryCards} from '../src/components/shared/AdminSummaryCards';

describe('Shared Admin summary cards preserve meaning and actions',()=>{
  it('keeps read-only statistics as articles and quick filters as buttons',()=>{
    const filter=vi.fn();
    const html=renderToStaticMarkup(createElement(AdminSummaryCards,{items:[
      {key:'total',label:'Tổng đơn',value:1245,detail:'Tổng đơn theo bộ lọc'},
      {key:'buyers',label:'Khách mua hàng',value:5,onClick:filter,active:true},
      {key:'sellers',label:'Đối tác bán hàng',value:2,onClick:filter,active:false},
    ]}));
    expect(html.match(/<article\b/g)).toHaveLength(1);
    expect(html.match(/<button\b/g)).toHaveLength(2);
    expect(html).toContain('aria-pressed="true"');expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('1.245');expect(html).toContain('Tổng đơn theo bộ lọc');expect(filter).not.toHaveBeenCalled();
  });
  it('preserves zero values and supplied text without fabricating growth or actions',()=>{
    const html=renderToStaticMarkup(createElement(AdminSummaryCards,{label:'Tổng hợp',items:[
      {key:'zero',label:'Đang diễn ra',value:0},
      {key:'sync',label:'Cập nhật gần nhất',value:'Vừa xong',detail:'Theo dữ liệu hiện có'},
    ]}));
    expect(html).toContain('>0</span>');expect(html).toContain('Vừa xong');expect(html).not.toContain('<button');expect(html).not.toContain('aria-pressed');
  });
});
