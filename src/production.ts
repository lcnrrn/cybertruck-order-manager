import { markSettingChanged as _markProd } from './settingsMeta';
import type { Order } from './types';
import { exactLaterProduct, nameAvailableAt, scoreCatalogMatch, stripItemPrices, type Product, type ProductPart } from './products';

export const SHIPPING_NAME = '우체국 택배';

export interface ProductionRow {
  name: string;
  total: number;
  waiting: number;
  making: number;
}

export interface ProductionSummary {
  rows: ProductionRow[];
  others: { text: string; qty: number; orderName: string }[];
  total: number;
  orderCount: number;
}

const QTY_RE = /\s*(?:[xX×]\s*(\d{1,3})|(\d{1,3})\s*(?:개|ea|EA|세트|셋트|set|SET|pcs))\s*$/;
const QTY_PREFIX_RE = /^\s*(\d{1,3})\s*(?:개|ea|세트)\s+/;

export function splitQty(part: string): { text: string; qty: number; explicit?: boolean } {
  let text = stripItemPrices(part).trim();
  let qty = 1;
  let explicit = false;
  const m = text.match(QTY_RE);
  if (m && m.index !== undefined && m.index > 0) {
    qty = Number(m[1] || m[2]) || 1;
    explicit = Boolean(m[1]); // 'x3'/'×3' 은 항상 수량 (제품명 속 숫자와 무관)
    text = text.slice(0, m.index).trim();
  } else {
    const p = text.match(QTY_PREFIX_RE);
    if (p) {
      qty = Number(p[1]) || 1;
      text = text.slice(p[0].length).trim();
    }
  }
  return { text, qty: Math.max(1, qty), explicit };
}

/** 이 이상은 오인식(전화번호·치수 등)으로 보고 1개로 처리 */
export const MAX_QTY = 50;

function countsInName(name: string): number[] {
  return Array.from(name.matchAll(/(\d{1,3})\s*(?:개|ea|세트|셋트|set|pcs)/gi)).map((m) => Number(m[1]));
}

function charOverlap(a: string, b: string): number {
  const set = new Set(b.replace(/\s+/g, ''));
  let n = 0;
  for (const ch of a.replace(/\s+/g, '')) if (set.has(ch)) n += 1;
  return n;
}

export function matchProduct(text: string, names: string[]): string | null {
  return matchProductRaw(text, names);
}

function matchProductRaw(text: string, names: string[]): string | null {
  let best: string | null = null;
  let bestScore = 0;
  for (const n of names) {
    const s = scoreCatalogMatch(text, n);
    if (s > bestScore || (s > 0 && s === bestScore && best && charOverlap(text, n) > charOverlap(text, best))) {
      bestScore = s;
      best = n;
    }
  }
  return best && bestScore >= 60 ? best : null;
}

/** Parse order items into catalog products (with qty) + unmatched texts. */
/**
 * at = 주문 접수 시각(createdAt). 그 시각에 판매하던 제품으로만 매칭 —
 * 나중에 추가한 제품(since)은 옛 주문에 안 붙고, 판매 중지 제품(retiredAt)은 그 뒤 주문에서 빠짐(맞는 게 없을 때만 예비로 씀).
 */
export function parseOrderProducts(
  items: string,
  allNames: string[],
  at?: number,
): { products: { name: string; qty: number }[]; others: { text: string; qty: number }[] } {
  const live = allNames.filter((n) => nameAvailableAt(n, at));
  const backup = allNames.filter((n) => !live.includes(n) && nameAvailableAt(n, at, true));
  const matchProduct = (text: string, _n: string[]) => matchProductRaw(text, live) ?? (backup.length ? matchProductRaw(text, backup) : null);
  const names = live;
  const products: { name: string; qty: number }[] = [];
  const others: { text: string; qty: number }[] = [];
  const parts = stripItemPrices(items || '')
    .split(/\s*\/\s*|\s*,\s*|\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    if (/^\s*(요청|메모)\s*[:：]/.test(part)) continue;
    const sp = splitQty(part);
    let { text, qty } = sp;
    if (!text) continue;
    let name = matchProduct(text, names) ?? exactLaterProduct(text, allNames, at) ?? (qty > 1 ? exactLaterProduct(part, allNames, at) : null);
    // 제품명 자체에 들어 있는 개수(예: '안전벨트 클립 (풀셋 5개)', '(뒷자석 3개)')는 수량이 아님
    // 단, 'x3'처럼 명시적인 수량 표기는 이름 속 숫자와 같아도 수량으로 인정
    if (qty > 1 && !sp.explicit) {
      const whole = stripItemPrices(part).trim();
      const wholeName = matchProduct(whole, names);
      if (wholeName && (!name || wholeName === name) && countsInName(wholeName).includes(qty)) {
        name = wholeName;
        qty = 1;
        text = whole;
      }
    }
    if (name === SHIPPING_NAME) continue;
    if (name) {
      const ex = products.find((p) => p.name === name);
      if (ex) ex.qty += qty;
      else products.push({ name, qty });
    } else if (!/택배|배송/.test(text)) {
      others.push({ text, qty });
    }
  }
  return { products, others };
}

