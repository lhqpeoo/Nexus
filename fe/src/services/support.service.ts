import { useState, useEffect } from 'react';
import type { IconName } from '../types/presentation';

// -------------------------------------------------------------
// TYPES & DATA DEFINITIONS
// -------------------------------------------------------------

export interface SupportUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'BUYER' | 'SELLER';
  score: string;
  scoreTone: 'emerald' | 'amber' | 'rose';
  status: string;
  statusTone: 'emerald' | 'rose';
  birthDate: string;
  gender: string;
  address: string;
  identity: string;
  createdAt: string;
  ordersCount: number;
  disputesCount: number;
}

export interface SupportOrder {
  id: string;
  customer: string;
  items: string;
  amount: string;
  payment: string;
  status: string;
  statusTone: 'amber' | 'emerald' | 'blue' | 'rose';
  time: string;
  carrier: string;
  tracking: string;
}

export interface SupportAuction {
  id: string;
  title: string;
  category: string;
  startPrice: string;
  currentPrice: string;
  bidsCount: number;
  status: string;
  statusTone: 'rose' | 'amber' | 'emerald';
  winner: string;
  seller: string;
}

export interface SupportReputation {
  id: string;
  name: string;
  role: string;
  score: number;
  level: string;
  tone: 'emerald' | 'amber' | 'rose';
  successRate: string;
  txTotal: string;
  violations: number;
}

export interface SupportLog {
  time: string;
  event: string;
  actor: string;
  content: string;
  tone: 'emerald' | 'amber' | 'blue' | 'purple' | 'rose';
}

export interface SupportNotification {
  id: number;
  title: string;
  content: string;
  time: string;
  unread: boolean;
  tone: 'emerald' | 'blue' | 'amber' | 'gray';
  icon: IconName;
}

// -------------------------------------------------------------
// INITIAL DATA
// -------------------------------------------------------------

export const initialUsers: SupportUser[] = [
  {
    id: 'USR-10248',
    name: 'Nguyễn Minh Anh',
    email: 'minhanh@gmail.com',
    phone: '0912345678',
    role: 'BUYER',
    score: '78 - Trusted',
    scoreTone: 'emerald',
    status: 'Hoạt động',
    statusTone: 'emerald',
    birthDate: '18/08/1995',
    gender: 'Nữ',
    address: '12 Lê Lợi, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
    identity: '079•••••123',
    createdAt: '05/03/2026',
    ordersCount: 24,
    disputesCount: 1,
  },
  {
    id: 'USR-09117',
    name: 'Lê Hoàng Long',
    email: 'long.le@nexus.vn',
    phone: '0987654321',
    role: 'SELLER',
    score: '92 - Excellent',
    scoreTone: 'emerald',
    status: 'Hoạt động',
    statusTone: 'emerald',
    birthDate: '10/04/1988',
    gender: 'Nam',
    address: '144 Hai Bà Trưng, Phường Đa Kao, Quận 1, TP. Hồ Chí Minh',
    identity: '079•••••456',
    createdAt: '12/01/2026',
    ordersCount: 1426,
    disputesCount: 2,
  },
  {
    id: 'USR-08493',
    name: 'Trần Gia Hân',
    email: 'giahan@yahoo.com',
    phone: '0903112233',
    role: 'SELLER',
    score: '44 - Standard',
    scoreTone: 'amber',
    status: 'Hoạt động',
    statusTone: 'emerald',
    birthDate: '22/11/1996',
    gender: 'Nữ',
    address: '88 Nguyễn Trãi, Phường 3, Quận 5, TP. Hồ Chí Minh',
    identity: '079•••••789',
    createdAt: '20/02/2026',
    ordersCount: 86,
    disputesCount: 3,
  },
  {
    id: 'USR-07728',
    name: 'Phạm Quốc Bảo',
    email: 'bao.pq@gmail.com',
    phone: '0945667788',
    role: 'BUYER',
    score: '36 - Limited',
    scoreTone: 'rose',
    status: 'Tạm hạn chế',
    statusTone: 'rose',
    birthDate: '15/09/1993',
    gender: 'Nam',
    address: '56 Phan Xích Long, Phường 2, Phú Nhuận, TP. Hồ Chí Minh',
    identity: '079•••••842',
    createdAt: '18/03/2026',
    ordersCount: 42,
    disputesCount: 5,
  },
];

