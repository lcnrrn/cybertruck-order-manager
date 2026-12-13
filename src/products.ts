import { markSettingChanged } from './settingsMeta';

const STORAGE_KEY = 'cybertruck-products-v1';

export type ProductColor = {
  bg: string;
  border: string;
  text: string;
};

export type Product = {
  name: string;
  color: ProductColor;
  /** 판매가(원) */
  price?: number;
  /** 필라멘트 소모량(g) / 1개 */
  grams?: number;
  /** 출력 시간(분) / 1개 */
  minutes?: number;
  /** 필라멘트 구성 (여러 재질 가능) — 있으면 grams는 합계 */
  filaments?: { typeId: string; grams: number }[];
  /** 구성품(부품) — 있으면 1세트 g·분은 구성품 합계 (grams·minutes·filaments 는 저장할 때 합계로 맞춰 둠) */
  parts?: ProductPart[];
  /** 판매 시작 시각(ms) — 이 시각 전에 들어온 주문은 이 제품으로 매칭하지 않음(기존 주문 그대로) */
  since?: number;
  /** 판매 중지 시각(ms) — 새 주문 화면·구매자 페이지에서 숨김. 그 전 주문은 계속 이 제품·가격으로 계산 */
  retiredAt?: number;
  /** 구매자 주문 페이지·제품 선택 화면에 보이는 안내 문구 (제품 관리에서 수정) */
  note?: string;
  /** 설치 가이드 URL (유튜브·드라이브 등). 있으면 주문·조회 페이지에 「설치 방법 보기」 */
  guideUrl?: string;
};

/** 제품 이름 → 판매 기간 (카탈로그를 읽을 때마다 갱신) — 주문 품목 매칭이 주문 시각 기준으로 제품을 고름 */
const LIFE = new Map<string, { since?: number; retiredAt?: number }>();
export function registerProductLife(list: Product[]): void {
  for (const p of list) {
    if (p.since || p.retiredAt) LIFE.set(p.name, { since: p.since, retiredAt: p.retiredAt });
    else LIFE.delete(p.name);
  }
}
/** 주문 시각 at 에 이 제품을 고를 수 있나.
 * at 없음(0/undefined) = 옛 주문으로 봄: 나중에 생긴 제품(since)은 빼고, 판매 중지 제품은 넣음.
 * 새 주문은 Date.now() 를 넘기면 됨. */
export function nameAvailableAt(name: string, at: number | undefined, includeRetired = false): boolean {
  const l = LIFE.get(name);
  if (!l) return true;
  const known = typeof at === 'number' && at > 0;
  const t = known ? at! : 0;
  if (l.since && t < l.since) return false;
  if (!includeRetired && l.retiredAt && known && t >= l.retiredAt) return false;
  return true;
}
export function isRetired(p: Product): boolean {
  return !!p.retiredAt && p.retiredAt <= Date.now();
}
/** 새 주문에서 고를 수 있는 제품 (판매 중지 제외) */
export function activeProducts(list: Product[]): Product[] {
  return list.filter((p) => !isRetired(p));
}

/** 세트 제품의 구성품 1종 — qty: 1세트에 들어가는 개수, grams/minutes: 1개당 (minutes 0 = 시간 미입력) */
export interface ProductPart {
  name: string;
  qty: number;
  grams: number;
  minutes: number;
}

function normalizeParts(v: unknown): ProductPart[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0);
  const out: ProductPart[] = [];
  for (const x of v) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    const name = typeof o.name === 'string' ? o.name.trim() : '';
    if (!name || out.some((p) => p.name === name)) continue;
    out.push({ name, qty: Math.max(1, Math.round(n(o.qty)) || 1), grams: n(o.grams), minutes: n(o.minutes) });
  }
  return out.length ? out : undefined;
}

/** 구성품 합계 (1세트) */
export function partsTotals(parts: ProductPart[] | undefined): { grams: number; minutes: number; pieces: number; missingTime: string[] } {
  const list = parts || [];
  return {
    grams: list.reduce((s, p) => s + p.qty * p.grams, 0),
    minutes: list.reduce((s, p) => s + p.qty * p.minutes, 0),
    pieces: list.reduce((s, p) => s + p.qty, 0),
    missingTime: list.filter((p) => !(p.minutes > 0)).map((p) => p.name),
  };
}