export function orderHasProduct(order: Order, product: string, catalog: Product[]): boolean {
  const names = catalog.map((c) => c.name);
  const r = parseOrderProducts(order.items, names, (order as { createdAt?: number }).createdAt);
  if (product === '기타') return r.others.length > 0;
  return r.products.some((p) => p.name === product);
}

/* ───────── 품목별 부분 제작 ───────── */

export interface OrderItemProgress {
  key: string;
  label: string;
  qty: number;
  done: number;
  matched: boolean;
}

export function otherKey(text: string): string {
  return `기타:${text}`;
}

/** 주문 1건 품목 목록 + 제작 완료 개수 */
export function orderItemProgress(order: Pick<Order, 'items' | 'doneMap'>, names: string[]): OrderItemProgress[] {
  const r = parseOrderProducts(order.items, names, (order as { createdAt?: number }).createdAt);
  const done = (k: string, q: number) => Math.max(0, Math.min(q, Math.floor(order.doneMap?.[k] || 0)));
  return [
    ...r.products.map((p) => ({ key: p.name, label: p.name, qty: p.qty, done: done(p.name, p.qty), matched: true })),
    // 카탈로그에 없는 조각은 「추가 메모」(빨간 글씨)로 보여지는 부분이라 제작 목록에서 제외
  ];
}

export function progressTotals(list: OrderItemProgress[]): { done: number; total: number } {
  return list.reduce((a, x) => ({ done: a.done + x.done, total: a.total + x.qty }), { done: 0, total: 0 });
}

/** 이 주문에서 그 제품이 아직 다 안 만들어졌는지 (구성품 세트는 구성품 하나라도 모자라면 true) */
export function productUnmade(order: Pick<Order, 'items' | 'doneMap'>, product: string, catalog: Product[]): boolean {
  const prod = catalog.find((c) => c.name === product);
  if (product === '기타' && !prod) return true;
  const r = parseOrderProducts(order.items, catalog.map((c) => c.name), (order as { createdAt?: number }).createdAt);
  for (const it of r.products) {
    if (it.name !== product) continue;
    if (prod && productComponents(prod).length) {
      if (orderPartProgress(order, prod, it.qty).some((x) => x.done < x.need)) return true;
    } else if (remainingQty(order, product, it.qty) > 0) return true;
  }
  return false;
}

/** 남은(아직 안 만든) 수량 */
export function remainingQty(order: Pick<Order, 'doneMap'>, key: string, qty: number): number {
  return Math.max(0, qty - Math.max(0, Math.floor(order.doneMap?.[key] || 0)));
}

/* ───────── 구성품(세트) 제작 진행 ─────────
 * R 열 d(doneMap) 에 새 키만 추가 — 옛 키 「제품명」(완성 세트 수)은 그대로 유지:
 *   「제품명::구성품」 = 이 주문에서 만든 구성품 개수 (세트 수량 × 1세트 개수까지)
 *   「제품명::%」     = 구성품 기준 진행률(g 가중, 1~99) — 조회 페이지가 Apps Script 수정 없이 읽음
 * 모든 구성품이 다 차야 「제품명」 완성 세트 수가 올라감.
 */
export const PART_SEP = '::';
export const PART_PCT = '%';
export function partKey(product: string, part: string): string {
  return `${product}${PART_SEP}${part}`;
}
export function pctKey(product: string): string {
  return `${product}${PART_SEP}${PART_PCT}`;
}

