import { Pagination } from '../../components/ui/Pagination';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/common/primitives';
import {
  adminService,
  subscribeAdminRealtime,
  type AdminPermissionDto,
  type AdminRoleSummaryDto,
  type AdminUserItemDto,
  type CreateAdminRoleInput,
} from '../../services/admin.service';

const EMPTY_ROLE: CreateAdminRoleInput = {
  roleCode: '',
  roleName: '',
  description: '',
  permissionCodes: [],
};

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function AdminRolesPage() {
  const [activeTab, setActiveTab] = useState<'roles' | 'accounts'>('roles');
  const [roles, setRoles] = useState<AdminRoleSummaryDto[]>([]);
  const [permissionCatalog, setPermissionCatalog] = useState<AdminPermissionDto[]>([]);
  const [selectedRoleCode, setSelectedRoleCode] = useState('ADMIN');
  const [searchRole, setSearchRole] = useState('');
  const [searchPerm, setSearchPerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editorMode, setEditorMode] = useState<'create' | 'edit' | null>(null);
  const [editorRoleCode, setEditorRoleCode] = useState<string | null>(null);
  const [form, setForm] = useState<CreateAdminRoleInput>(EMPTY_ROLE);
  const [accounts, setAccounts] = useState<AdminUserItemDto[]>([]);
  const [accountSearch, setAccountSearch] = useState('');
  const [accountSearchInput, setAccountSearchInput] = useState('');
  const [accountPage, setAccountPage] = useState(1);
  const [accountTotalItems, setAccountTotalItems] = useState(0);
  const [accountTotalPages, setAccountTotalPages] = useState(1);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [draftRoleCodes, setDraftRoleCodes] = useState<string[]>([]);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountSaving, setAccountSaving] = useState(false);
  const [accountError, setAccountError] = useState('');
  const [accountActionError, setAccountActionError] = useState('');
  const [accountSuccess, setAccountSuccess] = useState('');

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError('');
    try {
      const [roleResponse, permissionResponse] = await Promise.all([
        adminService.getRoles(),
        adminService.getPermissions(),
      ]);
      setRoles(roleResponse.items);
      setPermissionCatalog(permissionResponse.items);
      setSelectedRoleCode((current) =>
        roleResponse.items.some((role) => role.roleCode === current)
          ? current
          : roleResponse.items[0]?.roleCode ?? '',
      );
    } catch (error) {
      setLoadError(errorMessage(error, 'Không thể tải dữ liệu vai trò và quyền.'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadAccounts = useCallback(async (search: string, page: number, silent = false) => {
    if (!silent) setAccountLoading(true);
    setAccountError('');
    try {
      const response = await adminService.getUsers({ search, page, pageSize: 20 });
      setAccounts(response.items);
      setAccountTotalItems(response.totalItems);
      setAccountTotalPages(Math.max(1, response.totalPages));
      setSelectedAccountId((current) =>
        response.items.some((account) => account.userId === current)
          ? current
          : response.items[0]?.userId ?? '',
      );
    } catch (error) {
      setAccountError(errorMessage(error, 'Không thể tải danh sách tài khoản.'));
    } finally {
      if (!silent) setAccountLoading(false);
    }
  }, []);

  useEffect(() => {
    return subscribeAdminRealtime(
      ['roles', 'users'],
      () => {
        void loadData(true);
      },
    );
  }, [loadData]);

  useEffect(() => {
    void loadAccounts('', 1);
  }, [loadAccounts]);

  useEffect(() => {
    const selected = accounts.find((account) => account.userId === selectedAccountId);
    if (selected) setDraftRoleCodes(selected.roles);
    else if (!accounts.length) setDraftRoleCodes([]);
  }, [accounts, selectedAccountId]);

  const currentRole = roles.find((role) => role.roleCode === selectedRoleCode);
  const selectedAccount = accounts.find((account) => account.userId === selectedAccountId);
  const filteredRoles = useMemo(() => {
    const query = searchRole.trim().toLowerCase();
    if (!query) return roles;
    return roles.filter((role) =>
      [role.roleCode, role.roleName, role.description].some((value) =>
        value.toLowerCase().includes(query),
      ),
    );
  }, [roles, searchRole]);
  const filteredPermissions = useMemo(() => {
    const query = searchPerm.trim().toLowerCase();
    const assigned = currentRole?.permissions ?? [];
    if (!query) return assigned;
    return assigned.filter((permission) =>
      [
        permission.permissionCode,
        permission.permissionName,
        permission.moduleName,
        permission.description,
      ].some((value) => value.toLowerCase().includes(query)),
    );
  }, [currentRole, searchPerm]);
  const permissionGroups = useMemo(
    () =>
      permissionCatalog.reduce<Record<string, AdminPermissionDto[]>>((groups, permission) => {
        (groups[permission.moduleName || 'System'] ??= []).push(permission);
        return groups;
      }, {}),
    [permissionCatalog],
  );
  const formPermissionCodes = new Set(form.permissionCodes);

  const startCreate = () => {
    setActionError('');
    setSuccess('');
    setEditorRoleCode(null);
    setForm(EMPTY_ROLE);
    setEditorMode('create');
  };

  const startEdit = (role: AdminRoleSummaryDto) => {
    setActionError('');
    setSuccess('');
    setEditorRoleCode(role.roleCode);
    setForm({
      roleCode: role.roleCode,
      roleName: role.roleName,
      description: role.description,
      permissionCodes: role.permissions.map((permission) => permission.permissionCode),
    });
    setEditorMode('edit');
  };

  const cancelEdit = () => {
    setEditorMode(null);
    setEditorRoleCode(null);
    setActionError('');
  };

  const saveRole = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setActionError('');
    setSuccess('');
    setSaving(true);
    try {
      const input = {
        roleName: form.roleName.trim(),
        description: form.description.trim(),
        permissionCodes: form.permissionCodes,
      };
      if (editorMode === 'create') {
        await adminService.createRole({ ...input, roleCode: form.roleCode.trim() });
        setSelectedRoleCode(form.roleCode.trim().toUpperCase());
        setSuccess('Đã tạo vai trò thành công.');
      } else if (editorMode === 'edit' && editorRoleCode) {
        await adminService.updateRole(editorRoleCode, input);
        setSelectedRoleCode(editorRoleCode);
        setSuccess('Đã cập nhật vai trò thành công.');
      }
      setEditorMode(null);
      setEditorRoleCode(null);
      await loadData(true);
    } catch (error) {
      setActionError(errorMessage(error, 'Không thể lưu vai trò.'));
    } finally {
      setSaving(false);
    }
  };

  const deleteRole = async (role: AdminRoleSummaryDto) => {
    if (role.roleCode === 'ADMIN' || deleting) return;
    if (!window.confirm(`Xóa vai trò “${role.roleName}”?`)) return;
    setActionError('');
    setSuccess('');
    setDeleting(true);
    try {
      await adminService.deleteRole(role.roleCode);
      setSuccess(`Đã xóa vai trò ${role.roleName}.`);
      if (selectedRoleCode === role.roleCode) setSelectedRoleCode('');
      await loadData(true);
    } catch (error) {
      setActionError(errorMessage(error, 'Không thể xóa vai trò.'));
    } finally {
      setDeleting(false);
    }
  };

  const togglePermission = (permissionCode: string) => {
    setForm((current) => ({
      ...current,
      permissionCodes: current.permissionCodes.includes(permissionCode)
        ? current.permissionCodes.filter((code) => code !== permissionCode)
        : [...current.permissionCodes, permissionCode],
    }));
  };

  const toggleAccountRole = (roleCode: string) => {
    setDraftRoleCodes((current) =>
      current.includes(roleCode)
        ? current.filter((code) => code !== roleCode)
        : [...current, roleCode],
    );
  };

  const saveAccountRoles = async () => {
    if (!selectedAccount || accountSaving) return;
    setAccountActionError('');
    setAccountSuccess('');
    if (draftRoleCodes.length === 0) {
      setAccountActionError('Tài khoản phải giữ ít nhất một vai trò.');
      return;
    }
    setAccountSaving(true);
    try {
      await adminService.updateUserRoles(selectedAccount.userId, draftRoleCodes);
      setAccountSuccess(`Đã cập nhật vai trò cho ${selectedAccount.fullName}.`);
      await loadAccounts(accountSearch, accountPage, true);
    } catch (error) {
      setAccountActionError(errorMessage(error, 'Không thể cập nhật vai trò tài khoản.'));
    } finally {
      setAccountSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs text-gray-500">
            <span>Người dùng</span>
            <span>/</span>
            <span className="font-medium text-gray-900">
              {activeTab === 'roles' ? 'Vai trò & Quyền' : 'Phân quyền tài khoản'}
            </span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-gray-900">
            {activeTab === 'roles' ? 'Quản lý Phân Quyền Vai Trò & Quyền Hạn' : 'Phân quyền tài khoản'}
          </h1>
          <p className="mt-1 text-xs text-gray-500">
            {activeTab === 'roles'
              ? 'Quản lý role và permissions thật từ PostgreSQL.'
              : 'Tìm tài khoản và cập nhật các role được cấp từ dữ liệu hệ thống.'}
          </p>
        </div>
        {activeTab === 'roles' && (
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800"
          >
            <Icon name="plus" size={14} />
            Tạo vai trò
          </button>
        )}
      </div>

      <div role="tablist" aria-label="Quản lý vai trò và phân quyền" className="flex flex-wrap gap-2 border-b border-gray-200">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'roles'}
          onClick={() => setActiveTab('roles')}
          className={`border-b-2 px-4 py-3 text-xs font-bold transition-colors ${
            activeTab === 'roles' ? 'border-emerald-700 text-emerald-800' : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          Vai trò &amp; Quyền hạn
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'accounts'}
          onClick={() => setActiveTab('accounts')}
          className={`border-b-2 px-4 py-3 text-xs font-bold transition-colors ${
            activeTab === 'accounts' ? 'border-emerald-700 text-emerald-800' : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          Phân quyền tài khoản
        </button>
      </div>

      {activeTab === 'roles' && success && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {success}
        </p>
      )}
      {activeTab === 'roles' && loadError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          <span>{loadError}</span>
          <button type="button" onClick={() => void loadData()} className="font-semibold underline">
            Thử tải lại
          </button>
        </div>
      )}
      {activeTab === 'roles' && actionError && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {actionError}
        </p>
      )}

      {activeTab === 'roles' ? (
      <div className="grid items-start grid-cols-1 gap-6 lg:grid-cols-12">
        <aside className="overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-2xs lg:col-span-4">
          <div className="flex items-center justify-between border-b border-gray-100 p-4">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-gray-800">
              Danh sách Vai trò ({roles.length})
            </h2>
          </div>
          <div className="space-y-2 p-3">
            <label className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-gray-400">
              <Icon name="search" size={14} />
              <input
                value={searchRole}
                onChange={(event) => setSearchRole(event.target.value)}
                placeholder="Tìm role..."
                aria-label="Tìm vai trò"
                className="min-w-0 flex-1 text-xs text-gray-800 outline-none"
              />
            </label>
            {loading ? (
              <p role="status" className="p-6 text-center text-xs text-gray-400">
                Đang tải danh sách vai trò...
              </p>
            ) : filteredRoles.length === 0 ? (
              <p className="p-6 text-center text-xs text-gray-400">No Data</p>
            ) : (
              filteredRoles.map((role) => {
                const isSelected = role.roleCode === selectedRoleCode;
                return (
                  <button
                    key={role.roleCode}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedRoleCode(role.roleCode);
                      setEditorMode(null);
                      setActionError('');
                    }}
                    className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                      isSelected
                        ? 'border-[#062419] bg-[#062419] text-white shadow-md'
                        : 'border-gray-200/80 bg-white text-gray-800 hover:bg-gray-50'
                    }`}
                  >
                    <span className="mb-1 flex items-center justify-between gap-2">
                      <strong className="text-sm">{role.roleName}</strong>
                      <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        isSelected ? 'border border-emerald-400/30 bg-emerald-500/20 text-emerald-300' : 'bg-emerald-50 text-emerald-700'
                      }`}>
                        {role.roleCode}
                      </span>
                    </span>
                    <span className={`mb-3 block text-[11px] ${
                      isSelected ? 'text-gray-300' : 'text-gray-500'
                    }`}>
                      {role.description || `Vai trò: ${role.roleCode}`}
                    </span>
                    <span className={`flex justify-end border-t pt-2 text-[11px] font-semibold ${
                      isSelected ? 'border-emerald-800/60 text-emerald-300' : 'border-gray-100 text-gray-600'
                    }`}>
                      <span>{role.permissions.length} quyền</span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className="overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-2xs lg:col-span-8">
          {editorMode ? (
            <form onSubmit={saveRole}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-5">
                <div>
                  <h2 className="text-base font-black text-gray-900">
                    {editorMode === 'create' ? 'Tạo vai trò mới' : `Chỉnh sửa ${editorRoleCode}`}
                  </h2>
                  <p className="mt-0.5 text-xs text-gray-500">
                    Chọn permissions từ danh mục đang có.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={cancelEdit} disabled={saving} className="rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600">
                    Hủy
                  </button>
                  <button type="submit" disabled={saving || loading} className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
                    {saving ? 'Đang lưu...' : 'Lưu vai trò'}
                  </button>
                </div>
              </div>
              <div className="space-y-5 p-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-gray-700">
                    Mã role
                    <input
                      required
                      maxLength={50}
                      pattern="[A-Za-z][A-Za-z0-9_]*"
                      value={form.roleCode}
                      disabled={editorMode === 'edit' || saving}
                      onChange={(event) => setForm({ ...form, roleCode: event.target.value.toUpperCase() })}
                      className="mt-2 w-full rounded-xl border border-gray-200 px-3 py-2.5 font-mono text-sm uppercase outline-none focus:border-emerald-600 disabled:bg-gray-100"
                    />
                  </label>
                  <label className="text-xs font-semibold text-gray-700">
                    Tên vai trò
                    <input
                      required
                      maxLength={100}
                      value={form.roleName}
                      onChange={(event) => setForm({ ...form, roleName: event.target.value })}
                      className="mt-2 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-600"
                    />
                  </label>
                  <label className="text-xs font-semibold text-gray-700 sm:col-span-2">
                    Mô tả
                    <textarea
                      maxLength={500}
                      rows={2}
                      value={form.description}
                      onChange={(event) => setForm({ ...form, description: event.target.value })}
                      className="mt-2 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-600"
                    />
                  </label>
                </div>

                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wide text-gray-700">
                        Permissions ({form.permissionCodes.length})
                      </h3>
                      {form.permissionCodes.length === 0 && (
                        <p className="mt-1 text-xs text-amber-700">
                          Chưa có quyền (No permissions). Vai trò sẽ được lưu với permissions: [].
                        </p>
                      )}
                    </div>
                    <input
                      value={searchPerm}
                      onChange={(event) => setSearchPerm(event.target.value)}
                      placeholder="Tìm quyền..."
                      aria-label="Tìm permissions"
                      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs outline-none focus:border-emerald-600 sm:w-56"
                    />
                  </div>
                  {Object.entries(permissionGroups).map(([moduleName, permissions]) => {
                    const matchingPermissions = permissions.filter((permission) => {
                      const query = searchPerm.trim().toLowerCase();
                      if (!query) return true;
                      return [
                        permission.permissionCode,
                        permission.permissionName,
                        permission.moduleName,
                        permission.description,
                      ].some((value) => value.toLowerCase().includes(query));
                    });
                    if (matchingPermissions.length === 0) return null;
                    return (
                      <fieldset key={moduleName} className="mb-3 overflow-hidden rounded-xl border border-gray-200">
                        <legend className="px-3 text-[10px] font-extrabold uppercase tracking-wide text-emerald-800">
                          {moduleName}
                        </legend>
                        <div className="divide-y divide-gray-100">
                          {matchingPermissions.map((permission) => (
                            <label key={permission.permissionCode} className="flex cursor-pointer items-start gap-3 p-3 hover:bg-gray-50">
                              <input
                                type="checkbox"
                                checked={formPermissionCodes.has(permission.permissionCode)}
                                onChange={() => togglePermission(permission.permissionCode)}
                                className="mt-0.5 size-4 accent-emerald-700"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <strong className="font-mono text-xs text-emerald-800">{permission.permissionCode}</strong>
                                  <span className="text-xs font-semibold text-gray-800">{permission.permissionName}</span>
                                </span>
                                <span className="mt-1 block text-[11px] text-gray-500">{permission.description || '—'}</span>
                              </span>
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    );
                  })}
                  {permissionCatalog.length === 0 && (
                    <p className="rounded-xl bg-gray-50 p-4 text-center text-xs text-gray-500">
                      Danh mục permissions hiện chưa có dữ liệu.
                    </p>
                  )}
                </div>
              </div>
            </form>
          ) : currentRole ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-5">
                <div>
                  <h2 className="text-base font-black text-gray-900">
                    Permissions của {currentRole.roleName} ({currentRole.roleCode})
                  </h2>
                  <p className="mt-0.5 text-xs text-gray-500">{currentRole.description || 'Không có mô tả.'}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => startEdit(currentRole)} className="rounded-xl border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50">
                    Sửa role
                  </button>
                  {currentRole.roleCode !== 'ADMIN' && (
                    <button type="button" onClick={() => void deleteRole(currentRole)} disabled={deleting} className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-60">
                      {deleting ? 'Đang xóa...' : 'Xóa role'}
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-col justify-between gap-3 border-b border-gray-100 p-5 sm:flex-row sm:items-center">
                <p className="text-xs text-gray-500">
                  {currentRole.permissions.length === 0
                    ? 'Chưa có quyền (No permissions)'
                    : `Tổng cộng ${currentRole.permissions.length} permission đang được gán.`}
                </p>
                <label className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-gray-400 sm:w-64">
                  <Icon name="search" size={14} />
                  <input
                    value={searchPerm}
                    onChange={(event) => setSearchPerm(event.target.value)}
                    placeholder="Tìm mã quyền..."
                    aria-label="Tìm permissions của role"
                    className="min-w-0 flex-1 text-xs text-gray-800 outline-none"
                  />
                </label>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50/80 text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                      <th className="px-5 py-3">Mã quyền</th>
                      <th className="px-4 py-3">Tên quyền</th>
                      <th className="px-4 py-3">Phân hệ</th>
                      <th className="px-5 py-3">Mô tả</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-xs">
                    {filteredPermissions.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-10 text-center font-semibold text-gray-400">
                          {currentRole.permissions.length === 0 ? 'Chưa có quyền (No permissions)' : 'No Data'}
                        </td>
                      </tr>
                    ) : (
                      filteredPermissions.map((permission) => (
                        <tr key={permission.permissionCode} className="hover:bg-gray-50/70">
                          <td className="px-5 py-3 font-mono font-bold text-emerald-700">{permission.permissionCode}</td>
                          <td className="px-4 py-3 font-bold text-gray-900">{permission.permissionName}</td>
                          <td className="px-4 py-3">
                            <span className="rounded bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-700">
                              {permission.moduleName}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-gray-600">{permission.description || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p role="status" className="p-10 text-center text-sm text-gray-500">
              {loading ? 'Đang tải dữ liệu...' : 'No Data'}
            </p>
          )}
        </section>
      </div>
      ) : (
        <div className="grid items-start grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-2xs lg:col-span-4">
            <div className="border-b border-gray-100 p-4">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-gray-800">
                Tài khoản ({accountTotalItems})
              </h2>
              <form
                className="mt-3 flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const search = accountSearchInput.trim();
                  setAccountSearch(search);
                  setAccountPage(1);
                  void loadAccounts(search, 1);
                }}
              >
                <input
                  value={accountSearchInput}
                  onChange={(event) => setAccountSearchInput(event.target.value)}
                  placeholder="Tìm tên, username hoặc email..."
                  aria-label="Tìm tài khoản"
                  className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2 text-xs outline-none focus:border-emerald-600"
                />
                <button type="submit" className="rounded-xl bg-gray-900 px-3 text-xs font-bold text-white">
                  Tìm
                </button>
              </form>
            </div>
            {accountError && (
              <div role="alert" className="m-3 flex items-center justify-between gap-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
                <span>{accountError}</span>
                <button type="button" onClick={() => void loadAccounts(accountSearch, accountPage)} className="shrink-0 font-semibold underline">
                  Thử lại
                </button>
              </div>
            )}
            {accountLoading ? (
              <p role="status" className="p-8 text-center text-xs text-gray-400">Đang tải tài khoản...</p>
            ) : accounts.length === 0 ? (
              <p role="status" className="p-8 text-center text-xs text-gray-400">Không tìm thấy tài khoản.</p>
            ) : (
              <div className="max-h-[560px] overflow-y-auto p-2">
                {accounts.map((account) => (
                  <button
                    key={account.userId}
                    type="button"
                    aria-pressed={selectedAccountId === account.userId}
                    onClick={() => {
                      setSelectedAccountId(account.userId);
                      setDraftRoleCodes(account.roles);
                      setAccountActionError('');
                      setAccountSuccess('');
                    }}
                    className={`mb-1 w-full rounded-xl border p-3 text-left transition-colors ${
                      selectedAccountId === account.userId
                        ? 'border-emerald-300 bg-emerald-50'
                        : 'border-transparent hover:bg-gray-50'
                    }`}
                  >
                    <strong className="block truncate text-xs text-gray-900">{account.fullName}</strong>
                    <span className="mt-1 block truncate text-[11px] text-gray-500">
                      @{account.username} · {account.email}
                    </span>
                    <span className="mt-2 flex flex-wrap gap-1">
                      {account.roles.map((roleCode) => (
                        <span key={roleCode} className="rounded bg-white px-1.5 py-0.5 font-mono text-[9px] text-gray-600 ring-1 ring-gray-200">
                          {roles.find((role) => role.roleCode === roleCode)?.roleName ?? roleCode}
                        </span>
                      ))}
                    </span>
                  </button>
                ))}
              </div>
            )}
            <div className="flex justify-end border-t border-gray-100 px-4 py-3">
              <Pagination page={accountPage} totalPages={accountTotalPages} disabled={accountLoading} onPageChange={page => {
                setAccountPage(page);
                void loadAccounts(accountSearch, page);
              }} />
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-2xs lg:col-span-8">
            {selectedAccount ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-5">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-black text-gray-900">{selectedAccount.fullName}</h2>
                    <p className="mt-1 truncate text-xs text-gray-500">
                      @{selectedAccount.username} · {selectedAccount.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={accountSaving || accountLoading || Boolean(accountError) || loading || Boolean(loadError) || draftRoleCodes.length === 0}
                    onClick={() => void saveAccountRoles()}
                    className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {accountSaving ? 'Đang lưu...' : 'Lưu vai trò'}
                  </button>
                </div>
                {accountSuccess && (
                  <p role="status" className="mx-5 mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                    {accountSuccess}
                  </p>
                )}
                {accountActionError && (
                  <p role="alert" className="mx-5 mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                    {accountActionError}
                  </p>
                )}
                {loadError && (
                  <div role="alert" className="mx-5 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                    <span>{loadError}</span>
                    <button type="button" onClick={() => void loadData()} className="font-semibold underline">
                      Thử tải role
                    </button>
                  </div>
                )}
                {draftRoleCodes.length === 0 && (
                  <p role="status" className="mx-5 mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                    Mỗi tài khoản phải giữ ít nhất một vai trò.
                  </p>
                )}
                <div className="space-y-2 p-5">
                  <p className="mb-3 text-xs text-gray-500">
                    Chọn các vai trò cho riêng tài khoản này. Vai trò khác của tài khoản không bị ảnh hưởng.
                  </p>
                  {roles.map((role) => (
                    <label key={role.roleCode} className="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-3 hover:bg-gray-50">
                      <input
                        type="checkbox"
                        checked={draftRoleCodes.includes(role.roleCode)}
                        onChange={() => toggleAccountRole(role.roleCode)}
                        disabled={accountSaving}
                        className="mt-0.5 size-4 accent-emerald-700"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <strong className="text-xs text-gray-900">{role.roleName}</strong>
                          <span className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] text-gray-600">{role.roleCode}</span>
                        </span>
                        <span className="mt-1 block text-[11px] text-gray-500">{role.description || 'Không có mô tả.'}</span>
                      </span>
                    </label>
                  ))}
                  {!loading && roles.length === 0 && (
                    <p role="status" className="rounded-xl bg-gray-50 p-5 text-center text-xs text-gray-500">
                      Không có vai trò khả dụng.
                    </p>
                  )}
                </div>
              </>
            ) : (
              <p role="status" className="p-10 text-center text-sm text-gray-500">
                {accountLoading ? 'Đang tải tài khoản...' : 'Chọn một tài khoản để quản lý vai trò.'}
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