/** 구성품이 있으면 grams·minutes·filaments(재질 비율 유지)를 구성품 합계로 맞춤 — 옛 버전·필라멘트 차감·원가 계산이 그대로 합계를 씀 */
export function withPartTotals(p: Product): Product {
  if (!p.parts?.length) return p;
  const t = partsTotals(p.parts);
  const next: Product = { ...p, grams: Math.round(t.grams * 100) / 100, minutes: Math.round(t.minutes) };
  const fil = p.filaments || [];
  if (fil.length) {
    const sum = fil.reduce((s, f) => s + (f.grams > 0 ? f.grams : 0), 0);
    next.filaments = fil.map((f, i) => ({
      typeId: f.typeId,
      grams: Math.round((sum > 0 ? ((f.grams > 0 ? f.grams : 0) / sum) * t.grams : i === 0 ? t.grams : 0) * 100) / 100,
    }));
  }
  return next;
}

/** Dark-theme-friendly swatch palette (~12) for product chips. */
export const PRODUCT_COLOR_PALETTE: ProductColor[] = [
  { bg: '#1e3a5f', border: '#3b82f6', text: '#bfdbfe' },
  { bg: '#3b1f5e', border: '#a855f7', text: '#e9d5ff' },
  { bg: '#14532d', border: '#22c55e', text: '#bbf7d0' },
  { bg: '#7c2d12', border: '#f97316', text: '#fed7aa' },
  { bg: '#831843', border: '#ec4899', text: '#fbcfe8' },
  { bg: '#155e75', border: '#06b6d4', text: '#a5f3fc' },
  { bg: '#713f12', border: '#eab308', text: '#fef08a' },
  { bg: '#312e81', border: '#818cf8', text: '#c7d2fe' },
  { bg: '#881337', border: '#f43f5e', text: '#fecdd3' },
  { bg: '#134e4a', border: '#14b8a6', text: '#99f6e4' },
  { bg: '#44403c', border: '#a8a29e', text: '#e7e5e4' },
  { bg: '#1e293b', border: '#64748b', text: '#cbd5e1' },
];

const DEFAULT_NAMES = [
  '휴대폰 마운트 거치대',
  '태블릿 마그네틱 거치대',
  'DC콤보+J1772 거치대',
  '안전벨트 클립 (뒷자석 3개)',
  '안전벨트 클립 (풀셋 5개)',
  '트럭 MAT',
  '손잡이커버(앞자리)',
  '손잡이커버(뒷자리)',
  '견인고리 커버',
  '전면 번호판 로고',
  '비스트 앰블럼',
  '냉장고 버튼 커버 및 고정핀',
  '우체국 택배',
] as const;

/** Built-in default catalog with distinct colors. */
export const DEFAULT_PRODUCTS: Product[] = DEFAULT_NAMES.map((name, i) => ({
  name,
  color: PRODUCT_COLOR_PALETTE[i % PRODUCT_COLOR_PALETTE.length],
}));

/** 손잡이 커버를 앞/뒤로 나누기 전 제품 — 기존 주문 매칭·단가·출력 통계용으로 카탈로그에 남겨 둠 */
export const HANDLE_COVER_SET = '손잡이 커버 Set (4EA)';
export const HANDLE_COVER_FRONT = '손잡이커버(앞자리)';
export const HANDLE_COVER_REAR = '손잡이커버(뒷자리)';
/** 뒷자리 기본 호환 안내 — 제품 관리의 note 로 수정 가능 */
export const HANDLE_COVER_REAR_NOTE = '⚠️ 2026년 7월 이후 생산 차량은 호환되지 않아요';
const HANDLE_COVER_REAR_COLOR: ProductColor = { bg: '#5c3d0e', border: '#ca8a04', text: '#fde68a' };

/** 전면 번호판 로고 바로 뒤에 넣는 새 제품 — 가격·중량·시간은 전면 값을 복사(나중에 수정) */
export const REAR_PLATE_LOGO = '뒷자리 번호판 로고';
/** 목록 맨 끝(기타·택배 앞)에 넣는 새 제품 — 가격·중량·시간은 임시값(나중에 수정) */
export const REAR_CAMERA_VENT = '후면 카메라 밴틸';
const REAR_PLATE_COLOR: ProductColor = { bg: '#1e3a5f', border: '#3b82f6', text: '#bfdbfe' };
const REAR_CAMERA_VENT_COLOR: ProductColor = { bg: '#44403c', border: '#a8a29e', text: '#e7e5e4' };

