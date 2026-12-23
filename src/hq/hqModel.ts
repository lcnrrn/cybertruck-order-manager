import type { Order } from '../types';
import type { Product } from '../products';
import { toYmd } from '../dates';
import { formatWon, isUnpaid, orderAmount, orderItemProgress, parseOrderProducts } from '../production';
import { isFullyDelivered, isFullyShipped } from '../shipments';
import { isAsOrder } from '../asOrder';
import { buildAttention, payClassOf, readyToShip, type AttentionItem } from '../attention';
import type { SheetExtras } from '../google/sheetExtras';

export type HqRoomId = 'hub' | 'prod' | 'logi' | 'fin' | 'design' | 'mkt';

export interface HqOrderView {
  id: string;
  date: string;
  name: string;
  items: string;
  qty: string;
  amount: string;
  pay: string;
  status: Order['status'];
  ship: string;
  delivered: string;
  memo: string;
  ready: boolean;
}

export interface HqAlert {
  orderId: string;
  name: string;
  kind: string;
  short: string;
  memo: string;
  room: 'prod' | 'logi';
}

export interface HqStats {
  total: number;
  making: number;
  waiting: number;
  done: number;
  refund: number;
  paid: number;
  gift: number;
  as: number;
  beta: number;
  unpaid: number;
  post: number;
}

export interface HqMatProgress {
  name: string;
  done: number;
  total: number;
}

export interface HqModel {
  orders: HqOrderView[];
  stats: HqStats;
  makingList: HqOrderView[];
  waitingList: HqOrderView[];
  doneRecent: HqOrderView[];
  monthCount: Record<string, number>;
  topProducts: [string, number][];
  alerts: HqAlert[];
  matProgress: HqMatProgress | null;
  sourceLabel: string;
  sourceDetail: string;
  live: boolean;
}

function shipLabel(order: Order): string {
  if (order.shipments?.some((s) => s.postStatus !== 'cancelled' && s.carrier === 'kyungdong')) return '경동화물';
  if (order.shipments?.some((s) => s.postStatus !== 'cancelled') || order.trackingNumber || /택배/.test(order.items || '')) {
    return '우체국 택배';
  }
  return '출고 전';
}

function deliveredLabel(order: Order, products: Product[]): string {
  const names = products.map((p) => p.name);
  const prog = orderItemProgress(order, names);
  if (isFullyDelivered(order, prog)) return '배달 완료';
  if (isFullyShipped(order, prog) || order.status === '완료') return '발송';
  return '출고 전';
}

function progressMemo(order: Order, products: Product[]): string {
  const names = products.map((p) => p.name);
  const prog = orderItemProgress(order, names);
  if (!prog.length) return '';
  const done = prog.filter((p) => p.done >= p.qty).map((p) => p.label);
  const left = prog.filter((p) => p.done < p.qty).map((p) => p.label);
  const bits: string[] = [];
  if (done.length) bits.push(`제작 완료: ${done.join(', ')}`);
  if (left.length && done.length) bits.push(`남음: ${left.join(', ')}`);
  return bits.join(' · ');
}

function orderMemo(order: Order, products: Product[], extras: SheetExtras | null | undefined, attention: AttentionItem[]): string {
  const parts: string[] = [];
  const sheetNote = extras?.overviewById[order.id]?.note?.trim();
  if (sheetNote) parts.push(sheetNote);
  const prog = progressMemo(order, products);
  if (prog) parts.push(prog);
  for (const a of attention.filter((x) => x.orderId === order.id)) {
    if (!parts.some((p) => p.includes(a.label) || p.includes(a.detail))) parts.push(a.detail.replace(`${order.name} · `, ''));
  }
  if (readyToShip(order, products) && !parts.some((p) => /출고 대기/.test(p))) parts.push('제작 완료, 출고 대기');
  return parts.join(' · ');
}

