import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdminUserProfileForm } from '../src/features/iam/components/AdminUserProfileForm';
import { AdminUserPasswordForm } from '../src/features/iam/components/AdminUserPasswordForm';
import { AdminUserReputationForm } from '../src/features/iam/components/AdminUserReputationForm';
import { AdminUserDeactivateButton } from '../src/features/iam/components/AdminUserDeactivateButton';
import type { AdminUserDetailDto } from '../src/services/admin.service';

const user = {
  userId: '18a13bf0-b139-406b-b03b-2c7f93007440', username: 'test', fullName: 'Test User',
  email: 'test@example.com', phone: '', identityNumber: '', gender: 'OTHER', dateOfBirth: '',
  primaryRole: 'BUYER', status: 'ACTIVE', defaultAddress: null,
} as AdminUserDetailDto;

describe('Unified admin user profile forms', () => {
  it('hides reputation and deactivation actions for administrators and deleted accounts', () => {
    for (const restricted of [{ ...user, primaryRole: 'ADMIN' as const }, { ...user, status: 'DELETED' as const }]) {
      expect(renderToStaticMarkup(createElement(AdminUserReputationForm, { user: restricted, onSaved: () => {} }))).toBe('');
      expect(renderToStaticMarkup(createElement(AdminUserDeactivateButton, { user: restricted }))).toBe('');
    }
  });
  it('requires a reason for reputation changes and a separate confirmation for deactivation', () => {
    const reputation = renderToStaticMarkup(createElement(AdminUserReputationForm, { user: { ...user, reputationScore: 60 }, onSaved: () => {} }));
    expect(reputation).toContain('60/100');
    expect(reputation).toContain('<option value="" disabled="" hidden="" selected="">Chọn hình thức...</option>');
    expect(reputation).not.toContain('Dự kiến: 60 →');
    expect(reputation).toContain('minLength="5"');
    const deactivation = renderToStaticMarkup(createElement(AdminUserDeactivateButton, { user }));
    expect(deactivation).toContain('<dialog');
    expect(deactivation).toContain('Test User');
    expect(deactivation).toContain('Xác nhận ngừng kích hoạt');
  });
  it('keeps missing profile data empty and exposes profile status without a single-role selector', () => {
    const html = renderToStaticMarkup(createElement(AdminUserProfileForm, { user, onSaved: () => {} }));
    expect(html).toContain('Test User');
    expect(html).toContain('value=""');
    expect(html).not.toContain('0900000000');
    expect(html).not.toContain('1998-01-01');
    expect(html.match(/<select/g)).toHaveLength(2);
  });
  it('does not expose role or status controls for administrators', () => {
    const html = renderToStaticMarkup(createElement(AdminUserProfileForm, { user: { ...user, primaryRole: 'ADMIN' }, onSaved: () => {} }));
    expect(html.match(/<select/g)).toHaveLength(1);
  });
  it('requires two masked password fields without displaying stored credentials', () => {
    const html = renderToStaticMarkup(createElement(AdminUserPasswordForm, { userId: user.userId }));
    expect(html.match(/type="password"/g)).toHaveLength(2);
    expect(html.match(/autoComplete="new-password"/g)).toHaveLength(2);
    expect(html).toContain('minLength="8"');
  });
});