function halfFilaments(src: Product | undefined): { typeId: string; grams: number }[] | undefined {
  const fil = src?.filaments;
  if (!fil?.length) return undefined;
  return fil.map((f) => ({ typeId: f.typeId, grams: Math.round((f.grams / 2) * 100) / 100 }));
}

function handleCoverFromSet(src: Product | undefined, name: string, color: ProductColor, minutes: number, since: number): Product {
  const grams = src && typeof src.grams === 'number' ? Math.round((src.grams / 2) * 100) / 100 : 195.5;
  const filaments = halfFilaments(src);
  const p: Product = { name, color, price: 10000, grams, minutes, since };
  if (filaments?.length) p.filaments = filaments;
  if (name === HANDLE_COVER_REAR) p.note = HANDLE_COVER_REAR_NOTE;
  return p;
}

/**
 * 카탈로그에 앞자리/뒷자리가 없으면 세트(4EA) 기준으로 추가하고, 세트는 판매 중지로 남김.
 * 기존 주문은 세트 이름·2만 원·출력/필라멘트 그대로. 새 제품 1개 ≈ 세트의 절반(195.5g, 앞 152분 / 뒤 151분).
 */
export function migrateHandleCovers(list: Product[]): Product[] | null {
  const hasFront = list.some((p) => p.name === HANDLE_COVER_FRONT);
  const hasRear = list.some((p) => p.name === HANDLE_COVER_REAR);
  const setIdx = list.findIndex((p) => p.name === HANDLE_COVER_SET);
  const src = setIdx >= 0 ? list[setIdx] : list.find((p) => p.name === '손잡이 커버');
  let changed = false;
  const out = list.map((p) => {
    let next = p;
    if ((p.name === HANDLE_COVER_SET || p.name === '손잡이 커버') && !p.retiredAt) {
      changed = true;
      next = { ...next, retiredAt: Date.now() };
    }
    if (p.name === HANDLE_COVER_REAR && !(next.note && next.note.trim())) {
      changed = true;
      next = { ...next, note: HANDLE_COVER_REAR_NOTE };
    }
    return next;
  });
  if (hasFront && hasRear) return changed ? out : null;
  const now = Date.now();
  const totalMin = src && typeof src.minutes === 'number' ? src.minutes : 303;
  const frontMin = Math.ceil(totalMin / 2);
  const rearMin = Math.max(0, totalMin - frontMin);
  const front = handleCoverFromSet(src, HANDLE_COVER_FRONT, src?.color ?? PRODUCT_COLOR_PALETTE[6], frontMin, now);
  const rear = handleCoverFromSet(src, HANDLE_COVER_REAR, HANDLE_COVER_REAR_COLOR, rearMin, now);
  const at = setIdx >= 0 ? setIdx + 1 : src ? out.findIndex((p) => p.name === src.name) + 1 : out.length;
  if (setIdx >= 0 && !out[setIdx].retiredAt) {
    out[setIdx] = { ...out[setIdx], retiredAt: now };
  }
  const insert: Product[] = [];
  if (!hasFront) insert.push(front);
  if (!hasRear) insert.push(rear);
  out.splice(Math.max(0, at), 0, ...insert);
  return out;
}

function copyFrontPlateAsRear(src: Product | undefined, since: number): Product {
  const p: Product = {
    name: REAR_PLATE_LOGO,
    color: src?.color ? { ...src.color } : REAR_PLATE_COLOR,
    price: typeof src?.price === 'number' ? src.price : 50000,
    grams: typeof src?.grams === 'number' ? src.grams : 262.16,
    minutes: typeof src?.minutes === 'number' ? src.minutes : 557,
    since,
  };
  if (src?.filaments?.length) p.filaments = src.filaments.map((f) => ({ typeId: f.typeId, grams: f.grams }));
  else p.filaments = [{ typeId: 'default', grams: 239.19 }, { typeId: 'ft-mvbipy1f-pjhu', grams: 22.97 }];
  return p;
}

