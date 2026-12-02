import { randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors.js';
import type { ComplaintRole, ComplaintStatus, OrderComplaintRepository } from './order-complaint-repository.js';
import type { RatingImage } from '../iam/profile-rating-images.js';

export class OrderComplaintService {
  constructor(
    private readonly repository: OrderComplaintRepository,
    private readonly refreshNotifications?: (userId: string) => void,
  ) {}

  listForBuyer(userId: string) {
    return this.repository.forBuyer(userId);
  }

  listForSupport(userId: string, page: number, status?: ComplaintStatus, id?: string) {
    return this.repository.forSupport(userId, page, status, id);
  }

  listForSeller(userId: string, page: number, id?: string) {
    return this.repository.forSeller(userId, page, id);
  }

  listViolations(month: string, seller: string, page: number) {
    return this.repository.violations(month, seller, page);
  }

  async evidence(userId: string, role: ComplaintRole, id: string) {
    const image = await this.repository.evidence(userId, role, id);
    if (!image) throw new AppError(404, 'COMPLAINT_IMAGE_NOT_FOUND', 'Không tìm thấy ảnh bằng chứng.');
    return image;
  }

  async create(userId: string, orderKey: string, input: { subject: string; description: string }, images: RatingImage[]) {
    const code = `KN-${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`;
    const result = await this.repository.create(userId, orderKey, code, input.subject, input.description, images);
    if (!result) throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng của bạn.');
    if (!['DELIVERED', 'COMPLETED'].includes(result.status)) {
      throw new AppError(409, 'ORDER_NOT_DELIVERED', 'Chỉ có thể khiếu nại đơn hàng đã giao.');
    }
    if (result.confirmed) throw new AppError(409, 'ORDER_RECEIPT_ALREADY_CONFIRMED', 'Đơn hàng đã được xác nhận nhận hàng.');
    if (!result.id) throw new AppError(409, 'ORDER_COMPLAINT_EXISTS', 'Bạn đã gửi khiếu nại cho đơn này.');
    return { id: result.id, code };
  }

  async forward(userId: string, id: string) {
    const recipient = await this.repository.forward(userId, id);
    if (!recipient) {
      throw new AppError(409, 'COMPLAINT_NOT_READY_TO_FORWARD', 'Khiếu nại đã được chuyển hoặc do Support khác phụ trách.');
    }
    this.refreshNotifications?.(recipient);
  }

  async respond(userId: string, id: string, agrees: boolean, message: string, images: RatingImage[]) {
    const recipient = await this.repository.respond(userId, id, agrees, message, images);
    if (!recipient) {
      throw new AppError(409, 'COMPLAINT_NOT_WAITING_FOR_SELLER', 'Khiếu nại không còn nhận phản hồi hoặc không thuộc đơn hàng của bạn.');
    }
    this.refreshNotifications?.(recipient);
  }

  async resolve(userId: string, id: string, resolution: string, sellerAtFault: boolean, allowReceiptConfirmation: boolean, timeoutReason?: string) {
    const recipient = await this.repository.resolve(userId, id, resolution, sellerAtFault, allowReceiptConfirmation, timeoutReason);
    if (!recipient) {
      throw new AppError(409, 'COMPLAINT_NOT_READY_TO_RESOLVE', 'Support phụ trách chỉ có thể lưu kết quả khi người bán đã phản hồi hoặc đã quá hạn và có lý do xử lý.');
    }
    this.refreshNotifications?.(recipient);
  }
}
