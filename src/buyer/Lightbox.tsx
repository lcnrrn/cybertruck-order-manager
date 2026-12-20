import { useEffect, useRef, useState } from 'react';
import { repoPhoto } from '../productPhotos';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-react';
import { SpinViewer } from './SpinViewer';
import { defaultSpinTab, loadSpinManifest, type SpinManifest, type SpinTab } from './spinManifest';

export interface LightboxPhoto {
  src: string;
  alt?: string;
  /** 주문 관리 앱 제품명 — 360° 스핀·설치 영상 연결용 */
  name?: string;
}

export interface LightboxOptions {
  /** 제품명 → 설치 가이드/영상 링크 */
  guides?: Record<string, string>;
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
    photos = photos.filter((p) => !!p.src);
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

/** 설치 영상 링크 → 페이지 안에서 재생할 임베드 주소 (유튜브·비메오). 아니면 null → 새 창 링크로 안내 */
export function videoEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.slice(1).split('/')[0];
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (host === 'youtube.com') {
      const id = u.searchParams.get('v') || (u.pathname.match(/\/(?:shorts|embed)\/([^/?]+)/)?.[1] ?? '');
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (host === 'vimeo.com') {
      const id = u.pathname.split('/').filter(Boolean)[0];
      return id && /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
    }
  } catch {
    /* ignore */
  }
  return null;
}

let manifestCache: SpinManifest | null = null;
export function useSpinManifest(): SpinManifest {
  const [m, setM] = useState<SpinManifest>(manifestCache || {});
  useEffect(() => {
    let on = true;
    void loadSpinManifest().then((x) => {
      manifestCache = x;
      if (on) setM(x);
    });
    return () => {
      on = false;
    };
  }, []);
  return m;
}

type Tab = SpinTab | 'video';

/** 전체 화면 사진 보기. 바깥·X·Esc·뒤로가기로 닫고, 여러 장이면 스와이프·화살표로 넘김. 360° 스핀·설치 영상이 있으면 탭으로 전환. */
export function PhotoLightbox({ state, onClose, onIndex, guides }: Props & LightboxOptions) {
  const { photos, index } = state;
  const startX = useRef<number | null>(null);
  const photo = photos[index];
  const many = photos.length > 1;
  const manifest = useSpinManifest();
  const name = photo?.name || '';
  const spin = name ? manifest[name] : undefined;
  const guide = name ? guides?.[name]?.trim() : '';
  const tabs: { id: Tab; label: string }[] = [];
  if (spin && spin.midCount > 0) tabs.push({ id: 'spin', label: '360° 보기' });
  tabs.push({ id: 'photo', label: '실차 장착' });
  if (guide) tabs.push({ id: 'video', label: '설치 영상' });
  const [picked, setPicked] = useState<{ index: number; tab: Tab } | null>(null);
  const auto: Tab = defaultSpinTab(spin, [name]);
  let tab: Tab = picked && picked.index === index ? picked.tab : auto;
  if (!tabs.some((t) => t.id === tab)) tab = 'photo';
  const showTabs = tabs.length > 1;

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
      } else if (tab !== 'spin' && e.key === 'ArrowRight') go(1);
      else if (tab !== 'spin' && e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, photos.length, tab]);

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
  const embed = guide ? videoEmbedUrl(guide) : null;

  return createPortal(
    <div
      className={`b-lb${showTabs ? ' has-tabs' : ''}`}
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
      {showTabs ? (
        <div className="b-lb-tabs" role="tablist" aria-label="보기 방식">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setPicked({ index, tab: t.id })}>
              {t.label}
            </button>
          ))}
        </div>
      ) : null}
      {tab === 'spin' && spin ? (
        <SpinViewer key={spin.slug} entry={spin} label={photo.alt} />
      ) : tab === 'video' && guide ? (
        <div className="b-lb-video" onClick={(e) => e.stopPropagation()}>
          {embed ? (
            <iframe src={embed} title={`${photo.alt || name} 설치 영상`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          ) : (
            <a className="b-lb-video-link" href={guide} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={18} /> 설치 영상 새 창에서 보기
            </a>
          )}
        </div>
      ) : (
        <>
          {many ? (
            <button type="button" className="b-lb-nav prev" onClick={() => go(-1)} aria-label="이전 사진">
              <ChevronLeft size={28} />
            </button>
          ) : null}
          {photo.src ? (
            <img
              className="b-lb-img"
              src={photo.src}
              alt={photo.alt || ''}
              onClick={(e) => e.stopPropagation()}
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
            />
          ) : (
            <p className="b-lb-empty">실차 사진이 아직 없어요</p>
          )}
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
        </>
      )}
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
    out.push({ src, alt: alts?.[n] || n, name: n });
  }
  return out;
}
