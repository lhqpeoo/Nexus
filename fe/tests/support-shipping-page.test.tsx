import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    session: {
      user: {
        permissions: [
          'SHIPPING.VIEW_SHIPMENT',
          'SHIPPING.QUOTE',
          'SHIPPING.CREATE_SHIPMENT',
          'SHIPPING.UPDATE_STATUS',
          'SHIPPING.MANUAL_OVERRIDE',
        ],
      },
    },
  }),
}));

import { SupportShippingPage } from '../src/pages/support/SupportShippingPage';

describe('SupportShippingPage', () => {
  it('does not render shipment creation controls or the eligible-orders modal', () => {
    const markup = renderToStaticMarkup(createElement(SupportShippingPage));

    expect(markup).not.toContain('Tạo vận đơn');
    expect(markup).not.toContain('Đơn hàng đủ điều kiện tạo vận đơn');
    expect(markup).toContain('Tra cứu phí ship');
  });
});
