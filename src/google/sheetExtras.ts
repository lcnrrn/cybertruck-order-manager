import { batchRead, getSheetTabs } from './sheets';

/** 읽기 전용 보조 탭. Orders·설정 동기화와 분리해서, 없거나 깨져도 기존 동작을 유지한다. */
export const PAY_CLASS_SHEET = '결제구분';
export const OVERVIEW_SHEET = '주문 한눈에';

export const PAY_CLASSES = ['결제완료', '미입금', '증정', '무상 AS', '베타테스트'] as const;
export type PayClass = (typeof PAY_CLASSES)[number];

export interface PayClassRow {
  id: string;
  payClass: PayClass;
  note?: string;
}

export interface OverviewRow {
  id: string;
  name: string;
  status: string;
  payClass?: string;
  note: string;
}

export interface SheetExtras {
  payById: Record<string, PayClassRow>;
  overviewById: Record<string, OverviewRow>;
  loadedAt: number;
  payOk: boolean;
  overviewOk: boolean;
}

export const SHEET_EXTRAS_EVENT = 'cybertruck-sheet-extras';
const LS_EXTRAS = 'cybertruck-sheet-extras-v1';
const ORDER_ID_RE = /^[a-z0-9]+-[a-z0-9]+$/i;

export function emptySheetExtras(): SheetExtras {
  return { payById: {}, overviewById: {}, loadedAt: 0, payOk: false, overviewOk: false };
}

export function isPayClass(v: string): v is PayClass {
  return (PAY_CLASSES as readonly string[]).includes(v);
}

function cell(row: string[] | undefined, i: number): string {
  return String(row?.[i] ?? '').trim();
}

function findHeaderRow(values: string[][], pred: (row: string[]) => boolean): number {
  for (let i = 0; i < Math.min(values.length, 12); i++) {
    if (pred(values[i] || [])) return i;
  }
  return -1;
}

function colIndex(header: string[], names: string[]): number {
  const normalized = header.map((h) => h.replace(/\s+/g, ''));
  for (const name of names) {
    const i = normalized.findIndex((h) => h.includes(name.replace(/\s+/g, '')));
    if (i >= 0) return i;
  }
  return -1;
}

function looksLikeOrderId(v: string): boolean {
  return ORDER_ID_RE.test(v);
}

/** 결제구분 탭: 주문id(B열) → 결제구분. 머리글이 달라도 id·구분 열을 찾는다. */
export function parsePayClassValues(values: string[][]): Record<string, PayClassRow> {
  const out: Record<string, PayClassRow> = {};
  if (!values.length) return out;
  const headerAt = findHeaderRow(values, (row) => row.some((c) => /주문\s*id/i.test(c)) && row.some((c) => /결제구분/.test(c)));
  const header = headerAt >= 0 ? values[headerAt] : [];
  const idCol = headerAt >= 0 ? Math.max(0, colIndex(header, ['주문id', '주문 id', 'id'])) : 1;
  const classCol = headerAt >= 0 ? Math.max(0, colIndex(header, ['결제구분'])) : 10;
  const noteCol = headerAt >= 0 ? colIndex(header, ['근거', '메모']) : 11;
  const start = headerAt >= 0 ? headerAt + 1 : 0;
  for (const row of values.slice(start)) {
    const id = cell(row, idCol);
    const raw = cell(row, classCol);
    if (!looksLikeOrderId(id) || !isPayClass(raw)) continue;
    const note = noteCol >= 0 ? cell(row, noteCol) : '';
    out[id] = note ? { id, payClass: raw, note } : { id, payClass: raw };
  }
  return out;
}

