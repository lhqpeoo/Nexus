import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from '../../components/common/primitives';
import { Link } from '../../components/ui/RouterShim';
import { adminService, type AuditLogItem, type AuditOutcome, type AuditSensitivity } from '../../services/admin.service';

interface AdminAuditLogDetailPageProps {
  auditId: string;
  listedLog?: AuditLogItem;
}

export function AdminAuditLogDetailPage({ auditId, listedLog }: AdminAuditLogDetailPageProps) {
  const [loadedLog, setLoadedLog] = useState<AuditLogItem>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const log = listedLog ?? loadedLog;
  const validId = /^AUD-\d+$/.test(auditId);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [auditId]);

  useEffect(() => {
    if (!validId || listedLog) return;
    const controller = new AbortController();
    setError('');

    async function loadLog() {
      const pageSize = 100;
      for (let page = 1; !controller.signal.aborted; page++) {
        const response = await adminService.getAuditLogs({ search: auditId, page, pageSize }, controller.signal);
        if (controller.signal.aborted) return;
        const match = response.items.find(item => item.id === auditId);
        if (match) {
          setLoadedLog(match);
          return;
        }
        if (response.items.length === 0 || page * pageSize >= response.totalFiltered) break;
      }
      if (!controller.signal.aborted) setError('Không tìm thấy bản ghi kiểm toán.');
    }

    void loadLog().catch(reason => {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : 'Không thể tải bản ghi kiểm toán.');
      }
    });
    return () => controller.abort();
  }, [auditId, validId, listedLog, attempt]);

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10 text-slate-800">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <nav aria-label="Đường dẫn" className="text-xs text-slate-500">
            Giám sát / <Link to="/admin/audit-logs" className="text-emerald-700 hover:underline">Audit Logs</Link>
            {validId && <> / {auditId}</>}
          </nav>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {log?.actionLabel || log?.action || 'Chi tiết nhật ký kiểm toán'}
          </h1>
        </div>
        <Link to="/admin/audit-logs" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
          <span className="rotate-180"><Icon name="arrow" size={15} /></span> Quay lại danh sách
        </Link>
      </header>

      {!validId ? (
        <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">Mã bản ghi kiểm toán không hợp lệ.</p>
      ) : error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
          <p>{error}</p>
          <button type="button" onClick={() => setAttempt(value => value + 1)} className="font-semibold underline">Thử lại</button>
        </div>
      ) : !log ? (
        <p role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">Đang tải chi tiết…</p>
      ) : (
        <AuditLogDetails log={log} />
      )}
    </div>
  );
}

