/**
 * 360° 스핀(WebP 이미지 시퀀스) 매니페스트 로더.
 * 파일: public/product-spin/manifest.json → `${BASE_URL}product-spin/manifest.json`
 * 파일이 없거나(404·HTML 폴백), 비었거나, 형식이 틀려도 빈 맵을 돌려주고 기존 페이지는 그대로 동작한다.
 *
 * 받는 형식 (자세한 표준은 scripts/SPIN_MANIFEST.md):
 *  A) { "version": 1, "products": { "<제품명>": { slug, poster?, midCount?, highCount?, defaultTab? } } }
 *  B) { "<제품명>": { slug, ... } }                       (products 없이 바로 맵)
 *  C) [ { name|product|key: "<제품명>", slug, ... }, ... ]  (배열)
 *  D) { "products": [ ... ] }
 * 값은 문자열 slug 하나여도 됨: { "<제품명>": "<slug>" }
 */

export type SpinTab = 'spin' | 'photo';

export interface SpinEntry {
  /** 주문 관리 앱 제품명 (키) */
  name: string;
  slug: string;
  /** poster 이미지 절대(상대) URL */
  poster: string;
  midCount: number;
  highCount: number;
  defaultTab?: SpinTab;
}

export type SpinManifest = Record<string, SpinEntry>;

export const SPIN_DEFAULT_MID = 36;
export const SPIN_DEFAULT_HIGH = 24;
const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function spinRoot(): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base.endsWith('/') ? base : `${base}/`}product-spin/`;
}

function safeRel(p: unknown): string | null {
  if (typeof p !== 'string') return null;
  const t = p.trim().replace(/^\.?\//, '');
  if (!t || t.includes('..') || /^[a-z]+:/i.test(t) || t.startsWith('/')) return null;
  return t;
}

function count(v: unknown, dflt: number): number {
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) return dflt;
  const i = Math.floor(n);
  return i >= 0 && i <= 360 ? i : dflt;
}

function entryOf(name: string, raw: unknown, root: string): SpinEntry | null {
  const key = name.trim();
  if (!key) return null;
  const o: Record<string, unknown> = typeof raw === 'string' ? { slug: raw } : raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const slug = typeof o.slug === 'string' ? o.slug.trim() : '';
  if (!SLUG_RE.test(slug)) return null;
  const posterRel = safeRel(o.poster);
  const poster = posterRel ? `${root}${posterRel.includes('/') ? posterRel : `${slug}/${posterRel}`}` : `${root}${slug}/poster.webp`;
  const mid = o.midCount ?? o.mid ?? (o.frames && typeof o.frames === 'object' ? (o.frames as Record<string, unknown>).mid : undefined);
  const high = o.highCount ?? o.high ?? (o.frames && typeof o.frames === 'object' ? (o.frames as Record<string, unknown>).high : undefined);
  const tab = o.defaultTab ?? o.default;
  const out: SpinEntry = {
    name: key,
    slug,
    poster,
    midCount: count(mid, SPIN_DEFAULT_MID),
    highCount: count(high, SPIN_DEFAULT_HIGH),
  };
  if (tab === 'spin' || tab === 'photo') out.defaultTab = tab;
  // 프레임이 하나도 없으면 스핀으로 보지 않음
  if (out.midCount <= 0 && out.highCount <= 0) return null;
  return out;
}

/** 어떤 형태든 {제품명: SpinEntry} 로 정규화. 잘못된 항목은 건너뜀 */
export function parseSpinManifest(data: unknown, root = spinRoot()): SpinManifest {
  const out: SpinManifest = {};
  if (!data || typeof data !== 'object') return out;
  const add = (name: unknown, raw: unknown) => {
    if (typeof name !== 'string') return;
    const e = entryOf(name, raw, root);
    if (e) out[e.name] = e;
  };
  const fromArray = (arr: unknown[]) => {
    for (const it of arr) {
      if (!it || typeof it !== 'object') continue;
      const r = it as Record<string, unknown>;
      add(r.name ?? r.product ?? r.key ?? r.title, r);
    }
  };
  if (Array.isArray(data)) {
    fromArray(data);
    return out;
  }
  const obj = data as Record<string, unknown>;
  const body = obj.products !== undefined ? obj.products : obj;
  if (Array.isArray(body)) fromArray(body);
  else if (body && typeof body === 'object') {
    for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
      if (body === obj && (k === 'version' || k === 'generatedAt' || k === 'updatedAt')) continue;
      add(k, v);
    }
  }
  applySpinAliases(out);
  return out;
}

/** 스핀 매니페스트 이름 ↔ 주문관리 정식 제품명이 다를 때 둘 다로 찾을 수 있게 별칭 등록 */
export const SPIN_NAME_ALIASES: Record<string, string[]> = {
  '한쑈 블랙박스 커버': ['한쑈 블랙박스 벤틸 커버'],
  '한쑈 블랙박스 벤틸 커버': ['한쑈 블랙박스 커버'],
};

function applySpinAliases(out: SpinManifest): void {
  for (const [from, tos] of Object.entries(SPIN_NAME_ALIASES)) {
    const e = out[from];
    if (!e) continue;
    for (const to of tos) if (!out[to]) out[to] = { ...e, name: to };
  }
}

let cache: Promise<SpinManifest> | null = null;

/** 매니페스트 한 번만 받아 캐시. 실패하면 {} */
export function loadSpinManifest(): Promise<SpinManifest> {
  if (cache) return cache;
  cache = (async () => {
    try {
      const res = await fetch(`${spinRoot()}manifest.json`, { cache: 'no-cache' });
      if (!res.ok) return {};
      const text = await res.text();
      if (!text.trim() || text.trim().startsWith('<')) return {};
      return parseSpinManifest(JSON.parse(text));
    } catch {
      return {};
    }
  })();
  return cache;
}

export type SpinAngle = 'mid' | 'high';

export function spinFrameUrl(entry: SpinEntry, angle: SpinAngle, index: number, root = spinRoot()): string {
  return `${root}${entry.slug}/${angle}/${String(index).padStart(2, '0')}.webp`;
}

export function spinCount(entry: SpinEntry, angle: SpinAngle): number {
  return angle === 'mid' ? entry.midCount : entry.highCount;
}

/** 각도를 바꿀 때 회전 비율 유지 */
export function remapFrame(index: number, fromCount: number, toCount: number): number {
  if (fromCount <= 0 || toCount <= 0) return 0;
  return Math.round((index / fromCount) * toCount) % toCount;
}

/** 트럭 MAT 는 실차·배치도 중심 → 기본 탭은 실차 장착 */
export const SPIN_PHOTO_FIRST = ['트럭 MAT'];

export function defaultSpinTab(entry: SpinEntry | undefined, names: string[]): SpinTab {
  if (!entry || (entry.midCount <= 0 && entry.highCount <= 0)) return 'photo';
  if (entry.defaultTab) return entry.defaultTab;
  if (names.includes(entry.name) && SPIN_PHOTO_FIRST.includes(entry.name)) return 'photo';
  return 'spin';
}
