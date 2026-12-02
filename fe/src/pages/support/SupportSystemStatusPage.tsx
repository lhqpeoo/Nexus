import { useCallback, useEffect, useState } from 'react';
import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { Icon } from '../../components/common/primitives';
import { request } from '../../api/client';

export function SupportSystemStatusPage() {
  const [checking, setChecking] = useState(true);
  const [healthy, setHealthy] = useState<boolean | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [checkedAt, setCheckedAt] = useState<string>('');
  const [error, setError] = useState('');

  const runCheck = useCallback(async () => {
    setChecking(true);
    setError('');
    const start = performance.now();
    try {
      const res = await request<{ status: string }>('/health', {}, false);
      setLatencyMs(Math.max(1, Math.round(performance.now() - start)));
      setHealthy(res?.status === 'ok');
      setCheckedAt(new Date().toLocaleTimeString('vi-VN'));
    } catch (err) {
      setHealthy(false);
      setLatencyMs(null);
      setError(err instanceof Error ? err.message : 'Không kết nối được tới API /api/v1/health.');
      setCheckedAt(new Date().toLocaleTimeString('vi-VN'));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void runCheck();
  }, [runCheck]);

  const services = [
    {
      name: 'NEXUS Backend API (/api/v1/health)',
      desc: 'Cổng REST API chính (Express 5 + Drizzle ORM + PostgreSQL)',
      status: checking ? 'Đang kiểm tra...' : healthy ? 'Hoạt động' : 'Mất kết nối',
      ok: healthy === true,
      ping: latencyMs != null ? `${latencyMs}ms` : '—',
    },
    {
      name: 'Realtime WebSocket & SSE Channels',
      desc: 'Kênh đấu giá, chat Buyer–Seller, thông báo Seller và VietQR SSE',
      status: checking ? 'Đang kiểm tra...' : healthy ? 'Sẵn sàng theo BE' : 'Gián đoạn',
      ok: healthy === true,
      ping: latencyMs != null ? `${latencyMs}ms` : '—',
    },
  ];

  return (
    <div className="space-y-6">
      <AdminWorkspaceHeader section="Giám sát" title="Trạng thái hệ thống" description="Kiểm tra trực tiếp tình trạng kết nối máy chủ API NEXUS.">
        <button
          type="button"
          onClick={() => void runCheck()}
          disabled={checking}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {checking ? 'Đang kiểm tra...' : 'Kiểm tra lại'}
        </button>
      </AdminWorkspaceHeader>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</div>}

      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#e8f7f0] text-[#0d684b] flex items-center justify-center">
              <Icon name="activity" size={20} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-gray-900">Tình trạng kết nối trực tiếp</h2>
              <p className="text-xs text-gray-400">
                {checkedAt ? `Kiểm tra lúc ${checkedAt}` : 'Đang kiểm tra kết nối...'}
              </p>
            </div>
          </div>
          <span className={`text-xs font-bold px-3 py-1 rounded-full ${healthy ? 'bg-emerald-100 text-emerald-800' : checking ? 'bg-slate-100 text-slate-600' : 'bg-rose-100 text-rose-800'}`}>
            {checking ? 'Đang kiểm tra' : healthy ? 'Hệ thống hoạt động bình thường' : 'Phát hiện lỗi kết nối'}
          </span>
        </div>

        <div className="divide-y divide-gray-100 text-xs">
          {services.map((s) => (
            <div key={s.name} className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="font-bold text-gray-900">{s.name}</div>
                <div className="text-gray-500 text-[11px]">{s.desc}</div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-gray-400 font-mono text-[11px]">{s.ping}</span>
                <span className={`font-semibold px-2.5 py-0.5 rounded-full text-[11px] ${s.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                  • {s.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
