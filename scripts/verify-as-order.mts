// AS 무상 재제작·재발송 검증. 실행: npx tsx scripts/verify-as-order.mts
import assert from 'node:assert/strict';
class Mem { m = new Map<string, string>(); getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; } setItem(k: string, v: string) { this.m.set(k, String(v)); } removeItem(k: string) { this.m.delete(k); } clear() { this.m.clear(); } key(i: number) { return [...this.m.keys()][i] ?? null; } get length() { return this.m.size; } }
const g = globalThis as unknown as Record<string, unknown>;
g.localStorage = new Mem();
g.window = { dispatchEvent() { return true; }, addEventListener() {}, removeEventListener() {}, localStorage: g.localStorage };

const { orderToRow, rowToOrder, parseOrdersValues } = await import('../src/google/sheets.ts');
const { normalizeOrder } = await import('../src/storage.ts');
const { planSync } = await import('../src/google/syncCore.ts');
const { asCountByParent, buildAsItems, buildAsOrder, isAsOrder, orderNoOf } = await import('../src/asOrder.ts');
const { isServiceShipping, reconcileSvcFee, wantsSvcFee } = await import('../src/serviceShip.ts');
const { normalizeExpenses, expenseLines } = await import('../src/expenses.ts');
const { monthlyProfit, orderProfit, productMargins } = await import('../src/profit.ts');
const { groupCustomers } = await import('../src/components/Customers.tsx');
const { buildShippingSmsBody, buildReceiptSmsBody } = await import('../src/sms.ts');
const { orderAmount, snapshotPrices } = await import('../src/production.ts');
type Order = import('../src/types.ts').Order;

let n = 0;
const ok = (c: unknown, msg: string) => { assert.ok(c, msg); n++; };

const products = [
  { name: 'DC콤보+J1772+아울렛', price: 30000, grams: 271.32 },
  { name: '후면 카메라 밴틸', price: 10000, grams: 20 },
  { name: '태블릿 마그네틱 거치대', price: 18000, grams: 50 },
  { name: '안전벨트 클립 (뒷자석 3개)', price: 7000, grams: 10 },
  { name: '스타링크 거치대', price: 15000, grams: 30 },
  { name: '우체국 택배', price: 4500 },
] as unknown as import('../src/products.ts').Product[];

const parent: Order = {
  id: 'mxe8lysj-6zrcxr3', name: '김헌곤', group: 'TKC',
  items: '태블릿 마그네틱 거치대 / DC콤보+J1772+아울렛 / 안전벨트 클립 (뒷자석 3개) / 후면 카메라 밴틸 / 우체국 택배 / 요청: 닉네임 메리킹 · 레드로 해주세요',
  address: '서울 동작구 보라매로5가길 24 보라매나산스위트 902호', phone: '01093179647', status: '완료', priority: false,
  createdAt: 1796706415000, updatedAt: 1796706415000, paid: true,
  prices: { '태블릿 마그네틱 거치대': 18000, 'DC콤보+J1772+아울렛': 30000, '안전벨트 클립 (뒷자석 3개)': 7000, '후면 카메라 밴틸': 18000, '우체국 택배': 4500 },
};

