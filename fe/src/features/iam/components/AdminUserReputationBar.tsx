import { useEffect, useRef, useState } from 'react';

export function AdminUserReputationBar({ score }: { score: number }) {
  const target = useRef(score);
  target.current = score;
  const [display, setDisplay] = useState(0);
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setFinished(true);
      return;
    }
    let frame: number;
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= now;
      const progress = Math.min((now - start) / 1400, 1);
      setDisplay(Math.round(target.current * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) frame = window.requestAnimationFrame(tick);
      else setFinished(true);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const current = finished ? score : display;
  const fill = score >= 70 ? 'bg-emerald-200' : score >= 50 ? 'bg-teal-200' : score >= 40 ? 'bg-amber-200' : 'bg-rose-200';
  return <div role="meter" aria-label="Điểm uy tín" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score}
    className="relative h-6 w-32 overflow-hidden rounded-full bg-slate-100 ring-1 ring-inset ring-slate-200/70">
    <div aria-hidden="true" className={`absolute inset-y-0 left-0 rounded-full ${fill}`} style={{ width: `${Math.min(100, Math.max(0, current))}%` }} />
    <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold tabular-nums text-slate-800">{current}/100</span>
  </div>;
}
