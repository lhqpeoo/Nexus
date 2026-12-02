import { useEffect, useState } from 'react';
import { apiClient } from '../../../api/client';

function RatingPhoto({ imageId, index }: { imageId: string; index: number }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = '';
    void apiClient.get<Blob>(`/profile/ratings/images/${imageId}`, {
      responseType: 'blob',
      signal: controller.signal,
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(data);
      setUrl(objectUrl);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [imageId]);

  if (!url) {
    return <span className="grid size-20 place-items-center rounded-lg bg-slate-100 px-1 text-center text-xs text-slate-600">
      {failed ? 'Ảnh không tải được' : 'Đang tải ảnh…'}
    </span>;
  }
  return <a href={url} target="_blank" rel="noreferrer" className="block rounded-lg focus-visible:outline-2 focus-visible:outline-emerald-600">
    <img src={url} alt={`Mở ảnh đánh giá ${index + 1}`} className="size-20 rounded-lg border border-slate-200 object-cover" />
  </a>;
}

export function RatingPhotoGallery({ imageIds = [] }: { imageIds?: string[] }) {
  if (!imageIds.length) return null;
  return <div className="mt-3 flex flex-wrap gap-2">
    {imageIds.map((imageId, index) => <RatingPhoto key={imageId} imageId={imageId} index={index} />)}
  </div>;
}
