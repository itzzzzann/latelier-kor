import { useEffect, useState } from "react";
import { blobUrl } from "../api/client";

/** Фото чекіну з приватного сховища (запит з токеном). */
export default function AuthImage({ path, alt }: { path: string; alt: string }) {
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
  return src ? <img src={src} alt={alt} /> : <span className="muted small">…</span>;
}