/** 주문 한눈에 탭: 확인 필요 메모 + 숨은 주문id. 보기 전용 수식 탭. */
export function parseOverviewValues(values: string[][]): Record<string, OverviewRow> {
  const out: Record<string, OverviewRow> = {};
  if (!values.length) return out;
  const headerAt = findHeaderRow(values, (row) => row.some((c) => /고객명/.test(c)) && row.some((c) => /확인/.test(c)));
  const header = headerAt >= 0 ? values[headerAt] : values[0] || [];
  const nameCol = Math.max(0, colIndex(header, ['고객명']));
  const statusCol = colIndex(header, ['진행상태', '상태']);
  const classCol = colIndex(header, ['결제구분']);
  const noteCol = Math.max(0, colIndex(header, ['확인 필요 메모', '확인필요메모', '메모']));
  const start = headerAt >= 0 ? headerAt + 1 : 1;
  for (const row of values.slice(start)) {
    const id = (row || []).map((c) => String(c ?? '').trim()).find(looksLikeOrderId);
    if (!id) continue;
    const note = cell(row, noteCol);
    const name = cell(row, nameCol);
    const status = statusCol >= 0 ? cell(row, statusCol) : '';
    const payClass = classCol >= 0 ? cell(row, classCol) : '';
    out[id] = { id, name, status, note, ...(payClass ? { payClass } : {}) };
  }
  return out;
}

export function loadSheetExtras(): SheetExtras {
  try {
    const raw = localStorage.getItem(LS_EXTRAS);
    if (!raw) return emptySheetExtras();
    const j = JSON.parse(raw) as Partial<SheetExtras>;
    return {
      payById: j.payById && typeof j.payById === 'object' ? j.payById : {},
      overviewById: j.overviewById && typeof j.overviewById === 'object' ? j.overviewById : {},
      loadedAt: typeof j.loadedAt === 'number' ? j.loadedAt : 0,
      payOk: Boolean(j.payOk),
      overviewOk: Boolean(j.overviewOk),
    };
  } catch {
    return emptySheetExtras();
  }
}

function saveSheetExtras(next: SheetExtras): void {
  try {
    localStorage.setItem(LS_EXTRAS, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new CustomEvent(SHEET_EXTRAS_EVENT));
  } catch {
    /* ignore */
  }
}

function quoteTab(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

/**
 * 결제구분·주문 한눈에만 읽는다. 탭이 없거나 읽기에 실패하면 이전 캐시(없으면 빈 값)를 유지하고
 * 주문 동기화는 건드리지 않는다. 이 함수는 시트에 쓰지 않는다.
 */
export async function refreshSheetExtras(accessToken: string): Promise<SheetExtras> {
  const prev = loadSheetExtras();
  try {
    const tabs = await getSheetTabs(accessToken);
    const want: { key: 'pay' | 'overview'; range: string }[] = [];
    if (tabs.has(PAY_CLASS_SHEET)) want.push({ key: 'pay', range: `${quoteTab(PAY_CLASS_SHEET)}!A:L` });
    if (tabs.has(OVERVIEW_SHEET)) want.push({ key: 'overview', range: `${quoteTab(OVERVIEW_SHEET)}!A:Z` });
    if (!want.length) {
      const empty = { ...emptySheetExtras(), loadedAt: Date.now() };
      saveSheetExtras(empty);
      return empty;
    }
    const chunks = await batchRead(
      accessToken,
      want.map((w) => w.range),
    );
    const next: SheetExtras = {
      payById: prev.payById,
      overviewById: prev.overviewById,
      loadedAt: Date.now(),
      payOk: false,
      overviewOk: false,
    };
    want.forEach((w, i) => {
      const values = chunks[i] || [];
      if (w.key === 'pay') {
        next.payById = parsePayClassValues(values);
        next.payOk = true;
      } else {
        next.overviewById = parseOverviewValues(values);
        next.overviewOk = true;
      }
    });
    if (!want.some((w) => w.key === 'pay')) {
      next.payById = {};
      next.payOk = false;
    }
    if (!want.some((w) => w.key === 'overview')) {
      next.overviewById = {};
      next.overviewOk = false;
    }
    saveSheetExtras(next);
    return next;
  } catch {
    return prev;
  }
}
