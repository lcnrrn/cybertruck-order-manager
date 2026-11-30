import { useEffect, useRef, useState } from 'react';
import { repoPhoto } from '../productPhotos';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface LightboxPhoto {
  src: string;
  alt?: string;
}

export interface LightboxState {
  photos: LightboxPhoto[];
  index: number;
}

interface Props {
  state: LightboxState;
  onClose: () => void;
  onIndex: (i: number) => void;
}


export function useLightbox() {
  const [lb, setLb] = useState<LightboxState | null>(null);
  const open = (photos: LightboxPhoto[], index = 0) => {
    if (!photos.length) return;
    setLb({ photos, index: Math.max(0, Math.min(index, photos.length - 1)) });
    try {
      if (!(history.state && (history.state as { bLb?: number }).bLb)) {
        history.pushState({ ...(history.state || {}), bLb: 1 }, '');
      }
    } catch {
      /* ignore */
    }
  };
  const close = () => {
    if (!lb) return;
    try {
      if (history.state && (history.state as { bLb?: number }).bLb) history.back();
      else setLb(null);
    } catch {
      setLb(null);
    }
  };
  useEffect(() => {
    const onPop = () => setLb(null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  return { lb, open, close, setIndex: (i: number) => setLb((s) => (s ? { ...s, index: i } : s)) };
}

/** 전체 화면 사진 보기. 바깥·X·Esc·뒤로가기로 닫고, 여러 장이면 스와이프·화살표로 넘김. */
export function PhotoLightbox({ state, onClose, onIndex }: Props) {
  const { photos, index } = state;
  const startX = useRef<number | null>(null);
  const photo = photos[index];
  const many = photos.length > 1;
  const go = (d: number) => {
    if (!many) return;
    onIndex((index + d + photos.length) % photos.length);
  };

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, photos.length]);

  if (!photo) return null;

  const onTouchStart = (e: React.TouchEvent) => {
    startX.current = e.changedTouches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const x0 = startX.current;
    startX.current = null;
    if (x0 == null) return;
    const dx = (e.changedTouches[0]?.clientX ?? x0) - x0;
    if (dx > 48) go(-1);
    else if (dx < -48) go(1);
  };

  return createPortal(
    <div
      className="b-lb"
      role="dialog"
      aria-modal="true"
      aria-label={photo.alt ? `${photo.alt} 사진` : '제품 사진'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <button type="button" className="b-lb-close" onClick={onClose} aria-label="닫기">
        <X size={22} strokeWidth={2.4} />
      </button>
      {many ? (
        <button type="button" className="b-lb-nav prev" onClick={() => go(-1)} aria-label="이전 사진">
          <ChevronLeft size={28} />
        </button>
      ) : null}
      <img
        className="b-lb-img"
        src={photo.src}
        alt={photo.alt || ''}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      />
      {many ? (
        <button type="button" className="b-lb-nav next" onClick={() => go(1)} aria-label="다음 사진">
          <ChevronRight size={28} />
        </button>
      ) : null}
      {many ? (
        <div className="b-lb-dots" aria-hidden>
          {photos.map((_, i) => (
            <i key={i} className={i === index ? 'on' : ''} />
          ))}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

/** 제품명 목록에서 사진이 있는 것만, 같은 주소는 한 번만 */
export function photosOf(names: string[], images: Record<string, string>, alts?: Record<string, string>): LightboxPhoto[] {
  const seen = new Set<string>();
  const out: LightboxPhoto[] = [];
  for (const n of names) {
    const src = repoPhoto(n)?.lg || images[n];
    if (!src || seen.has(src)) continue;
    seen.add(src);
    out.push({ src, alt: alts?.[n] || n });
  }
  return out;
}
