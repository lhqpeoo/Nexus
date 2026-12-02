import { compare, hash } from 'bcryptjs';
import { AppError, unauthorized } from '../../shared/errors.js';
import type { RequestMeta } from '../user/types/auth.js';
import { changePasswordDto, profileUpdateDto, submitRatingDto, type ChangePasswordInput, type ProfileUpdateInput, type SubmitRatingInput } from './profile-dto.js';
import type { ProfileActor, ProfileStore, ProfileTx } from './profile-types.js';
import type { RatingImage } from './profile-rating-images.js';

export class ProfileService {
  constructor(private store: ProfileStore) {}
  private async account(tx: ProfileTx, actor: ProfileActor, permission: string) {
    const account = await tx.account(actor);
    if (!account) throw unauthorized();
    if (!account.roles.includes('BUYER') || !account.permissions.includes('AUTH.LOGIN') || !account.permissions.includes(permission))
      throw new AppError(403, 'PERMISSION_DENIED', 'Bạn chưa được cấp quyền thực hiện thao tác này.');
    return account;
  }
  get(actor: ProfileActor) {
    return this.store.transaction(async tx => (await this.account(tx, actor, 'PROFILE.VIEW')).profile);
  }
  update(actor: ProfileActor, input: ProfileUpdateInput, meta: RequestMeta) {
    const validated = profileUpdateDto.parse(input);
    return this.store.transaction(async tx => {
      await this.account(tx, actor, 'PROFILE.UPDATE');
      await tx.update(actor.userId, validated);
      await tx.record(actor.userId, 'PROFILE.UPDATE', 'UserUpdated', meta);
      const account = await tx.account(actor);
      if (!account) throw unauthorized();
      return account.profile;
    });
  }
  async changePassword(actor: ProfileActor, input: ChangePasswordInput, meta: RequestMeta) {
    const validated = changePasswordDto.parse(input);
    await this.store.transaction(async tx => {
      const account = await this.account(tx, actor, 'PROFILE.CHANGE_PASSWORD');
      if (!await tx.standardPasswordPolicy()) throw new AppError(503, 'PASSWORD_POLICY_UNAVAILABLE', 'Chính sách mật khẩu chưa khả dụng.');
      if (!await compare(validated.currentPassword, account.passwordHash))
        throw new AppError(400, 'CURRENT_PASSWORD_INVALID', 'Mật khẩu hiện tại không đúng.');
      if (await compare(validated.newPassword, account.passwordHash))
        throw new AppError(400, 'PASSWORD_REUSED', 'Mật khẩu mới phải khác mật khẩu hiện tại.');
      await tx.changePassword(actor.userId, await hash(validated.newPassword, 12));
      await tx.record(actor.userId, 'PROFILE.CHANGE_PASSWORD', 'UserPasswordChanged', meta);
    });
  }
  async reputation(actor: ProfileActor, roleHint?: 'BUYER' | 'SELLER') {
    if (!this.store.getReputation) {
      throw new AppError(503, 'REPUTATION_UNAVAILABLE', 'Chức năng uy tín tạm thời chưa sẵn sàng.');
    }
    return this.store.getReputation(actor.userId, roleHint);
  }
  async submitRating(actor: ProfileActor, input: SubmitRatingInput, meta: RequestMeta, images: RatingImage[] = []) {
    if (!this.store.submitRating) {
      throw new AppError(503, 'REPUTATION_UNAVAILABLE', 'Chức năng đánh giá tạm thời chưa sẵn sàng.');
    }
    const validated = submitRatingDto.parse(input);
    return this.store.submitRating(actor.userId, validated, meta, images);
  }
  async ratingImage(actor: ProfileActor, imageId: string) {
    const image = await this.store.getRatingImage?.(actor.userId, imageId);
    if (!image) throw new AppError(404, 'RATING_IMAGE_NOT_FOUND', 'Không tìm thấy ảnh đánh giá.');
    return image;
  }
}