export function productComponents(p: Product | undefined): ProductPart[] {
  return (p?.parts || []).filter((x) => x && x.name && x.qty > 0);
}

export interface PartProgress {
  name: string;
  perSet: number;
  need: number;
  done: number;
  grams: number;
  minutes: number;
}

/** 주문 1건의 한 세트 제품 구성품 진행 (옛 완료 체크가 있으면 그만큼은 다 만든 걸로) */
export function orderPartProgress(order: Pick<Order, 'doneMap'>, prod: Product, qty: number): PartProgress[] {
  const setsDone = Math.max(0, Math.min(qty, Math.floor(order.doneMap?.[prod.name] || 0)));
  return productComponents(prod).map((pt) => {
    const need = pt.qty * qty;
    const raw = Math.max(0, Math.floor(order.doneMap?.[partKey(prod.name, pt.name)] || 0));
    return { name: pt.name, perSet: pt.qty, need, done: Math.min(need, Math.max(raw, setsDone * pt.qty)), grams: pt.grams, minutes: pt.minutes };
  });
}

function partsPct(prog: PartProgress[]): number {
  const w = (x: PartProgress) => (x.grams > 0 ? x.grams : 1);
  const tot = prog.reduce((s, x) => s + x.need * w(x), 0);
  const done = prog.reduce((s, x) => s + x.done * w(x), 0);
  return tot > 0 ? (done / tot) * 100 : 0;
}

/**
 * 구성품 개수 지정 → 새 doneMap. part=null 이면 세트 수(count)로 모든 구성품을 맞춤.
 * minSets: 이미 발송에 들어간 세트 수 (그 아래로는 못 내림)
 */
export function applyPartCount(
  doneMap: Record<string, number> | undefined,
  prod: Product,
  qty: number,
  part: string | null,
  count: number,
  minSets = 0,
): Record<string, number> {
  const next: Record<string, number> = { ...(doneMap || {}) };
  const prog = orderPartProgress({ doneMap }, prod, qty);
  if (!prog.length) {
    const c = Math.max(minSets, Math.min(qty, Math.max(0, Math.floor(count))));
    if (c > 0) next[prod.name] = c;
    else delete next[prod.name];
    return next;
  }
  delete next[prod.name];
  const now = prog.map((x) => {
    let d = x.done;
    if (part === null) d = Math.max(0, Math.min(qty, Math.floor(count))) * x.perSet;
    else if (x.name === part) d = Math.max(0, Math.min(x.need, Math.floor(count)));
    return { ...x, done: d };
  });
  let sets = Math.min(qty, ...now.map((x) => Math.floor(x.done / x.perSet)));
  if (sets < minSets) {
    sets = Math.min(qty, minSets);
    for (const x of now) x.done = Math.max(x.done, sets * x.perSet);
  }
  for (const x of now) {
    const k = partKey(prod.name, x.name);
    if (x.done > 0) next[k] = x.done;
    else delete next[k];
  }
  if (sets > 0) next[prod.name] = sets;
  const pct = Math.round(partsPct(now));
  const pk = pctKey(prod.name);
  if (sets < qty && pct > 0) next[pk] = Math.min(99, Math.max(1, pct));
  else delete next[pk];
  return next;
}

/** 남은 분량을 「세트 몇 개 분」으로 (구성품 g 또는 분 가중, 소수) — 구성품 없으면 남은 개수 */
export function remainingUnits(order: Pick<Order, 'doneMap'>, prod: Product | undefined, qty: number, by: 'grams' | 'minutes'): number {
  const base = remainingQty(order, prod?.name || '', qty);
  if (!prod || !productComponents(prod).length) return base;
  const prog = orderPartProgress(order, prod, qty);
  const w = (x: PartProgress) => (by === 'grams' ? x.grams : x.minutes);
  const perSet = prog.reduce((s, x) => s + x.perSet * w(x), 0);
  if (perSet <= 0) return base;
  return prog.reduce((s, x) => s + (x.need - x.done) * w(x), 0) / perSet;
}