export const initialOrders: SupportOrder[] = [
  {
    id: '#ORD-4491',
    customer: 'Nguyễn Minh Anh',
    items: 'Leica Q2 Monochrom (Đã thẩm định)',
    amount: '115,000,000 đ',
    payment: 'Đã thanh toán (Stripe)',
    status: 'Chờ đóng gói',
    statusTone: 'amber',
    time: '12 phút trước',
    carrier: 'GHN Express',
    tracking: 'GHN-893214',
  },
  {
    id: '#ORD-4489',
    customer: 'Lê Thu Hà',
    items: 'MacBook Pro 16 M3 Max 64GB',
    amount: '78,500,000 đ',
    payment: 'Đã thanh toán (Stripe)',
    status: 'Thanh toán thành công',
    statusTone: 'emerald',
    time: '21 phút trước',
    carrier: 'GHTK Chuẩn',
    tracking: 'GHTK-552199',
  },
  {
    id: '#ORD-4482',
    customer: 'Trần Minh Hà',
    items: 'Đồng hồ Omega Seamaster Diver 300M',
    amount: '96,000,000 đ',
    payment: 'Đã thanh toán (Stripe)',
    status: 'Chờ bàn giao GHN',
    statusTone: 'blue',
    time: '34 phút trước',
    carrier: 'GHN Express',
    tracking: 'GHN-893110',
  },
  {
    id: '#ORD-4478',
    customer: 'Phạm Quốc Bảo',
    items: 'Sony A7R V Body + Lens GM 24-70mm',
    amount: '98,000,000 đ',
    payment: 'Đang khiếu nại',
    status: 'Yêu cầu hoàn tiền',
    statusTone: 'rose',
    time: '48 phút trước',
    carrier: 'Chờ đối soát',
    tracking: 'SHIP-HOLD',
  },
];

export const initialAuctions: SupportAuction[] = [
  {
    id: '#AUC-304',
    title: 'Đồng hồ Patek Philippe Calatrava 5227R',
    category: 'Đồng hồ cao cấp',
    startPrice: '250,000,000 đ',
    currentPrice: '285,500,000 đ',
    bidsCount: 28,
    status: 'Đang tranh chấp thanh toán',
    statusTone: 'rose',
    winner: 'Nguyễn Minh Anh',
    seller: 'Luxury Saigon',
  },
  {
    id: '#AUC-102',
    title: 'Máy ảnh Leica M11 Monochrom Black Paint',
    category: 'Máy ảnh & Ống kính',
    startPrice: '160,000,000 đ',
    currentPrice: '195,000,000 đ',
    bidsCount: 34,
    status: 'Khách chưa thanh toán',
    statusTone: 'amber',
    winner: 'Phạm Quốc Bảo',
    seller: 'Camera World',
  },
  {
    id: '#AUC-288',
    title: 'Túi Hermès Birkin 25 Togo Gold Hardware',
    category: 'Thời trang xa xỉ',
    startPrice: '420,000,000 đ',
    currentPrice: '488,000,000 đ',
    bidsCount: 52,
    status: 'Hoàn tất giao dịch',
    statusTone: 'emerald',
    winner: 'Lê Thu Hà',
    seller: 'Hermes Collector VN',
  },
];

export const initialReputations: SupportReputation[] = [
  { id: 'USR-10248', name: 'Nguyễn Minh Anh', role: 'BUYER', score: 78, level: 'Trusted', tone: 'emerald', successRate: '98%', txTotal: '248 đơn / 3 lỗi', violations: 1 },
  { id: 'USR-09117', name: 'Lê Hoàng Long', role: 'SELLER', score: 92, level: 'Excellent', tone: 'emerald', successRate: '99.8%', txTotal: '1,426 đơn / 2 lỗi', violations: 0 },
  { id: 'USR-08493', name: 'Trần Gia Hân', role: 'SELLER', score: 44, level: 'Standard', tone: 'amber', successRate: '91%', txTotal: '86 đơn / 7 lỗi', violations: 3 },
  { id: 'USR-07728', name: 'Phạm Quốc Bảo', role: 'BUYER', score: 36, level: 'Limited', tone: 'rose', successRate: '78%', txTotal: '42 đơn / 12 lỗi', violations: 5 },
];