// 1) AS 주문 생성
const draft = buildAsOrder(parent, { picks: { 'DC콤보+J1772+아울렛': 1, '후면 카메라 밴틸': 1 }, shipping: true, reason: '표면 불량 재제작', priority: true });
const as: Order = { ...draft, id: 'as-test-0001', createdAt: parent.createdAt + 1000, updatedAt: parent.createdAt + 1000 };
ok(isAsOrder(as) && as.parentId === parent.id && as.asReason === '표면 불량 재제작', 'AS 표시');
ok(as.amount === 0 && as.status === '대기' && as.priority === true, '금액 0 · 대기 · 우선');
ok(as.name === '김헌곤' && as.address === parent.address && as.phone === parent.phone && as.group === 'TKC', '원주문 정보 복사');
ok(Object.values(as.prices!).every((v) => v === 0) && as.prices!['우체국 택배'] === 0 && as.prices!['DC콤보+J1772+아울렛'] === 0, '단가 0 고정');
ok(orderAmount(as, products) === 0, '주문 금액 0');
ok(snapshotPrices(as, products) === null, '단가 스냅샷이 0을 덮어쓰지 않음');
ok(as.items === 'DC콤보+J1772+아울렛 / 후면 카메라 밴틸 / 우체국 택배 / 메모: [AS 무상 재제작 · 원주문 ZRCXR3] 표면 불량 재제작 (원주문 메모: 닉네임 메리킹 · 레드로 해주세요)', 'items: ' + as.items);
ok(orderNoOf(parent.id) === 'ZRCXR3', '원주문 표시 번호 6자리');
{
  const { parseOrderProducts } = await import('../src/production.ts');
  const pp = parseOrderProducts(as.items, products.map((p) => p.name), as.createdAt).products.map((p) => `${p.name}:${p.qty}`);
  ok(JSON.stringify(pp) === JSON.stringify(['DC콤보+J1772+아울렛:1', '후면 카메라 밴틸:1']), 'AS 품목 파싱 ' + pp.join(','));
}
ok(!isAsOrder(parent), '원주문은 AS 아님');

// 2) 시트 왕복 (R 열 ot/pid/ar)
const row = orderToRow(as);
const rj = JSON.parse(row[17]);
ok(rj.ot === 'as' && rj.pid === parent.id && rj.ar === '표면 불량 재제작' && rj.x.a === 0 && row[11] === '0', 'R JSON ot/pid/ar, L=0');
const back = rowToOrder(row)!;
ok(back.orderType === 'as' && back.parentId === parent.id && back.asReason === '표면 불량 재제작' && back.amount === 0, '시트에서 다시 읽기');
const prow = orderToRow(parent);
ok(!('ot' in JSON.parse(prow[17])) && rowToOrder(prow)!.orderType === undefined, '일반 주문에는 ot 없음');
ok(parseOrdersValues([prow, row]).filter(isAsOrder).length === 1, '목록 파싱');
// 로컬 저장소 정규화
const norm = normalizeOrder(JSON.parse(JSON.stringify(as)))!;
ok(norm.orderType === 'as' && norm.parentId === parent.id && norm.asReason === '표면 불량 재제작', 'localStorage 정규화 유지');
ok(normalizeOrder({ ...parent, parentId: 'x' })!.parentId === undefined, 'AS 아니면 pid 무시');

// 3) 시트 행이 밀려(_partial) 세부값을 못 읽을 때 이 기기 AS 표시 유지
{
  const partialRemote: Order = { id: as.id, name: as.name, items: as.items, address: as.address, phone: as.phone, status: as.status, priority: as.priority, createdAt: as.createdAt, updatedAt: as.updatedAt, _partial: true };
  const { merged } = planSync([as], [partialRemote], { [as.id]: 'other' }, {});
  const m = merged.find((o) => o.id === as.id)!;
  ok(m.orderType === 'as' && m.parentId === parent.id, 'partial 복원');
}

