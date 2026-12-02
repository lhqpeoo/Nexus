import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BuyerProfilePage } from '../src/features/iam/components/BuyerProfilePage';
import { BuyerProfileForm } from '../src/features/iam/components/BuyerProfileForm';
import { BuyerChangePasswordForm } from '../src/features/iam/components/BuyerChangePasswordForm';
import { profileService } from '../src/features/iam/services/profile-service';
import { setSession } from '../src/api/client';

const mocked=vi.hoisted(()=>({state:{},permissions:['AUTH.LOGOUT','PROFILE.VIEW','PROFILE.UPDATE','PROFILE.CHANGE_PASSWORD']}));
vi.mock('../src/features/iam/hooks/use-buyer-profile',()=>({useBuyerProfile:()=>mocked.state}));
vi.mock('../src/context/AuthContext',()=>({useAuth:()=>({session:{user:{permissions:mocked.permissions}}})}));
const profile={userId:'1',username:'buyer',fullName:'Nguyễn Thị Bình',email:'buyer@example.invalid',phone:'0901234567',identityNumber:'123456789',gender:'FEMALE' as const,dateOfBirth:'1998-02-28',address:{recipientName:'Bình',phone:'0901234567',addressLine:'12 Nguyễn Huệ',ward:'',district:'',province:'TP Hồ Chí Minh'}};
beforeEach(()=>{
  vi.unstubAllGlobals();
  mocked.permissions=['AUTH.LOGOUT','PROFILE.VIEW','PROFILE.UPDATE','PROFILE.CHANGE_PASSWORD'];
  mocked.state={profile,loading:false,error:'',notice:'',busy:false,passwordChanged:false,save:vi.fn(),changePassword:vi.fn(),logout:vi.fn(),login:vi.fn(),retry:vi.fn()};
});
describe('Buyer profile rendering',()=>{
  it('renders real identity, separate address/security sections and avoids a duplicate logout action',()=>{
    const html=renderToStaticMarkup(createElement(BuyerProfilePage));
    for(const text of ['Nguyễn Thị Bình','buyer@example.invalid','12 Nguyễn Huệ','28/02/1998','Chỉnh sửa hồ sơ','Địa chỉ mặc định','Bảo mật tài khoản'])expect(html).toContain(text);
    expect(html).not.toContain('Đăng xuất');
    expect(html).not.toContain('Mô phỏng phiên hết hạn');expect(html).not.toContain('2FA');
  });
  it('hides mutations without their permissions',()=>{
    mocked.permissions=['PROFILE.VIEW'];const html=renderToStaticMarkup(createElement(BuyerProfilePage));
    expect(html).not.toContain('Chỉnh sửa hồ sơ');expect(html).not.toContain('Đổi mật khẩu');expect(html).not.toContain('Đăng xuất');
  });
  it('shows pending, actionable failure and successful password completion separately',()=>{
    mocked.state={...mocked.state,profile:null,loading:true};expect(renderToStaticMarkup(createElement(BuyerProfilePage))).toContain('Đang tải thông tin');
    mocked.state={...mocked.state,loading:false,error:'Không thể kết nối máy chủ.'};
    const failed=renderToStaticMarkup(createElement(BuyerProfilePage));expect(failed).toContain('role="alert"');expect(failed).toContain('Thử lại');
    mocked.state={...mocked.state,error:'',passwordChanged:true,notice:'Đổi mật khẩu thành công.'};
    const success=renderToStaticMarkup(createElement(BuyerProfilePage));expect(success).toContain('role="status"');expect(success).toContain('Đăng nhập lại');expect(success).not.toContain('Đăng xuất');
  });
  it('makes email read-only and locks the entire profile form during save',()=>{
    const html=renderToStaticMarkup(createElement(BuyerProfileForm,{profile,busy:true,onSave:vi.fn(),onCancel:vi.fn()}));
    expect(html).toContain('readOnly=""');expect(html).toContain('fieldset disabled=""');expect(html).toContain('Đang lưu');
  });
  it('masks all password inputs and disables pending submission',()=>{
    const html=renderToStaticMarkup(createElement(BuyerChangePasswordForm,{busy:true,onSubmit:vi.fn(),onCancel:vi.fn()}));
    expect(html.match(/type="password"/g)).toHaveLength(3);expect(html).toContain('fieldset disabled=""');expect(html).toContain('tất cả phiên đăng nhập');
  });
});
describe('Buyer profile API wiring',()=>{
  function setupFetch(ok=true) {
    setSession({accessToken:'test-access',accessExpiresAt:'',sessionExpiresAt:'',user:{id:'1',username:'buyer',name:'Bình',email:profile.email,roles:['BUYER'],permissions:mocked.permissions}});
    const fetch=vi.fn(async()=>new Response(JSON.stringify(ok?{statusCode:200,data:profile,message:'Đã lưu'}:{code:'CURRENT_PASSWORD_INVALID',message:'Mật khẩu hiện tại không đúng.'}),{status:ok?200:400,headers:{'Content-Type':'application/json'}}));
    vi.stubGlobal('fetch',fetch);return fetch;
  }
  it('loads and saves the authenticated own profile without a client-selected user ID',async()=>{
    const fetch=setupFetch();const controller=new AbortController();await profileService.get(controller.signal);
    const {fullName,gender,dateOfBirth,address}=profile;await profileService.update({fullName,gender,dateOfBirth,address});
    expect(fetch.mock.calls[0][0]).toBe('/api/v1/profile');
    const init=fetch.mock.calls[1][1] as RequestInit;
    expect(init).toMatchObject({method:'PATCH',credentials:'same-origin',headers:{Authorization:'Bearer test-access','X-Nexus-Request':'1'}});
    expect(JSON.parse(String(init.body))).not.toHaveProperty('userId');
  });
  it('forwards current/new passwords and propagates real server validation errors',async()=>{
    const fetch=setupFetch(false);const input={currentPassword:'wrong',newPassword:'NewPassword2',confirmPassword:'NewPassword2'};
    await expect(profileService.changePassword(input)).rejects.toMatchObject({code:'CURRENT_PASSWORD_INVALID'});
    expect(fetch.mock.calls[0][0]).toBe('/api/v1/profile/change-password');
    expect(JSON.parse(String((fetch.mock.calls[0][1] as RequestInit).body))).toEqual(input);
  });
});
