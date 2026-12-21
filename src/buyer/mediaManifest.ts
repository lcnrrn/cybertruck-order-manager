/**
 * 실차 사진·설치 영상(웹용 미디어 번들) 매니페스트 로더.
 * 파일: public/product-media/manifest.json → `${BASE_URL}product-media/manifest.json`
 * 파일이 없거나(404·HTML 폴백), 비었거나, 형식이 틀려도 빈 맵을 돌려주고 기존 페이지는 그대로 동작한다.
 *
 * 형식:
 * { "version": 1, "products": { "<주문관리 정식 제품명>": {
 *     "slug": "...",
 *     "photos": [{ "src": "product-media/photos/<slug>/01.webp", "card": "product-media/photos/<slug>/01_card.webp" }],
 *     "videos": [{ "src": "product-media/videos/<slug>_install.mp4", "title": "설치 영상", "durationSec": 18.1 }]
 * } } }
 * src/card 는 사이트 루트 기준(product-media/...) 상대경로. product-media/ 접두어가 없으면 붙여서 해석한다.
 */

export interface MediaPhoto {
  /** 큰 사진(약 1600px) URL */
  src: string;
  /** 카드·썸네일용(약 800px) URL */
  card: string;
}

export interface MediaVideo {
  src: string;
  title: string;
  durationSec?: number;
}

export interface MediaEntry {
  /** 주문 관리 앱 정식 제품명 (키) */
  name: string;
  slug: string;
  photos: MediaPhoto[];
  videos: MediaVideo[];
}

export type MediaManifest = Record<string, MediaEntry>;

/** 미디어 매니페스트 이름이 주문관리 정식명과 다를 때 대비한 별칭 (매니페스트 이름 → 같이 등록할 이름) */
export const MEDIA_NAME_ALIASES: Record<string, string[]> = {
  '한쑈 블랙박스 커버': ['한쑈 블랙박스 벤틸 커버'],
  '한쑈 블랙박스 벤틸 커버': ['한쑈 블랙박스 커버'],
};

export function siteRoot(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

export function mediaRoot(): string {
  return `${siteRoot()}product-media/`;
}

function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** 매니페스트 상대경로 → 실제 URL. 외부 URL·경로 탈출은 null */
export function mediaUrl(p: unknown, root = siteRoot()): string | null {
  if (typeof p !== 'string') return null;
  let t = p.trim().replace(/^\.?\//, '');
  if (!t || t.includes('..') || /^[a-z][a-z0-9+.-]*:/i.test(t) || t.startsWith('//')) return null;
  t = t
    .split('/')
    .map((s) => encodeURIComponent(decodeSafe(s)))
    .join('/');
  if (!t.startsWith('product-media/')) t = `product-media/${t}`;
  return `${root}${t}`;
}

function entryOf(name: string, raw: unknown, root: string): MediaEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const photos: MediaPhoto[] = [];
  if (Array.isArray(o.photos)) {
    for (const p of o.photos) {
      if (!p || typeof p !== 'object') continue;
      const q = p as Record<string, unknown>;
      const src = mediaUrl(q.src, root);
      if (!src) continue;
      const card = mediaUrl(q.card, root) || src;
      if (photos.some((x) => x.src === src)) continue;
      photos.push({ src, card });
    }
  }
  const videos: MediaVideo[] = [];
  if (Array.isArray(o.videos)) {
    for (const v of o.videos) {
      if (!v || typeof v !== 'object') continue;
      const q = v as Record<string, unknown>;
      const src = mediaUrl(q.src, root);
      if (!src || !/\.(mp4|webm|m4v)$/i.test(src)) continue;
      if (videos.some((x) => x.src === src)) continue;
      const title = typeof q.title === 'string' && q.title.trim() ? q.title.trim() : `영상 ${videos.length + 1}`;
      const d = typeof q.durationSec === 'number' && Number.isFinite(q.durationSec) ? q.durationSec : undefined;
      videos.push(d !== undefined ? { src, title, durationSec: d } : { src, title });
    }
  }
  if (!photos.length && !videos.length) return null;
  return { name, slug: typeof o.slug === 'string' ? o.slug : '', photos, videos };
}

export function parseMediaManifest(data: unknown, root = siteRoot()): MediaManifest {
  const out: MediaManifest = {};
  if (!data || typeof data !== 'object' || Array.isArray(data)) return out;
  const obj = data as Record<string, unknown>;
  const body =
    obj.products && typeof obj.products === 'object' && !Array.isArray(obj.products) ? (obj.products as Record<string, unknown>) : obj;
  for (const [k, v] of Object.entries(body)) {
    const name = k.trim();
    if (!name || name === 'version' || name === 'generatedAt' || name === 'updatedAt') continue;
    const e = entryOf(name, v, root);
    if (e) out[name] = e;
  }
  for (const [from, tos] of Object.entries(MEDIA_NAME_ALIASES)) {
    const e = out[from];
    if (!e) continue;
    for (const to of tos) if (!out[to]) out[to] = { ...e, name: to };
  }
  return out;
}

let cache: Promise<MediaManifest> | null = null;

export function loadMediaManifest(): Promise<MediaManifest> {
  if (cache) return cache;
  cache = (async () => {
    try {
      const res = await fetch(`${mediaRoot()}manifest.json`, { cache: 'no-cache' });
      if (!res.ok) return {};
      const text = await res.text();
      if (!text.trim() || text.trim().startsWith('<')) return {};
      return parseMediaManifest(JSON.parse(text));
    } catch {
      return {};
    }
  })();
  return cache;
}

export function formatDuration(sec?: number): string {
  if (sec === undefined || !Number.isFinite(sec) || sec <= 0) return '';
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