export function buildProductionSummary(orders: Order[], catalog: Product[]): ProductionSummary {
  const names = catalog.map((c) => c.name);
  const map = new Map<string, ProductionRow>();
  const others: ProductionSummary['others'] = [];
  let orderCount = 0;
  for (const o of orders) {
    if (o.status !== '대기' && o.status !== '제작중') continue;
    const r = parseOrderProducts(o.items, names, o.createdAt);
    const prods = r.products.map((p) => ({ ...p, qty: remainingQty(o, p.name, p.qty) })).filter((p) => p.qty > 0);
    // 메모(카탈로그에 없는 조각)는 제작 수량에 넣지 않음
    const oth: { text: string; qty: number }[] = [];
    if (prods.length || oth.length) orderCount += 1;
    for (const p of prods) {
      const row = map.get(p.name) ?? { name: p.name, total: 0, waiting: 0, making: 0 };
      row.total += p.qty;
      if (o.status === '대기') row.waiting += p.qty;
      else row.making += p.qty;
      map.set(p.name, row);
    }
    for (const x of oth) others.push({ ...x, orderName: o.name });
  }
  const rows = names.filter((n) => map.has(n)).map((n) => map.get(n)!);
  const total = rows.reduce((s, r) => s + r.total, 0) + others.reduce((s, x) => s + x.qty, 0);
  return { rows, others, total, orderCount };
}

/** 제품 판매가 × 수량 자동 금액 */
/** 품목 단가: 주문에 직접 지정한 값(0=서비스) 우선, 없으면 제품 판매가 */
export function unitPrice(order: Pick<Order, 'prices'>, name: string, catalog: Product[]): number {
  const o = order.prices?.[name];
  if (typeof o === 'number' && o >= 0) return o;
  return catalog.find((c) => c.name === name)?.price || 0;
}

export function isServiceItem(order: Pick<Order, 'prices'>, name: string): boolean {
  return order.prices?.[name] === 0;
}

export function autoOrderAmount(order: Pick<Order, 'items' | 'prices'>, catalog: Product[]): number {
  const r = parseOrderProducts(order.items, catalog.map((c) => c.name), (order as { createdAt?: number }).createdAt);
  let sum = 0;
  for (const p of r.products) {
    if (p.name === SHIPPING_NAME) continue;
    sum += unitPrice(order, p.name, catalog) * p.qty;
  }
  const ship = catalog.find((c) => c.name === SHIPPING_NAME);
  if (ship && /택배/.test(order.items || '')) sum += unitPrice(order, SHIPPING_NAME, catalog);
  return sum;
}

/** 실제 금액: 직접 입력값 우선, 없으면 자동 계산 */
export function orderAmount(order: Order, catalog: Product[]): number {
  return order.amount !== undefined ? order.amount : autoOrderAmount(order, catalog);
}

export function isUnpaid(order: Order, catalog: Product[]): boolean {
  return !order.paid && order.status !== '환불' && orderAmount(order, catalog) > 0;
}

/** 주문 1건 필라멘트 소모량(g) */
export function orderGrams(order: Pick<Order, 'items' | 'doneMap' | 'filamentGrams'>, catalog: Product[], remainingOnly = false): number {
  const r = parseOrderProducts(order.items, catalog.map((c) => c.name), (order as { createdAt?: number }).createdAt);
  let sum = 0;
  for (const p of r.products) {
    const prod = catalog.find((c) => c.name === p.name);
    const qty = remainingOnly ? remainingUnits(order, prod, p.qty, 'grams') : p.qty;
    const parts: number[] = prod?.filaments?.length
      ? prod.filaments.map((f) => (Number.isFinite(f.grams) && f.grams > 0 ? f.grams : 0))
      : prod?.grams
        ? [prod.grams]
        : [];
    // 이 주문에서 직접 지정한 줄(총량) 반영
    const ov: Record<number, number> = {};
    for (const [k, v] of Object.entries(order.filamentGrams || {})) {
      const i = k.lastIndexOf('#');
      if (i > 0 && k.slice(0, i) === p.name && typeof v === 'number' && v >= 0) ov[Number(k.slice(i + 1))] = v;
    }
    const n = Math.max(parts.length, ...Object.keys(ov).map((x) => Number(x) + 1), 0);
    for (let idx = 0; idx < n; idx++) {
      const perUnit = idx in ov ? ov[idx] / Math.max(1, p.qty) : parts[idx] || 0;
      sum += perUnit * qty;
    }
  }
  return sum;
}

