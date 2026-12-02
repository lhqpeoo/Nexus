import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { isPortalRole, roleLabels } from '../../types/auth';
import { navigateToPath } from '../ui/RouterShim';

function roleLabel(roleCode: string): string {
  return isPortalRole(roleCode) ? roleLabels[roleCode] : roleCode;
}

export function RoleSwitcher() {
  const { session, switchRole } = useAuth();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const roles = Array.from(new Set(session?.user.availableRoles ?? []));
  const activeRole = session?.user.activeRole ?? '';

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  if (roles.length < 2) return null;

  const chooseRole = async (roleCode: string) => {
    setOpen(false);
    if (roleCode === activeRole || switching) return;
    setSwitching(true);
    try {
      await switchRole(roleCode);
      toast.success(`Đã chuyển sang ${roleLabel(roleCode)}.`);
      navigateToPath(isPortalRole(roleCode) ? `/${roleCode.toLowerCase()}` : '/');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể chuyển vai trò.');
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Vai trò hiện tại: ${roleLabel(activeRole)}`}
        disabled={switching}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex max-w-[150px] items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs font-semibold text-gray-700 shadow-sm transition-colors hover:border-emerald-300 hover:bg-emerald-50 disabled:opacity-60 sm:max-w-[190px]"
      >
        <span className="size-1.5 shrink-0 rounded-full bg-emerald-600" />
        <span className="truncate">{switching ? 'Đang chuyển…' : roleLabel(activeRole)}</span>
        <svg className="size-3.5 shrink-0 text-gray-400" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path fillRule="evenodd" d="M5.22 7.47a.75.75 0 0 1 1.06 0L10 11.19l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 8.53a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Chuyển vai trò"
          className="absolute right-0 z-[70] mt-2 w-56 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-gray-200 bg-white p-1.5 shadow-xl"
        >
          <p className="px-2.5 py-2 text-[10px] font-bold uppercase tracking-wider text-gray-400">Vai trò được cấp</p>
          {roles.map((roleCode) => {
            const selected = roleCode === activeRole;
            return (
              <button
                key={roleCode}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                disabled={switching || selected}
                onClick={() => void chooseRole(roleCode)}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2.5 text-left text-xs transition-colors ${
                  selected ? 'bg-emerald-50 font-bold text-emerald-800' : 'text-gray-700 hover:bg-gray-50'
                } disabled:cursor-default`}
              >
                <span className="min-w-0">
                  <span className="block truncate">{roleLabel(roleCode)}</span>
                  {roleCode !== roleLabel(roleCode) && (
                    <span className="mt-0.5 block truncate font-mono text-[10px] text-gray-400">{roleCode}</span>
                  )}
                </span>
                {selected && <span aria-hidden="true" className="text-emerald-700">✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
