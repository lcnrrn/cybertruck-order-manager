import type { Order } from './types';
import type { Product } from './products';
import { HANDLE_COVER_REAR, HANDLE_COVER_SET } from './products';
import { autoOrderAmount, isUnpaid, orderAmount, orderItemProgress, parseOrderProducts, unitPrice, SHIPPING_NAME } from './production';
import { isFullyShipped } from './shipments';
import { isAsOrder } from './asOrder';
import type { PayClass, SheetExtras } from './google/sheetExtras';

export type AttentionKind = 'compat' | 'qty' | 'ready' | 'unpaid' | 'pay' | 'note';

export interface AttentionItem {
  orderId: string;
  name: string;
  kind: AttentionKind;
  label: string;
  detail: string;
}

const NOTE_KEEP = /호환|수량|합배송|출고 대기|확인|잔존|입금/;

export function fallbackPayClass(order: Order, products: Product[]): PayClass | null {
  if (isAsOrder(order)) return '무상 AS';
  if (order.paid) return '결제완료';
  if (isUnpaid(order, products)) return '미입금';
  return null;
}

export function payClassOf(order: Order, products: Product[], extras?: SheetExtras | null): PayClass | null {
  const fromSheet = extras?.payById[order.id]?.payClass;
  if (fromSheet) return fromSheet;
  const fromOverview = extras?.overviewById[order.id]?.payClass;
  if (fromOverview === '결제완료' || fromOverview === '미입금' || fromOverview === '증정' || fromOverview === '무상 AS' || fromOverview === '베타테스트') {
    return fromOverview;
  }
  return fallbackPayClass(order, products);
}

export function isOpenOrder(order: Order): boolean {
  return order.status === '대기' || order.status === '제작중';
}

function oneEachAmount(order: Order, catalog: Product[]): number {
  const r = parseOrderProducts(order.items, catalog.map((c) => c.name), order.createdAt);
  let sum = 0;
  for (const p of r.products) {
    if (p.name === SHIPPING_NAME) continue;
    sum += unitPrice(order, p.name, catalog);
  }
  if (/택배/.test(order.items || '')) sum += unitPrice(order, SHIPPING_NAME, catalog);
  return sum;
}

export function quantityMismatch(order: Order, catalog: Product[]): string | null {
  const r = parseOrderProducts(order.items, catalog.map((c) => c.name), order.createdAt);
  const multi = r.products.filter((p) => p.qty > 1);
  if (!multi.length) return null;
  const stored = order.amount !== undefined ? order.amount : orderAmount(order, catalog);
  const qtyTotal = autoOrderAmount(order, catalog);
  const oneTotal = oneEachAmount(order, catalog);
  if (qtyTotal <= oneTotal) return null;
  if (stored === oneTotal || Math.abs(stored - oneTotal) < Math.abs(stored - qtyTotal)) {
    const names = multi.map((p) => `${p.name} ×${p.qty}`).join(', ');
    return `${names} · 저장 금액이 1개 단가와 같음`;
  }
  return null;
}

export function compatibilityNote(order: Order): string | null {
  const items = order.items || '';
  if (items.includes(HANDLE_COVER_REAR) || items.includes(HANDLE_COVER_SET) || /손잡이\s*커버/.test(items)) {
    return '손잡이커버(뒷자리) 호환 확인 필요(2026년 9월 이후 생산 차량 불가)';
  }
  return null;
}

export function readyToShip(order: Order, catalog: Product[]): boolean {
  if (!isOpenOrder(order)) return false;
  const prog = orderItemProgress(order, catalog.map((p) => p.name));
  return prog.length > 0 && prog.every((p) => p.done >= p.qty) && !isFullyShipped(order, prog);
}

function usefulOverviewNote(note: string): string | null {
  const t = note.trim();
  if (!t) return null;
  if (!NOTE_KEEP.test(t)) return null;
  return t;
}

export function buildAttention(orders: Order[], products: Product[], extras?: SheetExtras | null): AttentionItem[] {
  const out: AttentionItem[] = [];
  const seen = new Set<string>();
  const add = (item: AttentionItem) => {
    const key = `${item.orderId}:${item.kind}:${item.label}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  };

  for (const o of orders) {
    if (!isOpenOrder(o)) continue;
    const pay = payClassOf(o, products, extras);
    const complimentary = pay === '증정' || pay === '무상 AS' || pay === '베타테스트';
    if (pay === '미입금' || (!complimentary && isUnpaid(o, products))) {
      add({ orderId: o.id, name: o.name, kind: 'unpaid', label: '미입금', detail: `${o.name} · 입금 확인 필요` });
    }
    if (pay && ((pay === '결제완료' && !o.paid && orderAmount(o, products) > 0) || (pay === '미입금' && o.paid))) {
      add({ orderId: o.id, name: o.name, kind: 'pay', label: '결제 표시 확인', detail: `${o.name} · 시트 결제구분 ${pay}` });
    }
    const compat = compatibilityNote(o);
    if (compat) add({ orderId: o.id, name: o.name, kind: 'compat', label: '호환 확인', detail: `${o.name} · ${compat}` });
    const qty = quantityMismatch(o, products);
    if (qty) add({ orderId: o.id, name: o.name, kind: 'qty', label: '수량 확인', detail: `${o.name} · ${qty}` });
    if (readyToShip(o, products)) {
      add({ orderId: o.id, name: o.name, kind: 'ready', label: '출고 대기', detail: `${o.name} · 제작 완료, 출고 대기` });
    }
    const sheetNote = usefulOverviewNote(extras?.overviewById[o.id]?.note || '');
    if (sheetNote) {
      const already = out.filter((x) => x.orderId === o.id).map((x) => x.kind);
      const extraCheck = /합배송|입금자명|잔존/.test(sheetNote);
      const covered = !extraCheck && (
        (already.includes('compat') && /호환/.test(sheetNote)) ||
        (already.includes('qty') && /수량/.test(sheetNote)) ||
        (already.includes('ready') && /출고 대기/.test(sheetNote))
      );
      if (!covered) add({ orderId: o.id, name: o.name, kind: 'note', label: /합배송/.test(sheetNote) ? '합배송 확인' : '확인 필요', detail: `${o.name} · ${sheetNote}` });
    }
  }
  return out;
}

export function payClassLabel(pay: PayClass | null): string {
  return pay || '';
}
