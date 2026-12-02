import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Icon } from '../common/primitives';
import { NotificationBell } from '../common/NotificationBell';
import { RoleSwitcher } from './RoleSwitcher';
import { Link, useRoutePath } from '../ui/RouterShim';
import type { IconName } from '../../types/presentation';
import { usePageEntryMotion } from '../../hooks/use-page-entry-motion';

export interface WorkspaceNavGroup {
  group: string;
  items: { label: string; icon: IconName; href: string; aliases?: string[]; badge?: number }[];
}

interface WorkspacePortalShellProps {
  children: ReactNode;
  role: 'admin' | 'seller' | 'support';
  nav: WorkspaceNavGroup[];
  roleTitle: string;
  accountFallback: string;
  emailFallback: string;
  searchPlaceholder: string;
  headerActions?: ReactNode;
  profileHref?: string;
  onLogout?: () => Promise<void>;
}

export function WorkspacePortalShell({ children, role, nav, roleTitle, accountFallback, emailFallback, searchPlaceholder, headerActions, profileHref, onLogout }: WorkspacePortalShellProps) {
  const { session, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const mobileMenu = useRef<HTMLDialogElement>(null);
  const path = useRoutePath();
  const currentPath = path.split('?')[0] || '/' + role;
  const pageMotion = usePageEntryMotion(role === 'admin' ? currentPath : path);
  const menuId = role + '-mobile-menu';
  const isCurrent = (item: WorkspaceNavGroup['items'][number]) =>
    [item.href, ...(item.aliases ?? [])].some(href => currentPath === href ||
      (href === '/' + role ? role === 'admin' && currentPath === '/' : currentPath.startsWith(href + '/')));
  useEffect(() => { setMobileMenuOpen(false); setUserDropdownOpen(false); }, [currentPath]);
  useEffect(() => {
    if (!mobileMenuOpen) { mobileMenu.current?.close(); return; }
    const element = mobileMenu.current;
    const previousOverflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = 'hidden';
    const media = window.matchMedia('(min-width: 1024px)');
    const closeOnDesktop = () => { if (media.matches) setMobileMenuOpen(false); };
    media.addEventListener('change', closeOnDesktop);
    return () => { element?.close(); document.body.style.overflow = previousOverflow; media.removeEventListener('change', closeOnDesktop); };
  }, [mobileMenuOpen]);

  async function handleLogout() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await (onLogout ?? logout)();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể đăng xuất.');
    } finally {
      setBusy(false);
    }
  }

  const accountName = session?.user?.name || accountFallback;
  const accountEmail = session?.user?.email || session?.user?.username || emailFallback;
  const initials = accountName
    .split(' ')
    .filter(Boolean)
    .map(w => w[0])
    .slice(-2)
    .join('')
    .toUpperCase() || 'VN';

  return (
    <div className="flex min-h-screen bg-[#f4f8f6] text-[#111827] font-sans antialiased">
      {/* SIDEBAR */}
      <aside
        data-expanded={sidebarExpanded}
        onPointerEnter={event => { if (event.pointerType === 'mouse') setSidebarExpanded(true); }}
        onPointerLeave={event => { if (event.pointerType === 'mouse' && !event.currentTarget.querySelector(':focus-visible')) setSidebarExpanded(false); }}
        onFocusCapture={event => { if (event.target.matches(':focus-visible')) setSidebarExpanded(true); }}
        onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setSidebarExpanded(false); }}
        className={`group/workspace-sidebar hidden overflow-hidden bg-[#061a12] border-r border-[#103022] fixed inset-y-0 left-0 lg:flex flex-col z-40 select-none transition-[width,box-shadow] duration-300 ease-out motion-reduce:transition-none ${sidebarExpanded ? 'w-[260px] shadow-2xl shadow-emerald-950/20' : 'w-[72px]'}`}
      >
        {/* Brand / Logo */}
        <Link to={"/" + role} aria-label="Trang tổng quan Nexus" className="h-[74px] shrink-0 px-4 flex items-center gap-3 border-b border-[#123125] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-400">
          <div className="w-9 h-9 shrink-0 rounded-lg bg-[#059669] text-white flex items-center justify-center font-black text-lg shadow-md shadow-emerald-950/40">
            N
          </div>
          <div className="max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-[max-width,opacity] duration-300 group-data-[expanded=true]/workspace-sidebar:max-w-44 group-data-[expanded=true]/workspace-sidebar:opacity-100 motion-reduce:transition-none">
            <div className="font-extrabold text-[15px] tracking-wider text-white flex items-center gap-1.5">
              NEXUS
            </div>
            <div className="text-[9.5px] font-bold text-[#5fa386] tracking-widest uppercase">
              {role} Portal
            </div>
          </div>
        </Link>

        {/* Navigation list */}
        <nav aria-label={role === "admin" ? "Điều hướng quản trị" : "Điều hướng công việc"} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3.5 py-4 space-y-0.5 group-data-[expanded=true]/workspace-sidebar:space-y-5 scrollbar-thin scrollbar-thumb-[#163b2d]">
          {nav.map(group => (
            <div key={group.group} className="transition-[margin] duration-300 ease-out motion-reduce:transition-none">
              <div className="h-0 overflow-hidden whitespace-nowrap px-3 mb-0 text-[10px] font-extrabold tracking-wider text-[#45695a] uppercase opacity-0 transition-[height,margin,opacity] duration-300 ease-out group-data-[expanded=true]/workspace-sidebar:h-4 group-data-[expanded=true]/workspace-sidebar:mb-1.5 group-data-[expanded=true]/workspace-sidebar:opacity-100 motion-reduce:transition-none">
                {group.group}
              </div>
              <div className="space-y-0.5">
                {group.items.map(item => {
                  const isActive = isCurrent(item);
                  return (
                    <Link
                      key={item.label}
                      to={item.href}
                      title={item.label}
                      aria-label={item.label}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-semibold transition-all ${
                        isActive
                          ? 'bg-[#059669] text-white shadow-sm shadow-emerald-950/50'
                          : 'text-[#8da59a] hover:text-white hover:bg-[#0c271c]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3 [&>svg]:shrink-0">
                        <Icon name={item.icon} size={16} />
                        <span className="max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-[max-width,opacity] duration-300 group-data-[expanded=true]/workspace-sidebar:max-w-44 group-data-[expanded=true]/workspace-sidebar:opacity-100 motion-reduce:transition-none">{item.label}</span>
                      </div>
                      {item.badge != null && !isActive && <span className="hidden shrink-0 rounded-full bg-emerald-900 px-1.5 text-[10px] text-emerald-100 group-data-[expanded=true]/workspace-sidebar:inline">{item.badge}</span>}
                      {isActive && (
                        <svg className="hidden w-3.5 h-3.5 shrink-0 text-white/80 group-data-[expanded=true]/workspace-sidebar:block" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                        </svg>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Sidebar Footer User Info */}
        <div className="shrink-0 overflow-hidden border-t border-[#123125] p-3.5 bg-[#05150f] flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#10b981] text-white text-xs font-black flex items-center justify-center shrink-0 border border-emerald-400/30">
              {initials}
            </div>
            <div className="min-w-0 max-w-0 overflow-hidden opacity-0 transition-[max-width,opacity] duration-300 group-data-[expanded=true]/workspace-sidebar:max-w-40 group-data-[expanded=true]/workspace-sidebar:opacity-100 motion-reduce:transition-none">
              <div className="text-xs font-bold text-white truncate">{accountName}</div>
              <div className="text-[10.5px] text-[#719585] truncate">{roleTitle}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            disabled={busy}
            title="Đăng xuất"
            className="hidden shrink-0 p-1.5 text-[#8da59a] hover:text-rose-400 hover:bg-[#0c271c] rounded-lg transition-colors cursor-pointer group-data-[expanded=true]/workspace-sidebar:block"
          >
            <Icon name="logout" size={17} />
          </button>
        </div>
      </aside>

      <dialog ref={mobileMenu} id={menuId} aria-labelledby={menuId + '-title'}
        onCancel={() => setMobileMenuOpen(false)}
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(85vw,320px)] max-w-none overflow-y-auto border-0 bg-[#061a12] p-4 text-white backdrop:bg-slate-950/50">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 id={menuId + '-title'} className="font-semibold">NEXUS · {roleTitle}</h2>
          <button aria-label="Đóng menu" onClick={() => setMobileMenuOpen(false)} className="rounded-lg border border-white/20 px-3 py-2">×</button>
        </div>
        <nav aria-label="Điều hướng công việc" className="space-y-4">{nav.map(group => <div key={group.group}>
          <p className="mb-2 text-xs text-emerald-200/70">{group.group}</p>
          <div className="space-y-1">{group.items.map(item => <Link key={item.href} to={item.href}
            onClick={() => setMobileMenuOpen(false)} aria-current={isCurrent(item) ? 'page' : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm ${isCurrent(item) ? 'bg-emerald-600 text-white' : 'text-emerald-50 hover:bg-white/10'}`}>
            <Icon name={item.icon} size={17} />{item.label}
            {item.badge != null && <span className="ml-auto text-xs opacity-80">{item.badge}</span>}
          </Link>)}</div>
        </div>)}</nav>
      </dialog>

      {/* RIGHT COLUMN (Header + Content) */}
      <div className={`flex-1 flex flex-col min-w-0 transition-[margin-left] duration-300 ease-out motion-reduce:transition-none ${sidebarExpanded ? 'lg:ml-[260px]' : 'lg:ml-[72px]'}`}>
        {/* TOPBAR HEADER */}
        <header className="h-[64px] bg-white border-b border-gray-200/70 sticky top-0 z-30 px-4 sm:px-6 flex items-center justify-between gap-3">
          <button aria-label={role === "admin" ? "Mở menu quản trị" : "Mở menu"} aria-controls={menuId} aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen(true)} className="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 lg:hidden">☰ Menu</button>
          {/* Quick Search */}
          <div className="hidden min-w-0 flex-1 sm:block lg:max-w-96">
            <div className="relative flex items-center">
              <div className="absolute left-3 text-gray-400 pointer-events-none">
                <Icon name="search" size={15} />
              </div>
              <input
                type="text"
                aria-label="Tìm kiếm nhanh"
                placeholder={searchPlaceholder}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-gray-50 border border-gray-200 rounded-lg text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:bg-white transition-all"
              />
            </div>
          </div>

          {/* Right Controls (Aligned strictly with SRS v1.0) */}
          <div className="flex items-center gap-3">
            {/* Quick Actions */}
            {headerActions}
            <NotificationBell active={currentPath === '/' + role + '/notifications'} />
            <RoleSwitcher />

            <div className="h-5 w-px bg-gray-200" />

            {/* Admin Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserDropdownOpen(open => !open)}
                aria-label="Tài khoản"
                aria-expanded={userDropdownOpen}
                className="flex items-center gap-2.5 hover:bg-gray-50 p-1 rounded-lg transition-colors cursor-pointer"
              >
                <div className="w-7 h-7 rounded-full bg-gray-100 border border-gray-300 text-gray-700 font-bold text-xs flex items-center justify-center">
                  {initials}
                </div>
                <div className="hidden md:block text-left text-xs font-semibold text-gray-800">
                  {role === 'seller' ? accountName : roleTitle}
                </div>
                <svg className="w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {userDropdownOpen && (
                <div className="absolute right-0 mt-2 w-52 bg-white border border-gray-200 rounded-xl shadow-lg py-1 z-50 text-xs">
                  <div className="px-3.5 py-2.5 border-b border-gray-100">
                    <p className="font-semibold text-gray-800 truncate">{accountName}</p>
                    <p className="text-gray-400 text-[11px] truncate">{accountEmail}</p>
                  </div>
                  {profileHref && <Link to={profileHref} onClick={() => setUserDropdownOpen(false)} className="flex items-center gap-2 px-3.5 py-2.5 font-medium text-slate-700 hover:bg-slate-50">
                    <Icon name="user" size={14} /> Cài đặt hồ sơ
                  </Link>}
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={busy}
                    className="w-full flex items-center gap-2 px-3.5 py-2.5 text-rose-600 hover:bg-rose-50 text-left font-medium cursor-pointer"
                  >
                    <Icon name="logout" size={14} /> Đăng xuất
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* PAGE CONTENT */}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {error && (
            <div className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center justify-between">
              <span>{error}</span>
              <button type="button" onClick={() => setError('')} className="text-rose-500 font-bold">✕</button>
            </div>
          )}
          <div ref={pageMotion}>{children}</div>
        </main>
      </div>
    </div>
  );
}
