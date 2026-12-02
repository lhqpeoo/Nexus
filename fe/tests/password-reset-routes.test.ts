import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRoutes } from '../src/routes/AppRoutes';
import { clearPasswordReset, rememberPasswordReset } from '../src/services/password-reset';

// Recovery must remain usable when initial session restoration is offline or loading.
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ loading: true, error: 'Offline', session: null }) }));
beforeEach(() => clearPasswordReset());
afterEach(() => vi.unstubAllGlobals());
function renderAt(hash: string) {
  vi.stubGlobal('window', { location: { hash } });
  return renderToStaticMarkup(createElement(AppRoutes));
}
describe('Public password recovery routes', () => {
  it('renders recovery even when auth bootstrap is pending/offline and keeps recovery copy distinct from registration', () => {
    const html = renderAt('#/forgot-password');
    expect(html).toContain('Quên mật khẩu'); expect(html).toContain('Khôi phục truy cập');
    expect(html).not.toContain('Bắt đầu hành trình'); expect(html).not.toContain('Đang kiểm tra phiên');
    expect(html).toContain('type="email"'); expect(html).toContain('href="#/login"');
    expect(html).not.toContain('name="password"');
  });
  it('allows direct reset access after reload with manual email entry and masked password controls', () => {
    const html = renderAt('#/reset-password');
    expect(html.match(/<form\b/g)).toHaveLength(1);
    expect(html).toContain('name="email"'); expect(html).toContain('autoComplete="one-time-code"');
    expect(html.match(/type="password"/g)).toHaveLength(2);
    expect(html).toContain('5 phút'); expect(html).toContain('5 lần nhập sai');
  });
  it('retains only the in-memory email and cooldown between request/reset screens', () => {
    rememberPasswordReset('buyer@example.invalid', 'Kiểm tra hộp thư.');
    const html = renderAt('#/reset-password');
    expect(html).toContain('value="buyer@example.invalid"'); expect(html).toContain('Gửi lại sau');
    expect(html).toContain('Kiểm tra hộp thư.');
    clearPasswordReset();
    expect(renderAt('#/reset-password')).not.toContain('buyer@example.invalid');
  });
});
