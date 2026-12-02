import { useEffect, useState } from 'react';
import { apiClient } from '../../../api/client';

type EvidenceRole = 'buyer' | 'seller' | 'support' | 'admin';

function ComplaintPhotoPreview({ photo }: { photo: File }) {
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    const url = URL.createObjectURL(photo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  return previewUrl ? <img src={previewUrl} alt={`Xem trước ${photo.name}`}
    className="size-16 shrink-0 rounded-md border border-slate-200 bg-white object-contain" /> : null;
}

export function ComplaintEvidenceInput({ label, photos, disabled, onChange }: {
  label: string; photos: File[]; disabled: boolean; onChange: (photos: File[]) => void;
}) {
  const [error, setError] = useState('');

  return <div className="space-y-2">
    <p className="font-medium">{label} <span className="text-rose-700">*</span></p>
    <label className="relative flex min-h-10 items-center gap-3 rounded-lg border border-slate-200 bg-white px-2 text-sm focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/20">
      <input type="file" multiple accept="image/jpeg,image/png" disabled={disabled || photos.length >= 3}
        aria-label={label}
        className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        onChange={event => {
          const next = [...photos, ...Array.from(event.target.files ?? [])];
          event.target.value = '';
          if (next.length > 3 || next.some(file => !['image/jpeg', 'image/png'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024)) {
            setError('Chọn tối đa 3 ảnh JPG hoặc PNG, mỗi ảnh không quá 5 MB.');
            return;
          }
          setError('');
          onChange(next);
        }} />
      <span aria-hidden="true" className="shrink-0 rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700 peer-disabled:opacity-50">Chọn ảnh</span>
      <span aria-live="polite" className="text-xs text-slate-500">
        {photos.length ? `${photos.length}/3 ảnh đã chọn` : 'Chưa có ảnh nào được chọn'}
      </span>
    </label>
    {photos.length > 0 && <ul className="grid gap-2">
      {photos.map((photo, index) => <li key={`${index}-${photo.name}`}
        className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
        <ComplaintPhotoPreview photo={photo} />
        <span className="min-w-0 flex-1 truncate text-slate-700">{photo.name}</span>
        <button type="button" disabled={disabled} onClick={() => { setError(''); onChange(photos.filter((_, position) => position !== index)); }}
          aria-label={`Gỡ ảnh ${photo.name}`} className="shrink-0 font-medium text-rose-700">Gỡ ảnh</button>
      </li>)}
    </ul>}
    {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
  </div>;
}

function EvidencePhoto({ id, role, index }: { id: string; role: EvidenceRole; index: number }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = '';
    void apiClient.get<Blob>(`/${role}/order-complaints/evidence/${id}`, {
      responseType: 'blob', signal: controller.signal,
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(data);
      setUrl(objectUrl);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, role]);

  if (!url) return <span className="grid size-20 place-items-center rounded-lg bg-slate-100 p-1 text-center text-xs text-slate-600">
    {failed ? 'Ảnh không tải được' : 'Đang tải ảnh…'}
  </span>;
  return <a href={url} target="_blank" rel="noreferrer">
    <img src={url} alt={`Mở ảnh bằng chứng ${index + 1}`} className="size-20 rounded-lg border border-slate-200 object-cover" />
  </a>;
}

export function ComplaintEvidence({ label, ids, role }: { label: string; ids?: string[]; role: EvidenceRole }) {
  if (!ids?.length) return null;
  return <section>
    <h4 className="text-sm font-semibold">{label}</h4>
    <div className="mt-2 flex flex-wrap gap-2">
      {ids.map((id, index) => <EvidencePhoto key={id} id={id} role={role} index={index} />)}
    </div>
  </section>;
}
