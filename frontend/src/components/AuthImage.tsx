import { useEffect, useId, useState } from "react";
import { blobUrl } from "../api/client";

/** Фото чекіну з приватного сховища (запит з токеном).
    wb – множники балансу білого R, G, B («сірий світ», обчислені сервером): застосовуються
    SVG-фільтром, щоб фото різних чекінів можна було порівнювати за кольором. */
export default function AuthImage({ path, alt, wb }: { path: string; alt: string; wb?: [number, number, number] | null }) {
  const fid = useId().replace(/:/g, "");
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    blobUrl(path)
      .then((u) => {
        url = u;
        setSrc(u);
      })
      .catch(() => setSrc(null));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  if (!src) return <span className="muted small">…</span>;
  if (!wb) return <img src={src} alt={alt} />;
  return (
    <>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
        <filter id={`wb${fid}`} colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values={`${wb[0]} 0 0 0 0  0 ${wb[1]} 0 0 0  0 0 ${wb[2]} 0 0  0 0 0 1 0`} />
        </filter>
      </svg>
      <img src={src} alt={alt} style={{ filter: `url(#wb${fid})` }} />
    </>
  );
}
