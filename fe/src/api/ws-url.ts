const DEFAULT_PROD_WS_ORIGIN = 'wss://nexus-6ld6.onrender.com';

export function buildWsUrl(path: string): string {
  const configuredOrigin = (import.meta.env.VITE_WS_ORIGIN as string | undefined)?.trim();
  if (configuredOrigin) {
    const normalized = configuredOrigin
      .replace(/^http:\/\//i, 'ws://')
      .replace(/^https:\/\//i, 'wss://')
      .replace(/\/+$/, '');
    return `${normalized}${path}`;
  }

  const isLocalHost =
    import.meta.env.DEV ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (isLocalHost) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}${path}`;
  }

  return `${DEFAULT_PROD_WS_ORIGIN}${path}`;
}