function placeholderRearCameraVent(since: number): Product {
  return {
    name: REAR_CAMERA_VENT,
    color: REAR_CAMERA_VENT_COLOR,
    price: 10000,
    grams: 20,
    minutes: 60,
    filaments: [{ typeId: 'default', grams: 20 }],
    since,
  };
}

/** 카탈로그에 뒷자리 번호판 로고·후면 카메라 밴틸이 없으면 추가. 이미 있으면 그대로(기존 가격·사진 안 바꿈). */
export function migrateCatalogAdditions(list: Product[]): Product[] | null {
  const hasPlate = list.some((p) => p.name === REAR_PLATE_LOGO);
  const hasVent = list.some((p) => p.name === REAR_CAMERA_VENT);
  if (hasPlate && hasVent) return null;
  const now = Date.now();
  const out = list.slice();
  if (!hasPlate) {
    const frontIdx = out.findIndex((p) => p.name === '전면 번호판 로고');
    const front = frontIdx >= 0 ? out[frontIdx] : undefined;
    const at = frontIdx >= 0 ? frontIdx + 1 : out.length;
    out.splice(Math.max(0, at), 0, copyFrontPlateAsRear(front, now));
  }
  if (!out.some((p) => p.name === REAR_CAMERA_VENT)) {
    const specials = out
      .map((p, i) => (p.name === '기타' || p.name === '우체국 택배' ? i : -1))
      .filter((i) => i >= 0);
    const at = specials.length ? Math.min(...specials) : out.length;
    out.splice(at, 0, placeholderRearCameraVent(now));
  }
  return out;
}


function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function isColor(v: unknown): v is ProductColor {
  if (!v || typeof v !== 'object') return false;
  const c = v as Record<string, unknown>;
  return (
    typeof c.bg === 'string' &&
    typeof c.border === 'string' &&
    typeof c.text === 'string'
  );
}

function colorForName(name: string, index: number): ProductColor {
  return PRODUCT_COLOR_PALETTE[index % PRODUCT_COLOR_PALETTE.length] ??
    PRODUCT_COLOR_PALETTE[hashString(name) % PRODUCT_COLOR_PALETTE.length];
}


/** http(s) URL만 허용. 빈 값 → undefined, 잘못된 값 → false */
export function normalizeGuideUrl(raw: string): string | undefined | false {
  const t = raw.trim();
  if (!t) return undefined;
  try {
    const u = new URL(t);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
  } catch {
    /* invalid */
  }
  return false;
}

/** Normalize raw localStorage value (string[] or Product[]) → Product[]. */
export function normalizeProducts(list: unknown): Product[] | null {
  if (!Array.isArray(list)) return null;
  const out: Product[] = [];
  const seen = new Set<string>();
  let i = 0;
  for (const item of list) {
    let name = '';
    let color: ProductColor | null = null;
    let price: number | undefined;
    let grams: number | undefined;
    let minutes: number | undefined;
    let filaments: { typeId: string; grams: number }[] | undefined;
    let parts: ProductPart[] | undefined;
    let since: number | undefined;
    let retiredAt: number | undefined;
    let note: string | undefined;
    let guideUrl: string | undefined;
    if (typeof item === 'string') {
      name = item.trim();
    } else if (item && typeof item === 'object') {
      const o = item as Record<string, unknown>;
      if (typeof o.name === 'string') name = o.name.trim();
      if (isColor(o.color)) color = o.color;
      if (typeof o.price === 'number' && Number.isFinite(o.price) && o.price >= 0) price = o.price;
      if (typeof o.grams === 'number' && Number.isFinite(o.grams) && o.grams >= 0) grams = o.grams;
      if (typeof o.minutes === 'number' && Number.isFinite(o.minutes) && o.minutes >= 0) minutes = o.minutes;
      parts = normalizeParts(o.parts);
      if (typeof o.since === 'number' && o.since > 0) since = o.since;
      if (typeof o.retiredAt === 'number' && o.retiredAt > 0) retiredAt = o.retiredAt;
      if (typeof o.note === 'string' && o.note.trim()) note = o.note.trim();
      if (typeof o.guideUrl === 'string') {
        const g = normalizeGuideUrl(o.guideUrl);
        if (g) guideUrl = g;
      }
      if (Array.isArray(o.filaments)) {
        filaments = (o.filaments as unknown[])
          .filter((f): f is { typeId: string; grams: number } =>
            !!f && typeof (f as { typeId?: unknown }).typeId === 'string' && typeof (f as { grams?: unknown }).grams === 'number')
          .map((f) => ({ typeId: f.typeId, grams: f.grams }));
      }
    }
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const p: Product = { name, color: color ?? colorForName(name, i) };
    if (price !== undefined) p.price = price;
    if (grams !== undefined) p.grams = grams;
    if (minutes !== undefined) p.minutes = minutes;
    if (filaments && filaments.length) p.filaments = filaments;
    if (parts) p.parts = parts;
    if (since) p.since = since;
    if (retiredAt) p.retiredAt = retiredAt;
    if (note) p.note = note;
    if (guideUrl) p.guideUrl = guideUrl;
    out.push(p);
    i += 1;
  }
  if (out.length) registerProductLife(out);
  return out.length > 0 ? out : null;
}

