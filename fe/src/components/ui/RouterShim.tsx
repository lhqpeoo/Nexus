import React, { useCallback, useEffect, useState } from 'react';

export interface LinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  to: string;
  replace?: boolean;
}

const NAVIGATE_EVENT = 'nexus:navigate';

export function normalizeRoutePath(rawTarget: string): string {
  const trimmed = (rawTarget || '/').trim();
  if (!trimmed || trimmed === '#' || trimmed === '#/') return '/';
  let cleaned = trimmed;
  if (cleaned.startsWith('#/')) {
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith('#')) {
    cleaned = `/${cleaned.slice(1)}`;
  } else if (!cleaned.startsWith('/')) {
    cleaned = `/${cleaned}`;
  }
  const [rawPath = '/', query = ''] = cleaned.split('?');
  const normalizedPath =
    rawPath.length > 1 && rawPath.endsWith('/') ? rawPath.replace(/\/+$/, '') : rawPath || '/';
  return query ? `${normalizedPath}?${query}` : normalizedPath;
}

export function getCurrentRoutePath(): string {
  if (typeof window === 'undefined') return '/';
  const rawHash = window.location.hash;
  if (rawHash && rawHash.length > 0) {
    const cleanFromHash = normalizeRoutePath(rawHash);
    window.history.replaceState(null, '', cleanFromHash);
    return cleanFromHash;
  }
  const pathname = window.location.pathname || '/';
  const search = window.location.search || '';
  return normalizeRoutePath(`${pathname}${search}`);
}

export function navigateToPath(to: string, options?: { replace?: boolean }): void {
  if (typeof window === 'undefined') return;
  const target = normalizeRoutePath(to);
  const current = `${window.location.pathname || '/'}${window.location.search || ''}`;
  const currentPath = window.location.pathname || '/';
  const targetPath = target.split('?')[0] || '/';
  if (options?.replace) {
    window.history.replaceState(null, '', target);
  } else if (target !== current || window.location.hash) {
    window.history.pushState(null, '', target);
  }
  if (targetPath !== currentPath) {
    window.scrollTo({ top: 0, left: 0 });
  }
  window.dispatchEvent(new CustomEvent(NAVIGATE_EVENT, { detail: target }));
}

let globalInterceptorInstalled = false;

export function ensureCleanRouterInterceptor(): void {
  if (typeof window === 'undefined' || globalInterceptorInstalled) return;
  globalInterceptorInstalled = true;

  // Strip initial `#` if present on boot
  if (window.location.hash && window.location.hash.length > 0) {
    const clean = normalizeRoutePath(window.location.hash);
    window.history.replaceState(null, '', clean);
  }

  // Convert any legacy `window.location.hash = ...` mutations into clean History API URLs
  window.addEventListener('hashchange', () => {
    const rawHash = window.location.hash;
    if (rawHash && rawHash.length > 0) {
      const clean = normalizeRoutePath(rawHash);
      window.history.replaceState(null, '', clean);
      window.dispatchEvent(new CustomEvent(NAVIGATE_EVENT, { detail: clean }));
    }
  });

  // Intercept clicks on `<a href="#/...">` or internal same-origin links for instant SPA navigation
  document.addEventListener('click', (event: MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest?.('a');
    if (!anchor) return;
    if (anchor.target && anchor.target !== '_self') return;
    if (anchor.hasAttribute('download')) return;

    const rawHref = anchor.getAttribute('href');
    if (!rawHref) return;

    if (rawHref.startsWith('#')) {
      event.preventDefault();
      navigateToPath(rawHref);
      return;
    }

    if (rawHref.startsWith('/') && !rawHref.startsWith('//') && !rawHref.startsWith('/api/')) {
      event.preventDefault();
      navigateToPath(rawHref);
    }
  });
}

ensureCleanRouterInterceptor();

export function useRoutePath(): string {
  const [path, setPath] = useState<string>(() => getCurrentRoutePath());

  useEffect(() => {
    ensureCleanRouterInterceptor();
    const sync = () => setPath(getCurrentRoutePath());
    window.addEventListener('popstate', sync);
    window.addEventListener(NAVIGATE_EVENT, sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(NAVIGATE_EVENT, sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  return path;
}

export const Link = React.forwardRef<HTMLAnchorElement, LinkProps>(
  ({ to, replace, onClick, children, ...rest }, ref) => {
    const href = normalizeRoutePath(to);

    const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
      onClick?.(event);
      if (event.defaultPrevented) return;
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      navigateToPath(href, { replace });
    };

    return (
      <a ref={ref} href={href} onClick={handleClick} {...rest}>
        {children}
      </a>
    );
  },
);

Link.displayName = 'Link';

export function useNavigate() {
  return useCallback((to: string | number, options?: { replace?: boolean }) => {
    if (typeof to === 'number') {
      window.history.go(to);
      return;
    }
    navigateToPath(to, options);
  }, []);
}

export function useParams<T extends Record<string, string | undefined> = Record<string, string | undefined>>(): T {
  const path = useRoutePath();
  const [pathname, query = ''] = path.split('?');
  const searchParams = new URLSearchParams(query);
  const segments = pathname.split('/').filter(Boolean);

  const idFromQuery = searchParams.get('id') ?? searchParams.get('auction_id') ?? undefined;
  let idFromPath: string | undefined;
  const auctionsIdx = segments.findIndex((seg) => seg.toLowerCase() === 'auctions');
  if (auctionsIdx !== -1 && segments[auctionsIdx + 1] && segments[auctionsIdx + 1] !== 'create') {
    idFromPath = decodeURIComponent(segments[auctionsIdx + 1]!);
  }

  const resolvedId = idFromPath ?? idFromQuery;
  return {
    id: resolvedId,
    auctionId: resolvedId,
    auction_id: resolvedId,
  } as unknown as T;
}
