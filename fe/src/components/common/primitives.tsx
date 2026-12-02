import { tailwindClasses } from "../../styles/tailwind-variants";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { type IconName } from "../../types/presentation";

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    user: <><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/></>,
    shield: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/></>,
    box: <><path d="m21 8-9 5-9-5"/><path d="m3 8 9-5 9 5v8l-9 5-9-5Z"/><path d="M12 13v8"/></>,
    tag: <><path d="M20.6 13.6 11 23.2 1.8 14V4.8H11Z"/><circle cx="7" cy="10" r="1"/></>,
    bag: <><path d="M6 8V6a6 6 0 0 1 12 0v2"/><path d="M3 8h18l-1 14H4Z"/></>,
    gavel: <><path d="m14 13-5-5 4-4 5 5ZM4 20l8-8M2 22h9"/></>,
    warehouse: <><path d="m3 10 9-6 9 6v11H3Z"/><path d="M7 21v-7h10v7M7 10h.01M12 10h.01M17 10h.01"/></>,
    truck: <><path d="M3 6h11v12H3Z"/><path d="M14 10h4l3 3v5h-7Z"/><circle cx="7" cy="19" r="2"/><circle cx="18" cy="19" r="2"/></>,
    star: <path d="m12 2 3 6 7 .9-5 4.8 1.3 7-6.3-3.3-6.3 3.3 1.3-7-5-4.8L9 8Z"/>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
    activity: <><path d="M3 3v18h18"/><path d="m6 16 4-5 3 3 5-7"/></>,
    refresh: <><path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M7.8 7.8A7 7 0 0 1 19.5 10M4.5 14A7 7 0 0 0 16.2 16.2"/></>,
    send: <><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></>,
    refund: <><path d="M3 8v5h5"/><path d="M5.5 17a8 8 0 1 0 .4-10.4L3 9"/><path d="M12 7v10M15 9.5c-.7-1-1.7-1.5-3-1.5-1.7 0-3 1-3 2.3 0 3.7 6 1.7 6 5.4 0 1.3-1.3 2.3-3 2.3-1.3 0-2.4-.5-3-1.5"/></>,
    server: <><rect x="3" y="4" width="18" height="6" rx="1"/><rect x="3" y="14" width="18" height="6" rx="1"/><path d="M7 7h.01M7 17h.01M11 7h7M11 17h7"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.6v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/></>,
    ticket: <><path d="M3 6h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4Z"/><path d="M12 8v8"/></>,
    message: <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z"/>,
    alert: <><path d="M12 3 2 21h20Z"/><path d="M12 9v5M12 18h.01"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>,
    plus: <path d="M12 5v14M5 12h14"/>,
    arrow: <path d="M5 12h14m-5-5 5 5-5 5"/>,
    check: <path d="m5 12 4 4L19 6"/>,
    copy: <><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10a1 1 0 0 0 1 1h1"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    external: <><path d="M15 3h6v6M10 14 21 3"/><path d="M18 13v8H3V6h8"/></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3"/><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/></>,
    list: <><path d="M5 3h11l3 3v15H5Z"/><path d="M16 3v4h4M9 11h6M9 15h6M9 19h4"/></>,
    x: <><path d="M6 6l12 12M18 6 6 18"/></>,
    eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12"/><circle cx="12" cy="12" r="3"/></>,
    "eye-off": <><path d="m3 3 18 18"/><path d="M10.6 6.2A10.8 10.8 0 0 1 12 6c6.5 0 10 6 10 6a18 18 0 0 1-2.1 2.8M6.6 6.6C3.6 8.3 2 12 2 12s3.5 6 10 6a10.7 10.7 0 0 0 4.1-.8M9.9 9.9a3 3 0 0 0 4.2 4.2"/></>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
    home: <><path d="m3 11 9-8 9 8"/><path d="M5 10v11h14V10M9 21v-7h6v7"/></>,
    cart: <><path d="M3 3h2l2 13h11l3-9H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></>,
  };
  return <svg data-ui="icon" className={"[[data-ui~=shipment-list-route]_&]:[flex:0_0_auto] [[data-ui~=shipment-list-route]_&]:[color:#0f766e] [[data-ui~=shipment-route]>&]:[justify-self:center] [[data-ui~=shipment-route]>&]:[color:#16835d] [[data-ui~=category-card]>&]:[grid-column:3] [[data-ui~=category-card]>&]:[grid-row:1/3] [[data-ui~=category-card]>&]:[color:#8b98ab] [[data-ui~=buyer-cart-continue]_&]:[transform:rotate(180deg)] [[data-ui~=buyer-cart-summary-title]_&]:[color:#16835d] [[data-ui~=buyer-order-card-head]_&]:[color:#16835d] [[data-ui~=buyer-order-card-foot]_[data-ui~=btn]_&]:ml-[2px] [[data-ui~=buyer-order-detail-heading]_[data-ui~=btn-secondary]_&]:[transform:rotate(180deg)] [[data-ui~=buyer-order-detail-actions]_[data-ui~=btn-primary]_&]:[transform:rotate(180deg)] [[data-ui~=buyer-order-progress-note]_&]:[color:#16835d] [[data-ui~=buyer-order-shipping-note]_&]:[color:#16835d] [[data-ui~=buyer-shell]_[data-ui~=category-card]>&]:hidden [[data-ui~=buyer-shell]_[data-ui~=storefront]_[data-ui~=category-card]>&]:[color:#77a593] [[data-ui~=product-purchase-note]_&]:[flex:0_0_auto] [[data-ui~=product-purchase-note]_&]:[color:#16835d] [[data-ui~=auction-detail-rules]_span_&]:[flex:0_0_auto] [[data-ui~=auction-detail-rules]_span_&]:[color:#16835d] [[data-ui~=auction-detail-rules]_span_&]:mt-[1px] [[data-ui~=buyer-trust]>div>&]:[color:#7ce2b9] [[data-ui~=buyer-profile-sidebar]_nav_button>&:first-child]:[color:#78869b] [[data-ui~=buyer-profile-logout]_&]:[color:#c93640] [[data-ui~=buyer-profile-session-test]_&]:[color:#78869b] [[data-ui~=buyer-profile-sidebar]_nav_button>&:last-child]:[color:#a4aebb] [[data-ui~=buyer-profile-sidebar]_nav_button[data-ui~=active]_&]:[color:#16835d] [[data-ui~=buyer-profile-form]_label>div>&:last-child]:[color:#16835d] [[data-ui~=auction-history-title]_h2_&]:[color:#16835d] [[data-ui~=risk-actions]_&]:w-[13px] [[data-ui~=risk-actions]_&]:h-[13px] [[data-ui~=product-actions]_&]:w-[12px] [[data-ui~=product-actions]_&]:h-[12px] [[data-ui~=seller-shipment-card-title]_h2_&]:[color:#16835d] [[data-ui~=seller-auction-actions]_&]:w-[13px] [[data-ui~=seller-auction-actions]_&]:h-[13px] [[data-ui~=seller-order-card-title]_h2_&]:[color:#16835d] [[data-ui~=inventory-ledger-title]_h2_&]:[color:#16835d] [[data-ui~=seller-product-stats]_&]:absolute [[data-ui~=seller-product-stats]_&]:right-[14px] [[data-ui~=seller-product-stats]_&]:top-[14px] [[data-ui~=seller-product-stats]_&]:p-[6px] [[data-ui~=seller-product-stats]_&]:[box-sizing:content-box] [[data-ui~=seller-product-stats]_&]:[color:#16835d] [[data-ui~=seller-product-stats]_&]:[background:#e8f7f0] [[data-ui~=seller-product-stats]_&]:rounded-[7px] [[data-ui~=seller-product-actions]_&]:w-[13px] [[data-ui~=seller-product-actions]_&]:h-[13px] [[data-ui~=seller-card-title]>span_&]:[color:#16835d] [[data-ui~=order-actions]_&]:w-[12px] [[data-ui~=order-actions]_&]:h-[12px] [[data-ui~=admin-shell-theme]_[data-ui~=sidebar-user]>&]:[color:#9fb5ad] [[data-ui~=system-config-shell]_[data-ui~=sidebar-user]>&]:[color:#9dabc0] [[data-ui~=config-floating-save]>div>&]:[color:#8fb3ff] [[data-ui~=system-config-shell]_[data-ui~=config-floating-save]>div>&]:[color:#7ce2b9] [[data-ui~=admin-event-operator]_&]:[flex:0_0_auto] [[data-ui~=admin-event-operator]_&]:[color:#718096]"} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export function Button({ children, variant = "primary", icon, onClick, disabled = false, type }: { children: ReactNode; variant?: "primary" | "secondary" | "ghost" | "danger" | "danger-outline"; icon?: IconName; onClick?: () => void; disabled?: boolean; type?: "button" | "submit" }) {
  return <button type={type} data-ui={`btn btn-${variant}`} className={"cursor-pointer " + tailwindClasses(`btn btn-${variant}`)} onClick={onClick} disabled={disabled}>{icon && <Icon name={icon} size={16}/>}<span>{children}</span></button>;
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "success" | "warning" | "danger" | "info" | "blue" | "neutral" }) {
  return <span data-ui={`badge badge-${tone}`} className={tailwindClasses(`badge badge-${tone}`)}><span data-ui="badge-dot" className={"w-[5px] h-[5px] rounded-[50%] [background:currentColor]"}/>{children}</span>;
}