/** Load product catalog; migrate string[] → {name,color} and persist. */
export function getProducts(): Product[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      const normalized = normalizeProducts(parsed);
      if (normalized) {
        // Persist migration if old string[] (or missing colors) was stored
        const needsRewrite =
          Array.isArray(parsed) &&
          (parsed.some((x) => typeof x === 'string') ||
            parsed.some(
              (x) =>
                x &&
                typeof x === 'object' &&
                !isColor((x as Record<string, unknown>).color),
            ));
        const afterHandles = migrateHandleCovers(normalized);
        const afterAdds = migrateCatalogAdditions(afterHandles || normalized);
        const list = afterAdds || afterHandles || normalized;
        const migrated = !!(afterHandles || afterAdds);
        registerProductLife(list);
        if (needsRewrite || migrated) {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(list.map(withPartTotals)));
            if (migrated) markSettingChanged('products');
          } catch {
            /* ignore */
          }
        }
        return list;
      }
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_PRODUCTS.map((p) => ({ ...p, color: { ...p.color } }));
}

/** Persist product list. Empty / invalid writes are ignored. */
export function setProducts(list: Product[]): void {
  const normalized = normalizeProducts(list);
  if (!normalized) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized.map(withPartTotals)));
    markSettingChanged('products');
  } catch {
    /* ignore */
  }
}

export function getProductNames(products: Product[] = getProducts()): string[] {
  return products.map((p) => p.name);
}

export function getProductColor(
  name: string,
  products: Product[] = getProducts(),
): ProductColor {
  const found = products.find((p) => p.name === name);
  if (found) return found.color;
  return colorForName(name, hashString(name));
}

/**
 * Strip Korean price tokens like `13,000원` / `4500원` from item text.
 * Quantities such as `3개` are preserved.
 */