const auditActionLabels = new Map([
  ['AUTH.LOGIN', 'Đăng nhập'],
  ['AUTH.LOGOUT', 'Đăng xuất'],
  ['AUTH.SWITCH_ROLE', 'Chuyển vai trò'],
  ['AUTH.REFRESH_REUSE', 'Phát hiện dùng lại mã làm mới phiên'],
  ['USER.CREATE', 'Tạo tài khoản'],
  ['USER.UPDATE', 'Cập nhật tài khoản'],
  ['USER.DELETE', 'Xóa tài khoản'],
  ['USER.CHANGE_PASSWORD', 'Đổi mật khẩu tài khoản'],
  ['USER.EMAIL.VERIFY', 'Xác minh email'],
  ['USER.ROLES.UPDATE', 'Đổi vai trò tài khoản'],
  ['ROLE.CREATE', 'Tạo vai trò'],
  ['ROLE.UPDATE', 'Cập nhật vai trò'],
  ['ROLE.DELETE', 'Xóa vai trò'],
  ['PROFILE.RESET_PASSWORD', 'Đặt lại mật khẩu'],
  ['PROFILE.UPDATE', 'Cập nhật hồ sơ'],
  ['PROFILE.CHANGE_PASSWORD', 'Đổi mật khẩu'],
  ['USER.REPUTATION.ADJUST', 'Điều chỉnh điểm uy tín'],
  ['REPUTATION.PENALTY.APPLY', 'Áp dụng chế tài uy tín'],
  ['AUCTION.ADMIN_CANCEL', 'Hủy phiên đấu giá'],
  ['AUCTION.CREATE', 'Tạo phiên đấu giá'],
  ['AUCTION.BID', 'Đặt giá đấu'],
  ['AUCTION_UPDATED', 'Cập nhật phiên đấu giá'],
  ['AUCTION_CANCELLED', 'Hủy phiên đấu giá'],
  ['ORDER.CREATE', 'Tạo đơn hàng'],
  ['ORDER.CANCEL', 'Hủy đơn hàng'],
  ['ORDER.REFUND', 'Xử lý hoàn tiền đơn hàng'],
  ['CartItemAdded', 'Thêm sản phẩm vào giỏ hàng'],
  ['CartItemRemoved', 'Xóa sản phẩm khỏi giỏ hàng'],
  ['INVENTORY.ADJUST', 'Điều chỉnh tồn kho'],
  ['INVENTORY.DISPATCH', 'Xuất kho'],
  ['SHIPPING.CREATE_SHIPMENT', 'Tạo vận đơn'],
  ['SHIPPING.UPDATE_STATUS', 'Cập nhật trạng thái vận đơn'],
  ['SHIPPING.MANUAL_OVERRIDE', 'Ghi đè trạng thái vận đơn'],
  ['CATEGORY.CREATE', 'Tạo danh mục'],
  ['CATEGORY.UPDATE', 'Cập nhật danh mục'],
  ['CATEGORY.DELETE', 'Xóa danh mục'],
  ['PRODUCT.CREATE', 'Tạo sản phẩm'],
  ['PRODUCT.UPDATE', 'Cập nhật sản phẩm'],
  ['PRODUCT.UPDATE_STATUS', 'Đổi trạng thái sản phẩm'],
  ['PRODUCT.DELETE', 'Xóa sản phẩm'],
  ['PRODUCT_REVIEW_CREATED', 'Tạo đánh giá sản phẩm'],
  ['PRODUCT_VERIFICATION_CREATED', 'Tạo yêu cầu xác minh sản phẩm'],
  ['PRODUCT_VERIFICATION_UPDATED', 'Cập nhật xác minh sản phẩm'],
  ['SYSTEM_CONFIG.UPDATE', 'Cập nhật cấu hình hệ thống'],
  ['SYSTEM.CONFIG.UPDATE', 'Cập nhật cấu hình hệ thống'],
  ['DEV_ACCOUNT_SEEDED', 'Tạo tài khoản thử nghiệm'],
  ['NOTIFICATION.BROADCAST', 'Phát thông báo'],
  ['NOTIFICATION.RESEND', 'Gửi lại thông báo'],
]);

export function getAuditActionLabel(log: Pick<AuditLogItem, 'action' | 'actionLabel'>) {
  return auditActionLabels.get(log.action) ?? (log.actionLabel || log.action);
}