export function RowActionMenu({ id, items, openUp = false }: { id: string; items: { label: string; onSelect?: () => void; tone?: "default" | "danger" }[]; openUp?: boolean }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const closeOtherMenus = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== id) setOpen(false);
    };
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (open && menuRef.current && !menuRef.current.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("nexus-row-menu-open", closeOtherMenus);
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("nexus-row-menu-open", closeOtherMenus);
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [id, open]);
  const toggleMenu = () => {
    if (!open) window.dispatchEvent(new CustomEvent("nexus-row-menu-open", { detail: id }));
    setOpen(current => !current);
  };
  return <div data-ui={`row-action-menu ${open ? "open" : ""} ${openUp ? "open-up" : ""}`} className={tailwindClasses(`row-action-menu ${open ? "open" : ""} ${openUp ? "open-up" : ""}`)} ref={menuRef} onClick={event => event.stopPropagation()}>
    <button data-ui={`row-action-trigger ${open ? "active" : ""}`} className={"cursor-pointer " + tailwindClasses(`row-action-trigger ${open ? "active" : ""}`)} onClick={toggleMenu} aria-label={`Mở thao tác ${id}`} aria-expanded={open}><Icon name="more"/></button>
    {open && <div data-ui="row-action-popover" className={"absolute z-[40] right-[0] top-[36px] w-[max-content] min-w-[180px] p-[5px] [border:1px_solid_#dfe5ed] rounded-[7px] [background:white] [box-shadow:0_8px_22px_rgba(28,45,72,.14)] [[data-ui~=row-action-menu][data-ui~=open-up]_&]:top-[auto] [[data-ui~=row-action-menu][data-ui~=open-up]_&]:bottom-[36px] [&_button]:block [&_button]:w-[100%] [&_button]:[border:0] [&_button]:rounded-[5px] [&_button]:[background:transparent] [&_button]:[color:#48566d] [&_button]:p-[8px_9px] [&_button]:text-left [&_button]:text-[9px] [&_button]:whitespace-nowrap [&_button:hover]:[color:#16835d] [&_button:hover]:[background:#eef8f3]"} role="menu">{items.map(item => <button data-ui={item.tone === "danger" ? "danger" : ""} className={"cursor-pointer " + tailwindClasses(item.tone === "danger" ? "danger" : "")} key={item.label} role="menuitem" onClick={() => { item.onSelect?.(); setOpen(false); }}>{item.label}</button>)}</div>}
  </div>;
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return <button data-ui={`toggle ${checked ? "on" : ""}`} className={"cursor-pointer " + tailwindClasses(`toggle ${checked ? "on" : ""}`)} onClick={onChange} aria-label={label}><span/></button>;
}