function toView(order: Order, products: Product[], extras: SheetExtras | null | undefined, attention: AttentionItem[]): HqOrderView {
  const parsed = parseOrderProducts(order.items, products.map((p) => p.name), order.createdAt);
  const qty = parsed.products.reduce((n, p) => n + p.qty, 0);
  const pay = payClassOf(order, products, extras) || (isAsOrder(order) ? '무상 AS' : order.paid ? '결제완료' : isUnpaid(order, products) ? '미입금' : '');
  return {
    id: order.id,
    date: toYmd(order.createdAt),
    name: order.name,
    items: order.items,
    qty: String(qty || 1),
    amount: formatWon(orderAmount(order, products)),
    pay,
    status: order.status,
    ship: shipLabel(order),
    delivered: deliveredLabel(order, products),
    memo: orderMemo(order, products, extras, attention),
    ready: readyToShip(order, products),
  };
}

function matProgressOf(orders: Order[], products: Product[]): HqMatProgress | null {
  const names = products.map((p) => p.name);
  const matName = names.find((n) => n === '트럭 MAT' || /MAT|매트/i.test(n));
  if (!matName) return null;
  let done = 0;
  let total = 0;
  let who = '';
  for (const o of orders) {
    if (o.status === '환불') continue;
    const parsed = parseOrderProducts(o.items, names, o.createdAt);
    const hit = parsed.products.find((p) => p.name === matName);
    if (!hit) continue;
    const prog = orderItemProgress(o, names).find((p) => p.key === matName);
    const d = prog?.done || 0;
    if (o.status === '대기' || o.status === '제작중') {
      done += d;
      total += hit.qty;
      if (!who) who = o.name;
    } else if (o.status === '완료') {
      done += hit.qty;
      total += hit.qty;
    }
  }
  if (!total) return null;
  return { name: who || matName, done, total };
}

export function buildHqModel(
  orders: Order[],
  products: Product[],
  extras: SheetExtras | null | undefined,
  opts: { lastSyncAt?: number; connected?: boolean },
): HqModel {
  const attention = buildAttention(orders, products, extras);
  const views = orders.map((o) => toView(o, products, extras, attention));
  const makingList = views.filter((o) => o.status === '제작중');
  const waitingList = views.filter((o) => o.status === '대기');
  const doneRecent = views.filter((o) => o.status === '완료').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const monthCount: Record<string, number> = {};
  const prodCount: Record<string, number> = {};
  for (const o of views) {
    const m = o.date.slice(0, 7);
    monthCount[m] = (monthCount[m] || 0) + 1;
  }
  for (const o of orders) {
    const parsed = parseOrderProducts(o.items, products.map((p) => p.name), o.createdAt);
    for (const p of parsed.products) prodCount[p.name] = (prodCount[p.name] || 0) + p.qty;
  }
  const topProducts = Object.entries(prodCount).sort((a, b) => b[1] - a[1]).slice(0, 5) as [string, number][];
  const stats: HqStats = {
    total: views.length,
    making: makingList.length,
    waiting: waitingList.length,
    done: views.filter((o) => o.status === '완료').length,
    refund: views.filter((o) => o.status === '환불').length,
    paid: views.filter((o) => o.pay === '결제완료').length,
    gift: views.filter((o) => o.pay === '증정').length,
    as: views.filter((o) => o.pay === '무상 AS').length,
    beta: views.filter((o) => o.pay === '베타테스트').length,
    unpaid: views.filter((o) => o.pay === '미입금').length,
    post: views.filter((o) => o.ship === '우체국 택배').length,
  };
  const alerts: HqAlert[] = attention.map((a) => ({
    orderId: a.orderId,
    name: a.name,
    kind: a.label,
    short: a.detail.replace(`${a.name} · `, ''),
    memo: a.detail,
    room: a.kind === 'ready' ? 'logi' : 'prod',
  }));
  const live = Boolean(opts.connected || (opts.lastSyncAt && opts.lastSyncAt > 0) || extras?.payOk || extras?.overviewOk);
  const synced = opts.lastSyncAt
    ? new Date(opts.lastSyncAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    : '';
  return {
    orders: views,
    stats,
    makingList,
    waitingList,
    doneRecent,
    monthCount,
    topProducts,
    alerts,
    matProgress: matProgressOf(orders, products),
    sourceLabel: live ? '실제 주문관리 데이터' : '이 기기 주문 목록',
    sourceDetail: synced ? `시트 동기화 ${synced}` : extras?.overviewOk || extras?.payOk ? '결제구분·주문 한눈에 읽음' : '시트 동기화 전 · 이 기기 목록',
    live,
  };
}

export function emptyHqModel(): HqModel {
  return buildHqModel([], [], null, {});
}