export const initialLogs: SupportLog[] = [
  { time: '18/10/2026 · 11:24:12', event: 'OrderPaid', actor: 'Hệ thống (Stripe Webhook)', content: 'Đơn #ORD-4489 đã thanh toán thành công 78,500,000 đ qua thẻ Visa.', tone: 'emerald' },
  { time: '18/10/2026 · 11:18:45', event: 'DisputeOpened', actor: 'Buyer: Trần Thanh Nam', content: 'Mở tranh chấp hoàn tiền đơn #ORD-4487 trị giá 3,290,000 đ.', tone: 'amber' },
  { time: '18/10/2026 · 11:05:30', event: 'AuctionClosed', actor: 'Hệ thống', content: 'Phiên đấu giá #AUC-304 kết thúc ở mức 285,500,000 đ.', tone: 'blue' },
  { time: '18/10/2026 · 10:48:19', event: 'RefundApproved', actor: 'Support Staff (An Nguyen)', content: 'Phê duyệt hoàn tiền 8,450,000 đ cho #ORD-4375 do người bán giao thiếu linh kiện.', tone: 'purple' },
  { time: '18/10/2026 · 10:32:04', event: 'UserRestricted', actor: 'Hệ thống (Tự động)', content: 'Tạm hạn chế tài khoản USR-07728 do điểm uy tín giảm dưới 40.', tone: 'rose' },
];

export const initialNotifications: SupportNotification[] = [
  { id: 1, title: 'Đơn #ORD-4489 đã thanh toán', content: 'Thanh toán Stripe đã được xác nhận. Đơn hàng sẵn sàng chuyển sang bước đóng gói và giao vận.', time: '2 phút trước', unread: true, tone: 'emerald', icon: 'bag' },
  { id: 2, title: 'Hoàn tiền đơn #ORD-4487 đã hoàn tất', content: 'Stripe đã xử lý hoàn tiền 3,290,000 đ cho Buyer Trần Thanh Nam thành công.', time: '18 phút trước', unread: true, tone: 'blue', icon: 'refund' },
  { id: 3, title: 'Phiên đấu giá #AUC-304 chờ xác minh thanh toán', content: 'Phiên đã chốt kết quả 285.5 triệu. Hai bên đang yêu cầu đối soát ký quỹ.', time: '45 phút trước', unread: true, tone: 'amber', icon: 'gavel' },
  { id: 4, title: 'Phiên đấu giá #AUC-288 đã hoàn tất giao hàng', content: 'Người mua Lê Thu Hà đã nhận túi Hermès và giải ngân cho người bán.', time: '2 giờ trước', unread: false, tone: 'gray', icon: 'check' },
];

// -------------------------------------------------------------
// IN-MEMORY REACTIVE STORE
// -------------------------------------------------------------

class SupportStore {
  users: SupportUser[] = [...initialUsers];
  notifications: SupportNotification[] = [...initialNotifications];
  listeners = new Set<() => void>();

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  notify() {
    this.listeners.forEach((fn) => fn());
  }

  updateUser(id: string, updates: Partial<SupportUser>) {
    this.users = this.users.map((u) => (u.id === id ? { ...u, ...updates } : u));
    this.notify();
  }

  markAllNotificationsRead() {
    this.notifications = this.notifications.map((n) => ({ ...n, unread: false }));
    this.notify();
  }

  simulateNewNotification() {
    this.notifications = this.notifications.map((n) => ({ ...n, unread: true }));
    this.notify();
  }

  markNotificationRead(id: number) {
    this.notifications = this.notifications.map((n) => (n.id === id ? { ...n, unread: false } : n));
    this.notify();
  }
}

export const supportStore = new SupportStore();

export function useSupportStore() {
  const [, setTick] = useState(0);

  useEffect(() => {
    return supportStore.subscribe(() => setTick((t) => t + 1));
  }, []);

  const unreadCount = supportStore.notifications.filter((n) => n.unread).length;

  return {
    users: supportStore.users,
    orders: initialOrders,
    auctions: initialAuctions,
    reputations: initialReputations,
    logs: initialLogs,
    notifications: supportStore.notifications,
    unreadNotificationsCount: unreadCount,
    updateUser: (id: string, u: Partial<SupportUser>) => supportStore.updateUser(id, u),
    markAllNotificationsRead: () => supportStore.markAllNotificationsRead(),
    simulateNewNotification: () => supportStore.simulateNewNotification(),
    markNotificationRead: (id: number) => supportStore.markNotificationRead(id),
  };
}
