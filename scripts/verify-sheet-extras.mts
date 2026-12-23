// npx tsx scripts/verify-sheet-extras.mts — 결제구분·주문 한눈에 읽기 전용 파서와 확인 필요 항목
(globalThis as any).localStorage = { store: {} as Record<string, string>, getItem(k: string) { return this.store[k] ?? null; }, setItem(k: string, v: string) { this.store[k] = v; }, removeItem(k: string) { delete this.store[k]; } };

const extras = await import('../src/google/sheetExtras.ts');
const attention = await import('../src/attention.ts');
const { HANDLE_COVER_REAR } = await import('../src/products.ts');

const payRows = [
  ['결제구분 (주문별 기록용 별도 탭 · 초안)'],
  ['Orders 탭은 수정하지 않았습니다. 연결 기준은 주문id(B열)입니다.'],
  ['구분 요약: 결제완료 1건'],
  ['시트행', '주문id', '이름', '주문내용', '상태', '주문경로', '기록금액합계(가격기록 기준)', 'paid', 'paidAt', '주문일시', '결제구분(초안)', '근거/메모'],
  ['2', 'mvhxxagj-opi2jwc', '정재훈', 'TPU', '완료', 'TKC', '24500', 'true', '', '', '결제완료', '시트 결제 표시'],
  ['1394', 'mxyyjo1e-cfrzkiv', '김요한', '중앙 센터 모니터 거치대', '대기', '', '0', '', '', '', '베타테스트', '0원, 메모: 베타테스트'],
  ['1384', 'mxt0hy30-erhlm1b', '김헌곤', 'AS', '완료', '', '0', '', '', '', '무상 AS', 'AS 무상 재제작 기록'],
  ['10', 'mx5mdevi-i0akh6s', '오종진', '스타링크', '완료', '', '0', '', '', '', '증정', '스타링크 0원'],
  ['11', 'not-an-id', '무시', '', '', '', '', '', '', '', '결제완료', ''],
];

const overviewRows = [
  ['주문일', '고객명', '제품', '수량', '금액(배송비 포함)', '결제구분', '진행상태', '배송방법', '운송장', '배송완료', '확인 필요 메모', '', '', '', '', ''],
  ['2026-12-22', '백승일', '손잡이커버(뒷자리)', '1', '10,000원', '결제완료', '제작중', '우체국 택배', '', '출고 전', '손잡이커버(뒷자리) 호환 확인 필요(2026년 9월 이후 생산 차량 불가)', '', '', '1393', 'mxyjpklf-xvcjp0w'],
  ['2026-12-22', '고병근', '안전벨트 클립 (뒷자석 3개) ×2', '2', '11,500원', '결제완료', '대기', '우체국 택배', '', '출고 전', '품목에 x2 표기, 저장 금액은 1개 단가와 같음 → 수량 확인', '', '', '1389', 'mxy2ip3x-q12x9fs'],
  ['2026-12-22', '이재준', '태블릿 마그네틱 거치대', '1', '22,500원', '결제완료', '제작중', '우체국 택배', '', '출고 전', '제작 완료, 출고 대기 · 요청: 검은색', '', '', '1391', 'mxy4y9vb-kpuh9cu'],
];

const pay = extras.parsePayClassValues(payRows);
if (pay['mvhxxagj-opi2jwc']?.payClass !== '결제완료') throw new Error('결제완료 파싱 실패');
if (pay['mxyyjo1e-cfrzkiv']?.payClass !== '베타테스트') throw new Error('베타테스트 파싱 실패');
if (pay['mxt0hy30-erhlm1b']?.payClass !== '무상 AS') throw new Error('무상 AS 파싱 실패');
if (pay['mx5mdevi-i0akh6s']?.payClass !== '증정') throw new Error('증정 파싱 실패');
if (pay['not-an-id']) throw new Error('잘못된 id를 넣으면 안 됨');

const overview = extras.parseOverviewValues(overviewRows);
if (!overview['mxyjpklf-xvcjp0w']?.note.includes('호환')) throw new Error('한눈에 호환 메모 파싱 실패');
if (!overview['mxy2ip3x-q12x9fs']?.note.includes('수량')) throw new Error('한눈에 수량 메모 파싱 실패');
if (overview['mxy4y9vb-kpuh9cu']?.name !== '이재준') throw new Error('한눈에 고객명 파싱 실패');

