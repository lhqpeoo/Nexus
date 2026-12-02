import { lazy, Suspense } from 'react';
import { AuthProvider } from './context/AuthContext';
import { AppRoutes } from './routes/AppRoutes';
import { CartProvider } from './features/commerce/components/CartProvider';
import { NotificationProvider } from './features/notifications/context/NotificationContext';
import { ChatProvider } from './features/chat/context/ChatContext';
import { ShopeeChatWidget } from './features/chat/components/ShopeeChatWidget';
import { Toaster } from 'sonner';
const DemoApp = import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEMO === 'true' ? lazy(() => import('./mocks/DemoApp')) : null;
export default function App() {
  if (DemoApp) return <><div role="status" data-ui="demo-banner" className={"p-[10px] [background:#fff1c6] [color:#684d00] text-center font-[700]"}>CHẾ ĐỘ DEMO — Dữ liệu mô phỏng, không kết nối tài khoản thật</div><Suspense fallback={<p>Đang tải giao diện demo…</p>}><DemoApp/></Suspense></>;
  return <AuthProvider><NotificationProvider><ChatProvider><CartProvider>
    <Suspense fallback={<main role="status" className="grid min-h-screen place-items-center text-sm text-slate-600">Đang tải trang…</main>}>
      <AppRoutes />
    </Suspense>
    <ShopeeChatWidget /><Toaster position="top-right" richColors closeButton />
  </CartProvider></ChatProvider></NotificationProvider></AuthProvider>;
}
