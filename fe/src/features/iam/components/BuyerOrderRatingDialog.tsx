import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { toast } from 'sonner';
import { request, ApiError } from '../../../api/client';
import type { ApiEnvelope } from '../../checkout/types/checkout-types';

export interface BuyerOrderRating {
  ratingScore: number;
  ratingComment: string | null;
  ratedAt: string;
  ratingImageIds?: string[];
}

interface Props {
  orderId: string;
  orderCode: string;
  sellerName?: string;
  onClose: () => void;
  onRated: (rating: BuyerOrderRating) => void;
  onAlreadyRated?: () => void;
}

const photoTypes = ['image/jpeg', 'image/png'];
const maxPhotos = 3;
const maxPhotoSizeMb = 5;
const maxPhotoSize = maxPhotoSizeMb * 1024 * 1024;

function PhotoPreview({ file, index, busy, onRemove }: { file: File; index: number; busy: boolean; onRemove: () => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);

  return (
    <div className="relative">
      {url && <img src={url} alt={`Ảnh đánh giá ${index + 1}`} className="size-20 rounded-lg border border-slate-200 object-cover" />}
      <button type="button" onClick={onRemove} disabled={busy} aria-label={`Gỡ ảnh ${index + 1}`}
        className="absolute right-1 top-1 grid size-6 cursor-pointer place-items-center rounded-full bg-slate-900/80 text-white">×</button>
    </div>
  );
}

export function BuyerOrderRatingDialog({ orderId, orderCode, sellerName, onClose, onRated, onAlreadyRated }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [score, setScore] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoError, setPhotoError] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);

  function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    setPhotoError('');
    const newPhotos = selected.filter((file, index) => {
      const matches = (other: File) => other.name === file.name && other.size === file.size && other.lastModified === file.lastModified;
      return !photos.some(matches) && !selected.slice(0, index).some(matches);
    });
    if (photos.length + newPhotos.length > maxPhotos) {
      setPhotoError('Bạn có thể đính kèm tối đa 3 ảnh.');
      return;
    }
    if (newPhotos.some(file => !photoTypes.includes(file.type) || file.size === 0 || file.size > maxPhotoSize)) {
      setPhotoError(`Chọn ảnh JPG hoặc PNG có dung lượng tối đa ${maxPhotoSizeMb} MB mỗi ảnh.`);
      return;
    }
    setPhotos([...photos, ...newPhotos]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const fields = { orderId, score, comment: comment.trim() };
      const form = new FormData();
      form.set('orderId', orderId);
      form.set('score', String(score));
      form.set('comment', fields.comment);
      photos.forEach(file => form.append('photos', file));
      const { data } = await request<ApiEnvelope<BuyerOrderRating>>('/profile/ratings', {
        method: 'POST', body: photos.length ? form : JSON.stringify(fields),
      }, true);
      toast.success('Đã gửi đánh giá.');
      onRated(data);
      onClose();
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'RATING_ALREADY_SUBMITTED' && onAlreadyRated) {
        toast.info('Bạn đã đánh giá đơn này.');
        onAlreadyRated();
        onClose();
      } else {
        setError(cause instanceof Error ? cause.message : 'Không thể gửi đánh giá.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} aria-label="Đánh giá giao dịch" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
      className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl backdrop:bg-slate-950/50">
      <form onSubmit={submit} className="space-y-4 text-sm">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Đánh giá giao dịch</h2>
          <p className="mt-1 text-slate-500">{orderCode}{sellerName && ` · ${sellerName}`}</p>
        </div>
        <fieldset disabled={busy}>
          <legend className="mb-1 font-medium text-slate-700">Mức độ hài lòng</legend>
          <div className="flex items-center gap-2 text-3xl">
            {[1, 2, 3, 4, 5].map(star => (
              <button key={star} type="button" onClick={() => setScore(star)} aria-label={`${star} sao`} aria-pressed={star === score}
                className={`cursor-pointer ${star <= score ? 'text-amber-500' : 'text-slate-300'}`}>★</button>
            ))}
            <span className="ml-1 text-sm font-medium text-slate-600">{score}/5 sao</span>
          </div>
        </fieldset>
        <label className="block font-medium text-slate-700">Nhận xét (không bắt buộc)
          <textarea value={comment} onChange={event => setComment(event.target.value)} maxLength={1000} rows={4} disabled={busy}
            className="mt-2 w-full rounded-xl border border-slate-200 p-3 font-normal focus:border-emerald-500" />
        </label>
        <div>
          <div className="flex items-center gap-3">
            <input ref={photoInput} type="file" accept={photoTypes.join(',')} multiple hidden onChange={addPhotos} />
            <button type="button" onClick={() => photoInput.current?.click()} disabled={busy || photos.length >= maxPhotos}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 font-medium text-emerald-800 hover:bg-emerald-50 disabled:cursor-default disabled:opacity-50">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="size-4">
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <path d="m3 16 5-4 4 3 4-5 5 5" />
              </svg>
              Thêm ảnh
            </button>
            <span className="text-xs text-slate-500">{photos.length}/{maxPhotos} ảnh</span>
          </div>
          {photos.length > 0 && <div className="mt-3 flex flex-wrap gap-2">
            {photos.map((file, index) => <PhotoPreview key={`${file.name}-${file.size}-${file.lastModified}`} file={file} index={index} busy={busy}
              onRemove={() => { setPhotos(photos.filter(photo => photo !== file)); setPhotoError(''); }} />)}
          </div>}
          {photoError && <p role="alert" className="mt-2 text-xs text-rose-700">{photoError}</p>}
        </div>
        {error && <p role="alert" className="text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="cursor-pointer rounded-lg border border-slate-200 px-4 py-2">Đóng</button>
          <button type="submit" disabled={busy} className="cursor-pointer rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">
            {busy ? 'Đang gửi…' : 'Gửi đánh giá'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