export function stripItemPrices(text: string): string {
  return text
    .replace(/\s*[\d,]+(?:\.\d+)?\s*원/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function normalizeMatchKey(s: string): string {
  return stripItemPrices(s)
    .replace(/[()[\]{}]/g, ' ')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const prev = new Array<number>(cols);
  const cur = new Array<number>(cols);
  for (let j = 0; j < cols; j++) prev[j] = j;
  for (let i = 1; i < rows; i++) {
    cur[0] = i;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j < cols; j++) prev[j] = cur[j];
  }
  return prev[b.length];
}

function isRequestPart(part: string): boolean {
  return /^\s*(요청|메모)\s*[:：]/.test(part);
}

/** Score how well an items fragment matches a catalog product name (0 = none). */
export function scoreCatalogMatch(part: string, catalogName: string): number {
  const cleaned = stripItemPrices(part).trim();
  if (!cleaned || isRequestPart(cleaned)) return 0;

  if (cleaned === catalogName) return 100;

  const aliases: Record<string, string[]> = {
    [HANDLE_COVER_FRONT]: ['운전석/조수석 손잡이 커버', '손잡이 커버 1set', '앞자리 손잡이', '손잡이커버 앞자리', '손잡이 커버(앞자리)', '손잡이커버(앞)'],
    [HANDLE_COVER_REAR]: ['뒷자리 손잡이', '손잡이커버 뒷자리', '손잡이 커버(뒷자리)', '뒷자석 손잡이', '손잡이커버(뒤)'],
  };
  const al = aliases[catalogName];
  if (al) {
    const nk = normalizeMatchKey(cleaned);
    for (const a of al) {
      if (cleaned === a || nk === normalizeMatchKey(a)) return 99;
    }
  }

  const p = normalizeMatchKey(cleaned);
  const c = normalizeMatchKey(catalogName);
  if (!p || !c) return 0;
  if (p === c) return 98;

  // Containment (e.g. "우체국 택배" in longer text, or option text inside catalog name)
  if (p.length >= 4 && c.includes(p)) return 85 + Math.min(p.length, 10);
  if (c.length >= 4 && p.includes(c)) return 85 + Math.min(c.length, 10);

  // Near-equal whole string (마운틴 ↔ 마운트)
  const maxLen = Math.max(p.length, c.length);
  const dist = levenshtein(p, c);
  const allowed = maxLen <= 8 ? 1 : 2;
  if (dist <= allowed) return 90 - dist;

  // Parenthetical option of catalog vs fragment (뒷자석 3개)
  const paren = catalogName.match(/\(([^)]+)\)/);
  if (paren) {
    const pn = normalizeMatchKey(paren[1]);
    if (pn && p) {
      if (pn === p) return 88;
      if (pn.length >= 3 && (pn.includes(p) || p.includes(pn))) return 80;
      const pd = levenshtein(pn, p);
      if (pd <= 1 && Math.min(pn.length, p.length) >= 3) return 82;
    }
  }

  // Token overlap with light fuzzy (좌석 ↔ 자석)
  const partTokens = cleaned
    .replace(/[()[\]{}]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const nameTokens = catalogName
    .replace(/[()[\]{}]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  if (partTokens.length === 0 || nameTokens.length === 0) return 0;

  let hits = 0;
  for (const pt of partTokens) {
    const pk = normalizeMatchKey(pt);
    const matched = nameTokens.some((nt) => {
      const nk = normalizeMatchKey(nt);
      if (!pk || !nk) return false;
      if (pk === nk || nk.includes(pk) || pk.includes(nk)) return true;
      return (
        Math.min(pk.length, nk.length) >= 3 &&
        levenshtein(pk, nk) <= 1
      );
    });
    if (matched) hits += 1;
  }
  const ratio = hits / partTokens.length;
  if (ratio >= 0.75 && hits >= 1) return 60 + Math.round(ratio * 20);
  return 0;
}

/**
 * 나중에 추가된 제품(since)이라도, 품목 조각이 제품 이름과 똑같으면(정규화 후 일치 포함) 그 제품으로 봄.
 * 주문 수정에서 나중에 생긴 제품을 직접 골라 저장하면 품목에 정확한 이름이 적히는데,
 * since 때문에 다시 메모로 밀려나 "추가가 안 되는" 문제를 막음. 비슷한 글자(퍼지) 매칭은 그대로 since 를 따름.
 */
export function exactLaterProduct(text: string, allNames: string[], at: number | undefined): string | null {
  const cleaned = stripItemPrices(text).trim();
  if (!cleaned || isRequestPart(cleaned)) return null;
  const key = normalizeMatchKey(cleaned);
  for (const name of allNames) {
    if (nameAvailableAt(name, at)) continue;
    const l = LIFE.get(name);
    if (!l?.since) continue;
    if (cleaned === name || (key && key === normalizeMatchKey(name))) return name;
  }
  return null;
}

/**
 * Split items by ` / ` or `,` and match catalog names (best-effort).
 * Strips price tokens first. Unmatched fragments become the free-text note.
 */
const ITEM_QTY_RE = /\s*(?:[xX×]\s*(\d{1,3})|(\d{1,3})\s*(?:개|ea|EA|세트|셋트|set|SET|pcs))\s*$/;

/** 조각 끝의 수량 표기(x3, ×3, 3개, 3세트) 분리 */
export function splitItemQty(part: string): { text: string; qty: number; explicit?: boolean } {
  const m = part.match(ITEM_QTY_RE);
  if (m && m.index !== undefined && m.index > 0) {
    const qty = Number(m[1] || m[2]) || 1;
    return { text: part.slice(0, m.index).trim(), qty: Math.max(1, qty), explicit: Boolean(m[1]) };
  }
  return { text: part.trim(), qty: 1 };
}

export function parseItemsAgainstCatalog(
  items: string,
  catalog: Product[] | string[],
  at?: number,
): { selected: string[]; note: string; qty: Record<string, number> } {
  const raw = stripItemPrices(items || '').trim();
  if (!raw) return { selected: [], note: '', qty: {} };

  // 새 주문(시각 없음)은 지금 파는 제품만, 기존 주문은 그때 팔던 제품으로
  const when = at && at > 0 ? at : Date.now();
  const allNames = catalog.map((c) => (typeof c === 'string' ? c : c.name));
  const liveNames = allNames.filter((n) => nameAvailableAt(n, when));
  const spare = allNames.filter((n) => !liveNames.includes(n) && nameAvailableAt(n, when, true));

  const parts = raw
    .split(/\s*\/\s*|\s*,\s*/)
    .map((p) => stripItemPrices(p).trim())
    .filter(Boolean);

  const qty: Record<string, number> = {};
  const extras: string[] = [];

  // 이미 고른 제품은 뒤로 (같은 점수일 때 다른 제품 우선 — 기존 동작 유지), 없으면 같은 제품 수량 합산
  const bestName = (text: string): string | null =>
    bestOf(text, true, liveNames) ?? bestOf(text, false, liveNames) ?? (spare.length ? bestOf(text, true, spare) ?? bestOf(text, false, spare) : null);
  const bestOf = (text: string, skipUsed: boolean, pool: string[]): string | null => {
    let best: string | null = null;
    let bestScore = 0;
    for (const name of pool) {
      if (skipUsed && qty[name]) continue;
      const score = scoreCatalogMatch(text, name);
      // 같은 점수면 더 긴(구체적인) 이름 우선
      if (score > bestScore || (score > 0 && score === bestScore && best && name.length > best.length)) {
        bestScore = score;
        best = name;
      }
    }
    return best && bestScore >= 60 ? best : null;
  };

  for (const part of parts) {
    if (isRequestPart(part)) {
      extras.push(/^\s*메모\s*[:：]/.test(part) ? part.replace(/^\s*메모\s*[:：]\s*/, '') : part);
      continue;
    }
    const sp = splitItemQty(part);
    const whole = bestName(part) ?? exactLaterProduct(part, allNames, when);
    let name = whole;
    let n = 1;
    if (sp.qty > 1) {
      const stripped = bestName(sp.text) ?? exactLaterProduct(sp.text, allNames, when);
      const countsInWhole = whole ? Array.from(whole.matchAll(/(\d{1,3})\s*(?:개|ea|세트|셋트|set|pcs)/gi)).map((m) => Number(m[1])) : [];
      // 제품명 자체에 들어 있는 개수(예: '(풀셋 5개)')는 수량이 아님
      if (!sp.explicit && whole && countsInWhole.includes(sp.qty) && (!stripped || stripped === whole)) {
        name = whole;
      } else if (stripped) {
        name = stripped;
        n = sp.qty;
      }
    }
    if (name) {
      qty[name] = (qty[name] || 0) + n;
      continue;
    }
    extras.push(part);
  }

  return {
    // since 이후 제품이라도 이름이 똑같아서 잡힌 품목은 선택 목록에 포함 (카탈로그 순서 유지)
    selected: allNames.filter((n) => qty[n]),
    note: extras.join(' / '),
    qty,
  };
}

/** Join selected catalog items + optional note into items string. */
export function joinItems(selected: string[], note: string, qty?: Record<string, number>): string {
  const parts = selected
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => (qty && (qty[s] || 1) > 1 ? `${s} x${qty[s]}` : s));
  // 메모는 「메모:」 한 칸으로 묶어 저장 — 안의 '/'·','·줄바꿈 때문에 메모 글자(예: '휴대폰', '2개')가 품목·수량으로 잡히지 않게
  const n = note.trim();
  if (n) {
    const body = n.replace(/\s*\n+\s*/g, ' ／ ').replace(/\s*\/\s*/g, ' ／ ').replace(/,/g, '，');
    parts.push(/^\s*요청\s*[:：]/.test(body) ? body : `메모: ${body}`);
  }
  return parts.join(' / ');
}

