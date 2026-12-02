import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Icon } from '../../components/common/primitives';
import { profileService } from '../../features/iam/services/profile-service';

export function SupportProfilePage() {
  const { session } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [username, setUsername] = useState(session?.user?.username || '');
  const [profileName, setProfileName] = useState(session?.user?.name || 'Nhân viên hỗ trợ');
  const [profileEmail, setProfileEmail] = useState('');
  const [profilePhone, setProfilePhone] = useState('');

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setErrorMessage(null);
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const canReadBuyerProfile = Boolean(session?.user?.roles?.includes('BUYER'));

  useEffect(() => {
    if (!canReadBuyerProfile) {
      setUsername(session?.user?.username || '');
      setProfileName(session?.user?.name || 'Nhân viên hỗ trợ');
      setLoadError('');
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    void profileService.get(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const p = res.data;
        setUsername(p.username || session?.user?.username || '');
        setProfileName(p.fullName || session?.user?.name || 'Nhân viên hỗ trợ');
        setProfileEmail(p.email || '');
        setProfilePhone(p.phone || '');
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setLoadError(err instanceof Error ? err.message : 'Không tải được hồ sơ tài khoản.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [canReadBuyerProfile, session?.user?.name, session?.user?.username]);

  const handleChangePassword = async () => {
    setErrorMessage(null);
    if (!currentPw || !newPw || !confirmPw) {
      setErrorMessage('Vui lòng nhập đầy đủ các trường mật khẩu.');
      return;
    }
    if (newPw !== confirmPw) {
      setErrorMessage('Mật khẩu xác nhận không khớp.');
      return;
    }
    setSavingPw(true);
    try {
      await profileService.changePassword({ currentPassword: currentPw, newPassword: newPw, confirmPassword: confirmPw });
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      showToast('Đã đổi mật khẩu thành công.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể đổi mật khẩu.');
    } finally {
      setSavingPw(false);
    }
  };

  const initials =
    profileName
      .split(' ')
      .filter(Boolean)
      .map((w) => w[0])
      .slice(-2)
      .join('')
      .toUpperCase() || 'SP';

  return (
    <div className="space-y-6">
      <AdminWorkspaceHeader section="Tài khoản" title="Hồ sơ & Bảo mật" description="Thông tin cá nhân và quản lý mật khẩu đăng nhập." />

      {loadError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{loadError}</div>}
      {errorMessage && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{errorMessage}</div>}
      {toastMessage && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{toastMessage}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs flex flex-col justify-between">
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-gray-900 border-b border-gray-100 pb-3">
              Thông tin tài khoản Support Staff
            </h2>

            {loading ? (
              <p role="status" className="py-8 text-center text-xs text-slate-500">Đang tải thông tin tài khoản...</p>
            ) : (
              <>
                <div className="flex items-center gap-4 py-2">
                  <div className="w-14 h-14 rounded-full bg-[#d1fae5] border border-emerald-300 text-[#065f46] font-black text-lg flex items-center justify-center">
                    {initials}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-gray-900">{profileName}</div>
                    <div className="text-xs text-gray-500">Tên đăng nhập: {username || '—'}</div>
                    <span className="inline-block mt-1 bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                      Đang hoạt động
                    </span>
                  </div>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">Họ và tên</label>
                    <input
                      type="text"
                      value={profileName}
                      readOnly
                      className="w-full p-2.5 border border-gray-200 rounded-lg bg-slate-50 text-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">Email liên hệ</label>
                    <input
                      type="email"
                      value={profileEmail || 'Chưa cập nhật'}
                      readOnly
                      className="w-full p-2.5 border border-gray-200 rounded-lg bg-slate-50 text-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">Số điện thoại</label>
                    <input
                      type="text"
                      value={profilePhone || 'Chưa cập nhật'}
                      readOnly
                      className="w-full p-2.5 border border-gray-200 rounded-lg bg-slate-50 text-slate-700"
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs flex flex-col justify-between">
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-gray-900 border-b border-gray-100 pb-3">
              Đổi mật khẩu
            </h2>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">Mật khẩu hiện tại</label>
                <div className="relative flex items-center">
                  <input
                    type={showCurrentPw ? 'text' : 'password'}
                    value={currentPw}
                    onChange={(e) => setCurrentPw(e.target.value)}
                    placeholder="Nhập mật khẩu hiện tại"
                    className="w-full p-2.5 pr-9 border border-gray-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#0d684b]"
                  />
                  <button type="button" onClick={() => setShowCurrentPw((v) => !v)} className="absolute right-2.5 text-gray-400 hover:text-gray-600 cursor-pointer" aria-label="Hiện/ẩn mật khẩu">
                    <Icon name={showCurrentPw ? 'eye-off' : 'eye'} size={15} />
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">Mật khẩu mới</label>
                <div className="relative flex items-center">
                  <input
                    type={showNewPw ? 'text' : 'password'}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    placeholder="Nhập mật khẩu mới"
                    className="w-full p-2.5 pr-9 border border-gray-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#0d684b]"
                  />
                  <button type="button" onClick={() => setShowNewPw((v) => !v)} className="absolute right-2.5 text-gray-400 hover:text-gray-600 cursor-pointer" aria-label="Hiện/ẩn mật khẩu">
                    <Icon name={showNewPw ? 'eye-off' : 'eye'} size={15} />
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">Xác nhận mật khẩu mới</label>
                <div className="relative flex items-center">
                  <input
                    type={showConfirmPw ? 'text' : 'password'}
                    value={confirmPw}
                    onChange={(e) => setConfirmPw(e.target.value)}
                    placeholder="Nhập lại mật khẩu mới"
                    className="w-full p-2.5 pr-9 border border-gray-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#0d684b]"
                  />
                  <button type="button" onClick={() => setShowConfirmPw((v) => !v)} className="absolute right-2.5 text-gray-400 hover:text-gray-600 cursor-pointer" aria-label="Hiện/ẩn mật khẩu">
                    <Icon name={showConfirmPw ? 'eye-off' : 'eye'} size={15} />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-5 mt-4 border-t border-gray-100 flex justify-end">
            <button
              type="button"
              disabled={savingPw}
              onClick={() => void handleChangePassword()}
              className="px-4 py-2 bg-[#0d684b] hover:bg-[#0a523a] text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
            >
              {savingPw ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