export function pendingGrams(orders: Order[], catalog: Product[]): number {
  return orders
    .filter((o) => o.status === '대기' || o.status === '제작중')
    .reduce((s, o) => s + orderGrams(o, catalog, true), 0);
}

export function formatWon(n: number): string {
  return `${Math.round(n).toLocaleString('ko-KR')}원`;
}

/* ───────── 제작 시간 ───────── */

export interface ProductionSettings {
  /** 프린터 대수 */
  printers: number;
  /** 하루 가동 시간(시간) */
  hoursPerDay: number;
}

const LS_PROD_SETTINGS = 'cybertruck-production-settings-v1';
export const DEFAULT_PRODUCTION_SETTINGS: ProductionSettings = { printers: 1, hoursPerDay: 12 };

export function loadProductionSettings(): ProductionSettings {
  try {
    const raw = localStorage.getItem(LS_PROD_SETTINGS);
    if (raw) {
      const p = JSON.parse(raw) as Partial<ProductionSettings>;
      return {
        printers: typeof p.printers === 'number' && p.printers > 0 ? p.printers : 1,
        hoursPerDay: typeof p.hoursPerDay === 'number' && p.hoursPerDay > 0 ? Math.min(24, p.hoursPerDay) : 12,
      };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_PRODUCTION_SETTINGS };
}

export function saveProductionSettings(s: ProductionSettings): void {
  try {
    localStorage.setItem(LS_PROD_SETTINGS, JSON.stringify(s));
    _markProd('production');
    window.dispatchEvent(new CustomEvent('cybertruck-production-settings'));
  } catch {
    /* ignore */
  }
}

/** 주문 1건 출력 시간(분) */
export function orderMinutes(order: Order, catalog: Product[], remainingOnly = false): number {
  const r = parseOrderProducts(order.items, catalog.map((c) => c.name), (order as { createdAt?: number }).createdAt);
  let sum = 0;
  for (const p of r.products) {
    const prod = catalog.find((c) => c.name === p.name);
    sum += (prod?.minutes || 0) * (remainingOnly ? remainingUnits(order, prod, p.qty, 'minutes') : p.qty);
  }
  return sum;
}

export function pendingMinutes(orders: Order[], catalog: Product[]): number {
  return orders
    .filter((o) => o.status === '대기' || o.status === '제작중')
    .reduce((s, o) => s + orderMinutes(o, catalog, true), 0);
}

export function formatDuration(min: number): string {
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}분`;
  return r ? `${h}시간 ${r}분` : `${h}시간`;
}

/** 예상 소요 일수 (프린터 대수 × 하루 가동 시간 기준) */
export function estimateDays(min: number, s: ProductionSettings): number {
  const perDay = Math.max(1, s.printers) * Math.max(0.5, s.hoursPerDay) * 60;
  return min > 0 ? Math.ceil((min / perDay) * 10) / 10 : 0;
}

/* ───────── 제품별 비중 · 이상값 점검 ───────── */

/** 1개당 이 값을 넘으면 제품 관리 입력 실수(세트 총량·kg 혼동 등) 가능성이 높음 */
export const SUSPICIOUS_GRAMS = 3000;
export const SUSPICIOUS_MINUTES = 3000;

export interface ProductLoad {
  name: string;
  qty: number;
  gramsPerUnit: number;
  minutesPerUnit: number;
  grams: number;
  minutes: number;
  suspicious: boolean;
  /** 세트 제품이면 남은 구성품별 개수·g·분 */
  parts?: PartLoad[];
}

export interface PartLoad {
  name: string;
  left: number;
  grams: number;
  minutes: number;
  /** 1개당 시간 미입력 */
  noTime: boolean;
}

function catalogGramsPerUnit(p: Product | undefined): number {
  if (!p) return 0;
  if (p.filaments?.length) return p.filaments.reduce((s, f) => s + (Number.isFinite(f.grams) && f.grams > 0 ? f.grams : 0), 0);
  return p.grams && p.grams > 0 ? p.grams : 0;
}

/** 남은 제작분 기준 제품별 필라멘트·출력 시간 (큰 순) — 합계가 왜 큰지 한눈에 */
export function pendingLoadByProduct(orders: Order[], catalog: Product[]): ProductLoad[] {
  const names = catalog.map((c) => c.name);
  const m = new Map<string, ProductLoad>();
  for (const o of orders) {
    if (o.status !== '대기' && o.status !== '제작중') continue;
    for (const p of parseOrderProducts(o.items, names, o.createdAt).products) {
      const q = remainingQty(o, p.name, p.qty);
      if (q <= 0) continue;
      const prod = catalog.find((c) => c.name === p.name);
      const g = catalogGramsPerUnit(prod);
      const mi = prod?.minutes || 0;
      const comps = productComponents(prod);
      const row = m.get(p.name) ?? {
        name: p.name, qty: 0, gramsPerUnit: g, minutesPerUnit: mi, grams: 0, minutes: 0,
        // 구성품으로 나눠 둔 세트 제품은 큰 값이 정상
        suspicious: !comps.length && (g > SUSPICIOUS_GRAMS || mi > SUSPICIOUS_MINUTES),
      };
      row.qty += q;
      row.minutes += mi * remainingUnits(o, prod, p.qty, 'minutes');
      if (comps.length && prod) {
        row.parts = row.parts || comps.map((c) => ({ name: c.name, left: 0, grams: 0, minutes: 0, noTime: !(c.minutes > 0) }));
        for (const x of orderPartProgress(o, prod, p.qty)) {
          const pl = row.parts.find((y) => y.name === x.name);
          if (!pl) continue;
          const left = x.need - x.done;
          pl.left += left;
          pl.grams += left * x.grams;
          pl.minutes += left * x.minutes;
        }
      }
      m.set(p.name, row);
    }
  }
  // 실제 g 은 주문별 직접 지정값까지 반영한 orderGrams 로 다시 계산
  for (const row of m.values()) {
    row.grams = orders
      .filter((o) => o.status === '대기' || o.status === '제작중')
      .reduce((s, o) => {
        const only = parseOrderProducts(o.items, names, o.createdAt).products.find((x) => x.name === row.name);
        if (!only) return s;
        return s + orderGrams({ ...o, items: `${row.name} x${only.qty}` }, catalog, true);
      }, 0);
  }
  return Array.from(m.values()).sort((a, b) => b.grams - a.grams || b.minutes - a.minutes);
}

/**
 * 가격 고정(스냅샷): 제품 관리에서 판매가를 바꿔도 이미 있는 주문 금액은 그대로 두기 위해
 * 주문의 각 품목 단가를 주문(prices)에 적어 둠. 이미 적힌 값(직접 지정·서비스 0)은 절대 안 건드림.
 * LEGACY_PRICES: 2026-11-04 17:52(KST) 가격 인상 전 단가 — 그 전에 들어온 주문은 옛 단가로 고정.
 */
export const LEGACY_PRICE_CUTOFF = 1793782338078;
export const LEGACY_PRICES: Record<string, number> = { '안전벨트 클립 (뒷자석 3개)': 5000 };

export function snapshotPrices(order: Pick<Order, 'items' | 'prices' | 'createdAt'>, catalog: Product[]): Record<string, number> | null {
  const r = parseOrderProducts(order.items, catalog.map((c) => c.name), (order as { createdAt?: number }).createdAt);
  const names = r.products.map((p) => p.name);
  if (/택배/.test(order.items || '') && catalog.some((c) => c.name === SHIPPING_NAME) && !names.includes(SHIPPING_NAME)) names.push(SHIPPING_NAME);
  const cur = order.prices || {};
  const add: Record<string, number> = {};
  for (const n of names) {
    if (typeof cur[n] === 'number' && cur[n] >= 0) continue;
    const legacy = (order.createdAt || 0) < LEGACY_PRICE_CUTOFF ? LEGACY_PRICES[n] : undefined;
    const price = legacy ?? catalog.find((c) => c.name === n)?.price;
    if (!(typeof price === 'number' && price > 0)) continue; // 판매가 모르면 건너뜀(0으로 굳히지 않음)
    add[n] = price;
  }
  return Object.keys(add).length ? { ...cur, ...add } : null;
}