// 4) 택배비 지출: AS 는 「AS 택배비 이름」, 환불하면 롤백, 되돌리면 다시
const FEE = 4500;
const empty = normalizeExpenses(null);
ok(isServiceShipping(as) && wantsSvcFee(as), 'AS 택배비 대상');
const on = reconcileSvcFee(null, as, empty, FEE, 100)!;
const live = expenseLines(on, null);
ok(live.length === 1 && live[0].amount === 4500 && on.items[0].note === 'AS 택배비 김헌곤', 'AS 택배비 note: ' + on.items[0]?.note);
const refunded: Order = { ...as, status: '환불' };
ok(!wantsSvcFee(refunded), '환불이면 대상 아님');
const rolled = reconcileSvcFee(as, refunded, on, FEE, 200)!;
ok(expenseLines(rolled, null).length === 0, '환불 → 지출 롤백');
ok(expenseLines(reconcileSvcFee(refunded, null, on, FEE, 200)!, null).length === 0, '삭제 → 지출 롤백');
const restored = reconcileSvcFee(refunded, as, rolled, FEE, 300)!;
ok(expenseLines(restored, null).length === 1 && restored.items.length === 1, '환불 취소 → 다시 잡힘');
// 일반 서비스 택배 note 는 그대로
const svc: Order = { ...parent, id: 'svc1', status: '제작중', prices: { ...parent.prices, '우체국 택배': 0 } };
ok(reconcileSvcFee({ ...svc, prices: parent.prices }, svc, empty, FEE, 100)!.items[0].note === '우체국 서비스 택배비 김헌곤', '일반 서비스 note 유지');
// 택배 없이 만든 AS 는 택배비 지출 없음
const noShip = { ...as, items: as.items.replace(' / 우체국 택배', ''), prices: { 'DC콤보+J1772+아울렛': 0 } };
ok(!isServiceShipping(noShip), '택배 줄 없으면 택배비 없음');

// 5) 순이익: 월별 합계는 원가를 빼고 건수만 제외, 제품별 마진은 AS 제외
{
  const now = new Date(parent.createdAt + 5000);
  const m0 = monthlyProfit([parent], products, 4.5, 4000, 6, now).find((m) => m.count > 0)!;
  const m1 = monthlyProfit([parent, as], products, 4.5, 4000, 6, now).find((m) => m.key === m0.key)!;
  const ap = orderProfit(as, products, 4.5, 4000);
  ok(m1.count === m0.count, '월별 주문 수에서 AS 제외');
  ok(ap.material > 0 && ap.ship === 4000 && ap.revenue === 0, 'AS 원가 계산됨');
  ok(Math.abs(m1.net - (m0.net - ap.material - ap.ship)) < 1e-6, '월별 순이익에서 AS 원가 차감');
  const pm0 = productMargins([parent], products, 4.5);
  const pm1 = productMargins([parent, as], products, 4.5);
  ok(JSON.stringify(pm0) === JSON.stringify(pm1), '제품별 마진에서 AS 제외');
}

// 6) 고객: 매출·구매 횟수 제외, asCount
{
  const free: Order = { ...parent, id: 'free1', name: '원준연', phone: '01011112222', items: '스타링크 거치대 / 우체국 택배', prices: { '스타링크 거치대': 0, '우체국 택배': 4500 } };
  const cs = groupCustomers([parent, as, free], products);
  const k = cs.find((c) => c.name === '김헌곤')!;
  ok(k.orders.length === 1 && k.asCount === 1 && k.total === orderAmount(parent, products), '고객 매출·횟수 AS 제외, AS 1건');
  const f = cs.find((c) => c.name === '원준연')!;
  ok(f.asCount === 0 && f.orders.length === 1, '0원 무료 증정은 AS 아님');
  ok(asCountByParent([parent, as]).get(parent.id) === 1 && asCountByParent([parent, refunded]).size === 0, '원주문 AS 건수 배지');
}

// 7) 문자: AS 발송 안내는 AS 문구, 일반은 그대로
{
  const body = buildShippingSmsBody('6897143768679', 'epost', as);
  ok(body.startsWith('[AS 무상 재발송]'), 'AS 발송 문구');
  ok(!buildShippingSmsBody('6897143768679', 'epost', parent).includes('AS 무상'), '일반 발송 문구 그대로');
  ok(typeof buildReceiptSmsBody(parent, '1원') === 'string', '접수 문자');
}

// 8) 요청 문구가 스펙 초안과 같은 형식
ok(buildAsItems(parent, { picks: { 'DC콤보+J1772+아울렛': 1 }, shipping: false, reason: '', priority: true }).includes('[AS 무상 재제작 · 원주문 ZRCXR3]'), '사유 없어도 표시');

console.log(`verify-as-order OK (${n} checks)`);
