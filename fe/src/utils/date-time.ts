const vietnamTimezone = 'Asia/Ho_Chi_Minh';
export function vietnamDate(value: string, fallback = 'Chưa xác định'): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toLocaleDateString('vi-VN', { timeZone: vietnamTimezone });
}
export function vietnamDateTime(value: string, fallback = 'Chưa xác định'): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toLocaleString('vi-VN', { timeZone: vietnamTimezone, hourCycle: 'h23' });
}
