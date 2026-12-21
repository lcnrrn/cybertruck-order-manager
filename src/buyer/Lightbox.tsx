import { useEffect, useMemo, useRef, useState } from 'react';
import { repoPhoto } from '../productPhotos';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, ExternalLink, Play, X } from 'lucide-react';
import { SpinViewer } from './SpinViewer';
import { defaultSpinTab, loadSpinManifest, type SpinManifest, type SpinTab } from './spinManifest';
import { formatDuration, loadMediaManifest, type MediaManifest } from './mediaManifest';

export interface LightboxPhoto {
  src: string;
  alt?: string;
  /** 주문 관리 앱 제품명 — 360° 스핀·실차 사진·설치 영상 연결용 */
  name?: string;
}

export type LightboxTab = SpinTab | 'video';

export interface LightboxOptions {
  /** 제품명 → 설치 가이드/영상 링크 */
  guides?: Record<string, string>;
}

export interface LightboxState {
  photos: LightboxPhoto[];
  index: number;
  /** 열 때 처음 보여 줄 탭 (예: 「영상」 배지로 열면 'video') */
  tab?: LightboxTab;
}

interface Props {
  state: LightboxState;
  onClose: () => void;
  onIndex: (i: number) => void;
}


export function useLightbox() {
  const [lb, setLb] = useState<LightboxState | null>(null);
  const open = (photos: LightboxPhoto[], index = 0, tab?: LightboxTab) => {
    photos = photos.filter((p) => !!p.src);
    if (!photos.length) return;
    setLb({ photos, index: Math.max(0, Math.min(index, photos.length - 1)), tab });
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
  return { lb, open, close, setIndex: (i: number) => setLb((s) => (s ? { ...s, index: i, tab: s.tab } : s)) };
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

let mediaCache: MediaManifest | null = null;
/** 실차 사진·설치 영상 매니페스트 (한 번만 받음). 실패하면 {} */
export function useMediaManifest(): MediaManifest {
  const [m, setM] = useState<MediaManifest>(mediaCache || {});
  useEffect(() => {
    let on = true;
    void loadMediaManifest().then((x) => {
      mediaCache = x;
      if (on) setM(x);
    });
    return () => {
      on = false;
    };
  }, []);
  return m;
}

type Tab = LightboxTab;

/** 페이지 안에서 바로 재생하는 MP4. 사라지거나 영상이 바뀌면 재생을 멈춤 */
function InlineVideo({ src, poster, title }: { src: string; poster?: string; title: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    return () => {
      try {
        el?.pause();
      } catch {
        /* ignore */
      }
    };
  }, [src]);
  return (
    <video
      ref={ref}
      className="b-lb-mp4"
      src={src}
      poster={poster}
      controls
      playsInline
      preload="metadata"
      aria-label={title}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

/** 전체 화면 사진 보기. 바깥·X·Esc·뒤로가기로 닫고, 여러 장이면 스와이프·화살표로 넘김. 360° 스핀·설치 영상이 있으면 탭으로 전환. */
export function PhotoLightbox({ state, onClose, onIndex, guides }: Props & LightboxOptions) {
  const { photos, index } = state;
  const startX = useRef<number | null>(null);
  const photo = photos[index];
  const many = photos.length > 1;
  const manifest = useSpinManifest();
  const media = useMediaManifest();
  const name = photo?.name || '';
  const spin = name ? manifest[name] : undefined;
  const guide = name ? guides?.[name]?.trim() : '';
  const entry = name ? media[name] : undefined;
  const gallery = useMemo(() => entry?.photos ?? [], [entry]);
  const videos = entry?.videos ?? [];
  const hasVideo = videos.length > 0 || !!guide;

  const tabs: { id: Tab; label: string }[] = [];
  if (spin && spin.midCount > 0) tabs.push({ id: 'spin', label: '360° 회전' });
  tabs.push({ id: 'photo', label: '실차 장착' });
  if (hasVideo) tabs.push({ id: 'video', label: '▶ 설치 영상' });

  // 한 번 고른 탭은 옵션(제품)을 넘겨도 유지. 그 제품에 없는 탭이면 아래에서 실차 장착으로
  const [picked, setPicked] = useState<Tab | null>(state.tab ?? null);
  const auto: Tab = picked ?? defaultSpinTab(spin, [name]);
  let tab: Tab = auto;
  if (!tabs.some((t) => t.id === tab)) tab = 'photo';
  const showTabs = tabs.length > 1;

  // 실차 사진 갤러리(제품당 여러 장) — 제품이 바뀌면 첫 장으로
  const [gal, setGal] = useState<{ index: number; i: number }>({ index, i: 0 });
  const gi = gal.index === index ? Math.min(gal.i, Math.max(0, gallery.length - 1)) : 0;
  const gMany = gallery.length > 1;
  const setGi = (i: number) => setGal({ index, i: ((i % gallery.length) + gallery.length) % gallery.length });

  // 설치 영상 선택(영상이 여러 개인 제품)
  const [vid, setVid] = useState<{ index: number; i: number }>({ index, i: 0 });
  const vi = vid.index === index ? Math.min(vid.i, Math.max(0, videos.length - 1)) : 0;

  const go = (d: number) => {
    if (tab === 'photo' && gMany) {
      setGi(gi + d);
      return;
    }
    if (!many) return;
    onIndex((index + d + photos.length) % photos.length);
  };
  const navVisible = tab === 'photo' ? gMany || many : tab !== 'spin' && tab !== 'video' && many;

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (tab === 'photo' && e.key === 'ArrowRight') go(1);
      else if (tab === 'photo' && e.key === 'ArrowLeft') go(-1);
      else if (tab === 'video' && videos.length > 1 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        setVid({ index, i: (vi + (e.key === 'ArrowRight' ? 1 : videos.length - 1)) % videos.length });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, photos.length, tab, gi, gMany, gallery.length, vi, videos.length]);

  // 옆 실차 사진 미리 받기
  useEffect(() => {
    if (tab !== 'photo' || !gMany) return;
    for (const d of [1, -1]) {
      const p = gallery[(gi + d + gallery.length) % gallery.length];
      if (p) {
        const im = new Image();
        im.src = p.src;
      }
    }
  }, [tab, gi, gMany, gallery]);

  const thumbsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = thumbsRef.current?.querySelector<HTMLElement>('.on');
    el?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [gi, tab]);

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
  const cur = gMany || gallery.length === 1 ? gallery[gi] : undefined;
  const imgSrc = cur?.src || photo.src;
  const video = videos[vi];

  return createPortal(
    <div
      className={`b-lb${showTabs ? ' has-tabs' : ''}${tab === 'photo' && gMany ? ' has-thumbs' : ''}`}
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
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setPicked(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      ) : null}
      {tab === 'spin' && spin ? (
        <SpinViewer key={spin.slug} entry={spin} label={photo.alt} />
      ) : tab === 'video' && video ? (
        <div className="b-lb-videos" onClick={(e) => e.stopPropagation()}>
          {videos.length > 1 ? (
            <div className="b-lb-vpick" role="tablist" aria-label="영상 선택">
              {videos.map((v, i) => (
                <button key={v.src} type="button" role="tab" aria-selected={i === vi} className={i === vi ? 'on' : ''} onClick={() => setVid({ index, i })}>
                  <Play size={12} fill="currentColor" aria-hidden /> {v.title}
                  {formatDuration(v.durationSec) ? <small>{formatDuration(v.durationSec)}</small> : null}
                </button>
              ))}
            </div>
          ) : (
            <div className="b-lb-vtitle">{video.title}</div>
          )}
          <InlineVideo key={video.src} src={video.src} poster={gallery[0]?.src || undefined} title={`${photo.alt || name} ${video.title}`} />
          {guide ? (
            <a className="b-lb-vguide" href={guide} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={14} /> 설치 방법 링크 새 창에서 보기
            </a>
          ) : null}
        </div>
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
          {navVisible ? (
            <button type="button" className="b-lb-nav prev" onClick={() => go(-1)} aria-label="이전 사진">
              <ChevronLeft size={28} />
            </button>
          ) : null}
          {imgSrc ? (
            <img
              key={imgSrc}
              className="b-lb-img"
              src={imgSrc}
              alt={photo.alt ? `${photo.alt}${gallery.length ? ` 실차 사진 ${gi + 1}` : ''}` : ''}
              onClick={(e) => e.stopPropagation()}
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
            />
          ) : (
            <p className="b-lb-empty">실차 사진이 아직 없어요</p>
          )}
          {navVisible ? (
            <button type="button" className="b-lb-nav next" onClick={() => go(1)} aria-label="다음 사진">
              <ChevronRight size={28} />
            </button>
          ) : null}
          {gMany ? (
            <div className="b-lb-gallery" onClick={(e) => e.stopPropagation()}>
              <div className="b-lb-count" aria-live="polite">
                {gi + 1} / {gallery.length}
              </div>
              <div className="b-lb-thumbs" ref={thumbsRef} role="tablist" aria-label="실차 사진 목록">
                {gallery.map((p, i) => (
                  <button key={p.src} type="button" role="tab" aria-selected={i === gi} className={i === gi ? 'on' : ''} onClick={() => setGi(i)} aria-label={`실차 사진 ${i + 1}`}>
                    <img src={p.card} alt="" loading="lazy" decoding="async" draggable={false} />
                  </button>
                ))}
              </div>
              {many ? (
                <div className="b-lb-products" aria-label="다른 옵션 보기">
                  <button type="button" onClick={() => onIndex((index - 1 + photos.length) % photos.length)} aria-label="이전 옵션">
                    <ChevronLeft size={14} />
                  </button>
                  <span>
                    {photo.alt || name} · 옵션 {index + 1}/{photos.length}
                  </span>
                  <button type="button" onClick={() => onIndex((index + 1) % photos.length)} aria-label="다음 옵션">
                    <ChevronRight size={14} />
                  </button>
                </div>
              ) : null}
            </div>
          ) : many ? (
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