if (Object.keys(extras.parsePayClassValues([])).length) throw new Error('빈 결제구분');
if (Object.keys(extras.parseOverviewValues([])).length) throw new Error('빈 한눈에');

const products = [
  { name: '안전벨트 클립 (뒷자석 3개)', price: 7000 },
  { name: HANDLE_COVER_REAR, price: 10000 },
  { name: '태블릿 마그네틱 거치대', price: 18000 },
  { name: '우체국 택배', price: 4500 },
];

const qtyOrder = {
  id: 'mxy2ip3x-q12x9fs',
  name: '고병근',
  items: '안전벨트 클립 (뒷자석 3개) x2 / 우체국 택배',
  address: '',
  phone: '',
  status: '대기' as const,
  priority: false,
  createdAt: 1,
  updatedAt: 1,
  amount: 11500,
  paid: true,
  prices: { '안전벨트 클립 (뒷자석 3개)': 7000, '우체국 택배': 4500 },
};
const compatOrder = {
  id: 'mxyjpklf-xvcjp0w',
  name: '백승일',
  items: `태블릿 마그네틱 거치대 / ${HANDLE_COVER_REAR} / 우체국 택배`,
  address: '',
  phone: '',
  status: '제작중' as const,
  priority: false,
  createdAt: 1,
  updatedAt: 1,
  paid: true,
  amount: 32500,
};
const readyOrder = {
  id: 'mxy4y9vb-kpuh9cu',
  name: '이재준',
  items: '태블릿 마그네틱 거치대 / 우체국 택배',
  address: '',
  phone: '',
  status: '제작중' as const,
  priority: false,
  createdAt: 1,
  updatedAt: 1,
  paid: true,
  amount: 22500,
  doneMap: { '태블릿 마그네틱 거치대': 1 },
};
const betaOrder = {
  id: 'mxyyjo1e-cfrzkiv',
  name: '김요한',
  items: '중앙 센터 모니터 거치대 / 우체국 택배 / 메모: 베타테스트',
  address: '',
  phone: '',
  status: '대기' as const,
  priority: false,
  createdAt: 1,
  updatedAt: 1,
  amount: 0,
};

const sheet = {
  payById: pay,
  overviewById: overview,
  loadedAt: 1,
  payOk: true,
  overviewOk: true,
};

if (attention.payClassOf(betaOrder, products, sheet) !== '베타테스트') throw new Error('베타 결제구분 연결 실패');
if (attention.payClassOf(betaOrder, products, extras.emptySheetExtras()) !== null) throw new Error('탭 없을 때 기존 0원 동작 유지 실패');
if (!attention.quantityMismatch(qtyOrder, products)) throw new Error('수량 불일치 감지 실패');
if (!attention.compatibilityNote(compatOrder)) throw new Error('호환 확인 감지 실패');
if (!attention.readyToShip(readyOrder, products)) throw new Error('출고 대기 감지 실패');

const items = attention.buildAttention([qtyOrder, compatOrder, readyOrder, betaOrder], products, sheet);
if (!items.some((x) => x.kind === 'qty' && x.orderId === qtyOrder.id)) throw new Error('수량 확인 목록 누락');
if (!items.some((x) => x.kind === 'compat' && x.orderId === compatOrder.id)) throw new Error('호환 확인 목록 누락');
if (!items.some((x) => x.kind === 'ready' && x.orderId === readyOrder.id)) throw new Error('출고 대기 목록 누락');
if (items.some((x) => x.kind === 'unpaid' && x.orderId === betaOrder.id)) throw new Error('베타테스트를 미입금으로 보면 안 됨');
if (items.filter((x) => x.orderId === compatOrder.id && x.kind === 'note').length) throw new Error('호환 메모가 확인 필요로 중복되면 안 됨');
if (items.filter((x) => x.orderId === qtyOrder.id && x.kind === 'note').length) throw new Error('수량 메모가 확인 필요로 중복되면 안 됨');

const fallback = attention.buildAttention([qtyOrder, compatOrder, readyOrder], products, extras.emptySheetExtras());
if (!fallback.some((x) => x.kind === 'qty') || !fallback.some((x) => x.kind === 'compat') || !fallback.some((x) => x.kind === 'ready')) {
  throw new Error('보조 탭이 없어도 주문 기록으로 확인 필요를 만들어야 함');
}

console.log('sheet extras + attention OK');