const auditBrowsers: [RegExp, string][] = [
  [/\b(?:Edg|EdgA|EdgiOS|Edge)\//i, 'Edge'],
  [/\b(?:OPR|Opera)\//i, 'Opera'],
  [/\bSamsungBrowser\//i, 'Samsung Internet'],
  [/\b(?:Firefox|FxiOS)\//i, 'Firefox'],
  [/\b(?:Chrome|CriOS)\//i, 'Chrome'],
  [/\bChromium\//i, 'Chromium'],
  [/\bSafari\//i, 'Safari'],
  [/\b(?:MSIE |Trident\/)/i, 'Internet Explorer'],
];

const auditPlatforms: [RegExp, string][] = [
  [/\biPad\b/i, 'iPadOS'],
  [/\b(?:iPhone|iPod)\b/i, 'iOS'],
  [/\bAndroid\b/i, 'Android'],
  [/\bWindows\b/i, 'Windows'],
  [/\b(?:Macintosh|Mac OS X)\b/i, 'macOS'],
  [/\bCrOS\b/i, 'ChromeOS'],
  [/\bLinux\b/i, 'Linux'],
];

function formatAuditDevice(userAgent: string) {
  const agent = userAgent?.trim();
  if (!agent || agent === 'Nexus-System') return '';

  const browser = auditBrowsers.find(([pattern]) => pattern.test(agent))?.[1];
  const platform = auditPlatforms.find(([pattern]) => pattern.test(agent))?.[1];
  return [browser, platform].filter(Boolean).join(' · ') || 'Không xác định';
}

function AuditLogDetails({ log }: { log: AuditLogItem }) {
  const actionLabel = getAuditActionLabel(log);
  const outcome = outcomeMeta[log.outcome];
  const changes = [
    { label: 'Trạng thái trước', values: log.oldValues },
    { label: 'Trạng thái sau', values: log.newValues },
  ].filter(({ values }) => values != null && Object.keys(values).length > 0);
  const details: { label: string; value: ReactNode }[] = [
    { label: 'Thời gian ghi nhận', value: <>{log.timestamp}{log.timeAgo && <> · {log.timeAgo}</>}{log.timestampUtc && <span className="block text-xs text-slate-500">{log.timestampUtc}</span>}</> },
    { label: 'Người thực hiện', value: <>{log.actorName} <span className={`rounded border px-1.5 py-0.5 text-[10px] ${roleBadgeStyles[log.actorRole]}`}>{log.actorRole}</span><span className="block break-all text-xs text-slate-500">{log.actorUsername}</span>{log.actorUserId != null && <span className="block text-xs text-slate-500">ID {log.actorUserId}</span>}</> },
    { label: 'Đối tượng', value: log.entityLabel || `${log.entityType} #${log.entityId}` },
    { label: 'Địa chỉ IP', value: log.ipAddress },
    { label: 'Thiết bị', value: formatAuditDevice(log.userAgent) },
  ];

  return (
    <>
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap gap-2 text-xs font-medium">
          {log.actionLabel && log.actionLabel !== log.action && <code className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1">{log.action}</code>}
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-700">
            Hành động: {actionLabel}
          </span>
          <span className={`rounded-full border px-2.5 py-1 ${outcome.cls}`}>
            Trạng thái: {log.outcome === 'SUCCESS' ? 'Đã lưu vào nhật ký' : outcome.label}
          </span>
        </div>
        <p className="text-sm leading-6">{log.summary}</p>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {details.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="mt-1 break-words text-sm">{value || 'Chưa ghi nhận'}</dd>
            </div>
          ))}
        </dl>
      </section>
      {changes.length > 0 && (
        <div className={changes.length === 2 ? 'grid gap-4 md:grid-cols-2' : 'grid'}>
          {changes.map(({ label, values }) => (
            <section key={label} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold">{label}</h2>
              <pre className="mt-3 max-h-96 overflow-auto rounded-xl bg-slate-50 p-3 text-xs leading-relaxed">{JSON.stringify(values, null, 2)}</pre>
            </section>
          ))}
        </div>
      )}
      {log.checksumSha256 && <p className="break-all rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">Mã SHA-256 <code>{log.checksumSha256}</code></p>}
    </>
  );
}

export const roleBadgeStyles: Record<AuditLogItem['actorRole'], string> = {
  ADMIN: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  SUPPORT: 'bg-blue-50 text-blue-700 border-blue-200',
  SELLER: 'bg-purple-50 text-purple-700 border-purple-200',
  BUYER: 'bg-slate-100 text-slate-700 border-slate-200',
  SYSTEM: 'bg-slate-800 text-slate-100 border-slate-700',
};

export const sensitivityMeta: Record<
  AuditSensitivity,
  { label: string; badgeCls: string; dotCls: string; rowBorderCls: string }
> = {
  NORMAL: {
    label: 'Tiêu chuẩn',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotCls: 'bg-emerald-500',
    rowBorderCls: 'border-l-transparent',
  },
  SENSITIVE: {
    label: 'Cần chú ý',
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
    dotCls: 'bg-amber-500',
    rowBorderCls: 'border-l-amber-400',
  },
  CRITICAL: {
    label: 'Mức cao',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
    dotCls: 'bg-rose-500 animate-pulse',
    rowBorderCls: 'border-l-rose-500',
  },
};

export const outcomeMeta: Record<AuditOutcome, { label: string; cls: string }> = {
  SUCCESS: { label: 'Đã ghi nhận', cls: 'text-emerald-700 bg-emerald-50/70 border-emerald-200' },
  FLAGGED: { label: 'Cảnh báo bảo mật', cls: 'text-rose-700 bg-rose-50 border-rose-200' },
  DENIED: { label: 'Từ chối thực thi', cls: 'text-amber-800 bg-amber-50 border-amber-200' },
};
