import { Icon } from '../../common/primitives';
import logoUrl from '../../../assets/nexus-logo.png';

function NexusLogo({ decorative = false }: { decorative?: boolean }) {
  // The wordmark starts below 68% of the original canvas, after the green emblem.
  // Two clipped display layers recolor only its letters; the source PNG stays intact.
  return <span className="relative block size-full" aria-hidden={decorative || undefined}>
    <img src={logoUrl} alt={decorative ? '' : 'Logo Nexus'} className="absolute inset-0 size-full object-contain [clip-path:inset(0_0_32%_0)]"/>
    <img src={logoUrl} alt="" aria-hidden="true" className="absolute inset-0 size-full object-contain brightness-0 invert [clip-path:inset(68%_0_0_0)]"/>
  </span>;
}

export function LoginShowcase({ recovery = false }: { recovery?: boolean }) {
  const features = [
    ['bag', 'Mua sắm', 'Tìm kiếm và lựa chọn sản phẩm'],
    ['gavel', 'Đấu giá', 'Theo dõi phiên và tham gia đặt giá'],
    ['shield', 'Tài khoản', 'Quản lý thông tin và hoạt động của bạn'],
  ] as const;
  return <section data-ui="auth-showcase" aria-label="Giới thiệu Nexus" className="relative isolate flex min-w-0 flex-col overflow-hidden bg-[linear-gradient(145deg,#062f28_0%,#075b40_60%,#087548_100%)] px-6 py-7 text-white sm:px-10 lg:min-h-svh lg:px-10 lg:py-10 xl:px-14">
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,.1)_1px,transparent_0)] bg-size-[24px_24px] opacity-40"/>
    <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-32 -z-10 size-96 rounded-full bg-lime-300/15 blur-3xl motion-safe:animate-login-aurora"/>
    <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -left-32 -z-10 size-96 rounded-full bg-emerald-300/15 blur-3xl motion-safe:animate-login-aurora motion-safe:[animation-delay:-9s]"/>
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"><div className="absolute -inset-y-1/2 left-0 w-1/3 bg-[linear-gradient(90deg,transparent,rgba(167,243,208,.06),transparent)] blur-xl motion-safe:animate-login-beam motion-reduce:opacity-0"/></div>
    <header className="flex items-center justify-between gap-4 motion-safe:animate-login-enter">
      <div className="flex min-w-0 items-center gap-3"><span className="grid size-20 shrink-0 place-items-center drop-shadow-[0_0_10px_rgba(134,239,172,.2)]"><NexusLogo/></span><span><strong className="block text-lg font-extrabold tracking-[.16em] text-white">NEXUS</strong><span className="block text-[9px] font-medium tracking-[.12em] text-emerald-200/80">MARKETPLACE & AUCTION</span></span></div>
      <span className="hidden shrink-0 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[10px] font-medium tracking-widest text-emerald-100 min-[480px]:block">KẾT NỐI GIÁ TRỊ</span>
    </header>
    <div className="relative my-auto flex flex-col gap-6 pb-4 pt-8 sm:flex-row sm:items-center sm:gap-8 lg:flex-col lg:items-start lg:gap-8 lg:py-9">
      <div className="relative mx-auto hidden shrink-0 sm:block lg:mx-auto" aria-hidden="true">
        <div className="pointer-events-none absolute -inset-8 rounded-full bg-emerald-300/15 blur-3xl motion-safe:animate-login-glow"/>
        <div className="pointer-events-none absolute -inset-5 rounded-full border border-emerald-200/15 shadow-[0_0_30px_rgba(110,231,183,.05)] motion-safe:animate-login-halo"/>
        <div className="pointer-events-none absolute -inset-10 rounded-full border border-emerald-200/5 motion-safe:animate-login-halo motion-safe:[animation-delay:-3s]"/>
        <div className="relative grid size-28 place-items-center drop-shadow-[0_12px_24px_rgba(0,0,0,.18)] motion-safe:animate-login-float lg:size-48 xl:size-56"><NexusLogo decorative/></div>
      </div>
      <div className="min-w-0 max-w-xl lg:w-full">
        <p className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.2em] text-emerald-200 motion-safe:animate-login-enter motion-safe:[animation-delay:120ms]"><span className="size-1.5 rounded-full bg-lime-300"/>NỀN TẢNG THƯƠNG MẠI & ĐẤU GIÁ</p>
        <h1 className={'font-semibold leading-[1.25] tracking-tight motion-safe:animate-login-enter motion-safe:[animation-delay:220ms] ' + (recovery ? 'text-[clamp(1.25rem,3.4vw,1.875rem)] sm:whitespace-nowrap lg:text-[clamp(1.25rem,2.1vw,2.1rem)]' : 'text-balance text-[clamp(1.5rem,5.2vw,1.875rem)] lg:text-[clamp(1.75rem,2.6vw,2.65rem)]')}>{recovery ? 'Khôi phục truy cập tài khoản' : <>Mua bán và đấu giá <span className="block text-emerald-200 sm:whitespace-nowrap">trên cùng một nền tảng</span></>}</h1>
        <p className="mt-5 text-sm leading-[1.8] text-emerald-50/75 motion-safe:animate-login-enter motion-safe:[animation-delay:320ms] lg:text-[clamp(.625rem,.85vw,.875rem)]">{recovery ? 'Nhận mã OTP qua email đã đăng ký để đặt lại mật khẩu tài khoản của bạn.' : 'Đăng nhập để mua sắm, quản lý bán hàng và tham gia đấu giá trên Nexus.'}</p>
      </div>
    </div>
    {!recovery && <div className="relative hidden gap-2 border-t border-white/15 pt-5 lg:grid">
      {features.map(([icon, title, description], index) => <div key={title} className={'group flex items-center gap-3 rounded-2xl p-2 transition duration-300 hover:bg-white/10 hover:shadow-[inset_0_0_0_1px_rgba(167,243,208,.12)] motion-safe:hover:translate-x-1 motion-safe:animate-login-enter motion-reduce:transition-none ' + ['motion-safe:[animation-delay:420ms]', 'motion-safe:[animation-delay:520ms]', 'motion-safe:[animation-delay:620ms]'][index]}><span className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/5 text-emerald-200 transition duration-300 group-hover:border-emerald-200/30 group-hover:bg-white/10 group-hover:shadow-[0_0_18px_rgba(110,231,183,.12)] motion-safe:group-hover:-translate-y-0.5 motion-reduce:transition-none"><Icon name={icon} size={18}/></span><span><strong className="block text-sm font-medium">{title}</strong><span className="mt-1 block text-xs text-emerald-100/65">{description}</span></span></div>)}
    </div>}
    <footer className="mt-7 hidden items-center gap-2 text-[11px] text-emerald-100/50 lg:flex"><span className="h-px w-6 bg-emerald-100/30"/>Project Nexus · Marketplace & Auction</footer>
  </section>;
}
