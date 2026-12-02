import { Children, cloneElement, isValidElement, useLayoutEffect, useState, type ReactNode } from 'react';

function numericText(text: string) {
  const match = text.match(/^(\s*[≥≤]?\s*)([-+]?\d[\d.,]*)(\s*[%₫đ]?\s*)$/);
  if (!match) return null;
  const raw = match[2];
  const decimal = raw.includes(',') && raw.includes('.')
    ? (raw.lastIndexOf(',') > raw.lastIndexOf('.') ? ',' : '.')
    : /[.,]\d{1,2}$/.test(raw) ? raw.includes(',') ? ',' : '.' : '';
  const normalized = decimal ? raw.split(decimal)[0].replace(/[.,]/g, '') + '.' + raw.split(decimal)[1] : raw.replace(/[.,]/g, '');
  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  const decimals = decimal ? raw.split(decimal)[1].length : 0;
  const locale = decimal === '.' || (!decimal && raw.includes(',')) ? 'en-US' : 'vi-VN';
  return { value, format: (progress: number) => match[1] + (value * progress).toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + match[3] };
}

function hasNumericValue(children: ReactNode): boolean {
  return Children.toArray(children).some(child => {
    if (typeof child === 'number' || typeof child === 'string') return Boolean(numericText(String(child))?.value);
    return isValidElement<{ children?: ReactNode }>(child) && hasNumericValue(child.props.children);
  });
}

export function animateStatContent(children: ReactNode, progress: number): ReactNode {
  return Children.map(children, child => {
    if (typeof child === 'number' || typeof child === 'string') {
      const number = numericText(String(child));
      return progress === 1 || !number ? child : number.format(progress);
    }
    if (isValidElement<{ children?: ReactNode }>(child) && child.props.children !== undefined) {
      return cloneElement(child, undefined, animateStatContent(child.props.children, progress));
    }
    return child;
  });
}

export function AdminAnimatedStat({ children }: { children: ReactNode }) {
  const [progress, setProgress] = useState(1);
  const hasNumber = hasNumericValue(children);
  useLayoutEffect(() => {
    if (!hasNumber || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    setProgress(0);
    let frame: number;
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= now;
      const elapsed = Math.min((now - start) / 1400, 1);
      setProgress(1 - Math.pow(1 - elapsed, 3));
      if (elapsed < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [hasNumber]);
  return <span>{animateStatContent(children, progress)}</span>;
}
