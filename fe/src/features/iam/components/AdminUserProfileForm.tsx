import { useEffect, useState, type FormEvent } from 'react';
import {
  adminService,
  type AdminRoleSummaryDto,
  type AdminUserDetailDto,
  type UpdateAdminUserInput,
} from '../../../services/admin.service';

function profileInput(user: AdminUserDetailDto): UpdateAdminUserInput {
  return {
    fullName: user.fullName,
    email: user.email,
    phone: user.phone || '',
    identityNumber: user.identityNumber || '',
    gender: (['MALE', 'FEMALE', 'OTHER'].includes(user.gender.toUpperCase())
      ? user.gender.toUpperCase()
      : 'OTHER') as UpdateAdminUserInput['gender'],
    dateOfBirth: user.dateOfBirth?.slice(0, 10) || '',
    status:
      user.primaryRole === 'ADMIN'
        ? 'ACTIVE'
        : user.status === 'DELETED'
          ? 'LOCKED'
          : user.status,
    address: {
      addressLine: user.defaultAddress?.addressLine || '',
      ward: user.defaultAddress?.ward || '',
      district: user.defaultAddress?.district || '',
      province: user.defaultAddress?.province || '',
    },
  };
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function AdminUserProfileForm({
  user,
  onSaved,
}: {
  user: AdminUserDetailDto;
  onSaved: (user: AdminUserDetailDto) => void;
}) {
  const [form, setForm] = useState<UpdateAdminUserInput>(() => profileInput(user));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [availableRoles, setAvailableRoles] = useState<AdminRoleSummaryDto[]>([]);
  const [selectedRoleCodes, setSelectedRoleCodes] = useState<string[]>(user.roles ?? []);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [rolesLoadError, setRolesLoadError] = useState('');
  const [rolesLoadAttempt, setRolesLoadAttempt] = useState(0);
  const [rolesBusy, setRolesBusy] = useState(false);
  const [rolesError, setRolesError] = useState('');
  const [rolesSuccess, setRolesSuccess] = useState('');

  useEffect(() => {
    setForm(profileInput(user));
  }, [user]);

  useEffect(() => {
    let active = true;
    setRolesLoading(true);
    setRolesLoadError('');
    adminService
      .getRoles()
      .then((response) => {
        if (active) setAvailableRoles(response.items);
      })
      .catch((reason: unknown) => {
        if (active) setRolesLoadError(errorMessage(reason, 'Không thể tải danh sách vai trò.'));
      })
      .finally(() => {
        if (active) setRolesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.userId, rolesLoadAttempt]);

  const submitProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const updated = await adminService.updateUser(user.userId, {
        ...form,
        ...(user.primaryRole === 'ADMIN' ? { status: 'ACTIVE' } : {}),
      });
      onSaved(updated);
      setSuccess('Đã lưu hồ sơ thành công.');
    } catch (reason) {
      setError(errorMessage(reason, 'Không thể lưu hồ sơ.'));
    } finally {
      setBusy(false);
    }
  };

  const submitRoles = async () => {
    if (rolesBusy) return;
    setRolesError('');
    setRolesSuccess('');
    if (selectedRoleCodes.length === 0) {
      setRolesError('Người dùng phải được gán ít nhất một vai trò.');
      return;
    }
    setRolesBusy(true);
    try {
      const updated = await adminService.updateUserRoles(user.userId, selectedRoleCodes);
      setSelectedRoleCodes(updated.roles);
      onSaved(updated);
      setRolesSuccess('Đã cập nhật vai trò cho người dùng.');
    } catch (reason) {
      setRolesError(errorMessage(reason, 'Không thể cập nhật vai trò.'));
    } finally {
      setRolesBusy(false);
    }
  };

  const inputClass =
    'mt-2 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-3 focus:border-emerald-600 focus:outline-none';

  return (
    <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div>
        <h2 className="font-semibold">Chỉnh sửa hồ sơ</h2>
        <form onSubmit={submitProfile} className="mt-5 space-y-5 text-sm">
          <fieldset disabled={busy} className="grid gap-5 sm:grid-cols-2 disabled:opacity-60">
            {(['fullName', 'email', 'phone', 'identityNumber', 'dateOfBirth'] as const).map(
              (key) => (
                <label key={key}>
                  {
                    {
                      fullName: 'Họ và tên',
                      email: 'Email',
                      phone: 'Số điện thoại',
                      identityNumber: 'Giấy tờ định danh',
                      dateOfBirth: 'Ngày sinh',
                    }[key]
                  }
                  <input
                    required
                    type={
                      key === 'email' ? 'email' : key === 'dateOfBirth' ? 'date' : 'text'
                    }
                    value={form[key]}
                    onChange={(event) => setForm({ ...form, [key]: event.target.value })}
                    className={inputClass}
                  />
                </label>
              ),
            )}
            <label>
              Giới tính
              <select
                value={form.gender}
                onChange={(event) =>
                  setForm({
                    ...form,
                    gender: event.target.value as UpdateAdminUserInput['gender'],
                  })
                }
                className={inputClass}
              >
                <option value="MALE">Nam</option>
                <option value="FEMALE">Nữ</option>
                <option value="OTHER">Khác</option>
              </select>
            </label>
            {user.primaryRole !== 'ADMIN' && (
              <label>
                Trạng thái tài khoản
                <select
                  value={form.status}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      status: event.target.value as UpdateAdminUserInput['status'],
                    })
                  }
                  className={inputClass}
                >
                  <option value="ACTIVE">Đang hoạt động</option>
                  <option value="LOCKED">Tạm khóa</option>
                  <option value="PENDING">Chờ xác minh</option>
                </select>
              </label>
            )}
            {(['addressLine', 'ward', 'district', 'province'] as const).map((key) => (
              <label key={key}>
                {
                  {
                    addressLine: 'Địa chỉ',
                    ward: 'Phường / xã',
                    district: 'Quận / huyện',
                    province: 'Tỉnh / thành phố',
                  }[key]
                }
                <input
                  required={key === 'addressLine'}
                  value={form.address[key] || ''}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      address: { ...form.address, [key]: event.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
            ))}
          </fieldset>
          {error && <p role="alert" className="text-rose-700">{error}</p>}
          {success && <p role="status" className="text-emerald-700">{success}</p>}
          <button
            disabled={busy}
            className="rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white disabled:opacity-60"
          >
            {busy ? 'Đang lưu...' : 'Lưu hồ sơ'}
          </button>
        </form>
      </div>

      <div className="border-t border-slate-100 pt-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Vai trò người dùng</h2>
            <p className="mt-1 text-xs text-slate-500">
              Gán nhiều role cùng lúc; chỉ các checkbox được chọn sẽ được lưu.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void submitRoles()}
            disabled={rolesBusy || rolesLoading || !!rolesLoadError}
            className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-60"
          >
            {rolesBusy ? 'Đang lưu...' : 'Lưu vai trò'}
          </button>
        </div>

        {rolesLoadError ? (
          <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
            <span>{rolesLoadError}</span>
            <button
              type="button"
              onClick={() => setRolesLoadAttempt((attempt) => attempt + 1)}
              className="font-semibold underline"
            >
              Thử lại
            </button>
          </div>
        ) : rolesLoading ? (
          <p role="status" className="mt-4 rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">
            Đang tải danh sách vai trò...
          </p>
        ) : availableRoles.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">
            No Data
          </p>
        ) : (
          <fieldset
            disabled={rolesBusy}
            className="mt-4 grid gap-2 sm:grid-cols-2 disabled:opacity-60"
          >
            {availableRoles.map((role) => (
              <label
                key={role.roleCode}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={selectedRoleCodes.includes(role.roleCode)}
                  onChange={(event) =>
                    setSelectedRoleCodes((current) =>
                      event.target.checked
                        ? [...current, role.roleCode]
                        : current.filter((code) => code !== role.roleCode),
                    )
                  }
                  className="mt-0.5 size-4 accent-emerald-700"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-900">
                    {role.roleName}
                  </span>
                  <span className="mt-0.5 block font-mono text-[10px] text-emerald-700">
                    {role.roleCode}
                  </span>
                  {role.description && (
                    <span className="mt-1 block text-xs text-slate-500">{role.description}</span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {rolesError && <p role="alert" className="mt-3 text-sm text-rose-700">{rolesError}</p>}
        {rolesSuccess && <p role="status" className="mt-3 text-sm text-emerald-700">{rolesSuccess}</p>}
      </div>
    </section>
  );
}
