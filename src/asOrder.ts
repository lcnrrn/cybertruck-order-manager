import type { Order } from './types';
import { SHIPPING_NAME } from './production';

/**
 * AS(무상 재제작·재발송) 주문 — 완료된 원주문에서 따로 만든 새 주문 행.
 * R 열 JSON 에 ot:'as', pid:<원주문 id>, ar:<사유> 로 저장. 금액 0, 품목·택배 단가 모두 0.
 * 기존 0원 무료 증정(스타링크 거치대 등)과 섞이지 않게 금액이 아니라 ot 로만 판단함.
 */
export function isAsOrder(o: Pick<Order, 'orderType'> | null | undefined): boolean {
  return !!o && o.orderType === 'as';
}

/** 집계(주문 건수·판매량)에 넣는 주문인가 — AS 는 판매가 아니므로 뺌 */
export function countsAsSale(o: Pick<Order, 'orderType'>): boolean {
  return !isAsOrder(o);
}

/** 원주문 id → 그 원주문에서 나온 AS 주문 수 (환불·취소된 AS 제외) */
export function asCountByParent(orders: Order[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const o of orders) {
    if (!isAsOrder(o) || !o.parentId || o.status === '환불') continue;
    m.set(o.parentId, (m.get(o.parentId) || 0) + 1);
  }
  return m;
}

/**
 * 원주문 표시 번호: id 끝 6자리 대문자 (mxe8lysj-6zrcxr3 → ZRCXR3).
 * 조회 페이지의 주문번호(끝 4자리)와 달리, AS 메모에서 원주문을 알아보기 쉽게 6자리를 씀.
 */
export function orderNoOf(id: string): string {
  return (id || '').slice(-6).toUpperCase();
}

export interface AsDraftInput {
  /** 다시 만들거나 다시 보낼 품목 {제품명: 수량} */
  picks: Record<string, number>;
  /** 우체국 택배 줄 포함 (무상) */
  shipping: boolean;
  reason: string;
  priority: boolean;
}

/** 원주문의 요청/메모 줄 */
export function originalNoteOf(items: string): string {
  const parts = (items || '').split(/\s*\/\s*|\n+/).map((s) => s.trim()).filter(Boolean);
  const notes = parts.filter((p) => /^(요청|메모)\s*[:：]/.test(p)).map((p) => p.replace(/^(요청|메모)\s*[:：]\s*/, ''));
  return notes.join(' · ');
}

/** AS 주문 items 문자열: 품목 / 우체국 택배 / 메모: [AS 무상 …] */
export function buildAsItems(parent: Pick<Order, 'id' | 'items'>, input: AsDraftInput): string {
  const parts: string[] = [];
  for (const [name, qty] of Object.entries(input.picks)) {
    if (!(qty > 0) || name === SHIPPING_NAME) continue;
    parts.push(qty > 1 ? `${name} x${qty}` : name);
  }
  if (input.shipping) parts.push(SHIPPING_NAME);
  const orig = originalNoteOf(parent.items);
  const reason = input.reason.trim();
  let note = `[AS 무상 재제작 · 원주문 ${orderNoOf(parent.id)}]${reason ? ` ${reason}` : ''}`;
  if (orig) note += ` (원주문 메모: ${orig})`;
  parts.push(`메모: ${note.replace(/\s*\/\s*/g, ' ／ ').replace(/,/g, '，')}`);
  return parts.join(' / ');
}

/** 원주문 + 선택 → 새 AS 주문 값 (addOrder 에 넘김). 단가 0 고정, 금액 0 */
export function buildAsOrder(parent: Order, input: AsDraftInput): Omit<Order, 'id' | 'createdAt' | 'updatedAt'> {
  const items = buildAsItems(parent, input);
  const prices: Record<string, number> = {};
  for (const name of Object.keys(input.picks)) if (input.picks[name] > 0 && name !== SHIPPING_NAME) prices[name] = 0;
  if (input.shipping) prices[SHIPPING_NAME] = 0;
  const out: Omit<Order, 'id' | 'createdAt' | 'updatedAt'> = {
    name: parent.name,
    items,
    address: parent.address,
    phone: parent.phone,
    status: '대기',
    priority: input.priority,
    amount: 0,
    prices,
    orderType: 'as',
    parentId: parent.id,
  };
  if (parent.group) out.group = parent.group;
  if (input.reason.trim()) out.asReason = input.reason.trim();
  return out;
}
