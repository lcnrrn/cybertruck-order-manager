import { HANDLE_COVER_FRONT, HANDLE_COVER_REAR, HANDLE_COVER_REAR_NOTE, REAR_CAMERA_VENT, REAR_PLATE_LOGO } from '../products';
/**
 * 구매자 페이지 설정.
 * APPS_SCRIPT_URL: scripts/apps-script/README.md 대로 배포한 웹 앱 주소 (…/exec)
 * 비어 있으면 주문·조회 페이지가 "준비 중"으로 보임.
 */
export const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxDEKz1CKcDDpfQXC4T50zd8nAsukrowM9OuNM4DbL2WQ7x5_yVZyTwIzugq_l2GLi-CA/exec';

export const BANK = { number: '3333373647928', bank: '카카오뱅크', holder: '이대규' };

/** 은행명 + 계좌번호 — 계좌번호에 이미 은행(한글)이 들어 있으면 앞에 또 붙이지 않음 */
export function bankLabel(b: { bank?: string; number: string }): string {
  const bank = (b.bank || '').trim() || BANK.bank;
  const no = (b.number || '').trim();
  if (/[가-힣]/.test(no) || no.startsWith(bank)) return no;
  return `${bank} ${no}`;
}

export interface BuyerOption {
  /** 주문 관리 앱 제품명 (설정 products 와 똑같아야 함) */
  name: string;
  label: string;
  price: number;
  /** 선택 화면에 보이는 안내 (호환 주의 등) */
  note?: string;
  /** 설치 가이드 링크 — 있으면 「설치 방법 보기」 */
  guideUrl?: string;
}
export interface BuyerGroup {
  title: string;
  desc?: string;
  options: BuyerOption[];
}

/** 네이버 폼(Cybertruck 전용 액세서리) 1~9번 문항 그대로 */
export const CATALOG: BuyerGroup[] = [
  { title: '휴대폰 마운틴 거치대', desc: 'qi2 무선충전기는 미포함 입니다', options: [{ name: '휴대폰 마운트 거치대', label: '휴대폰 마운틴 거치대', price: 13000 }] },
  { title: '태블릿 마그네틱 거치대', desc: '모든 부속품 포함(마그네틱+링)', options: [{ name: '태블릿 마그네틱 거치대', label: '태블릿 거치대', price: 18000 }] },
  {
    title: 'DC콤보+J1772 거치대',
    options: [
      { name: 'DC콤보+J1772 거치대', label: 'DC콤보+J1772', price: 25000 },
      { name: 'DC콤보+J1772+아울렛', label: 'DC콤보+J1772+아울렛(V2L)', price: 30000 },
    ],
  },
  { title: '안전벨트 클립', options: [{ name: '안전벨트 클립 (뒷자석 3개)', label: '뒷자석 3개', price: 7000 }] },
  { title: '트럭 MAT', desc: '주문 후 최소 15일 주문 기간이 소요 됩니다.', options: [{ name: '트럭 MAT', label: '트럭 mat 48EA', price: 350000 }] },
  { title: 'TPU 연결 파츠', options: [{ name: 'TPU 연결 파츠', label: 'TPU 연결 파츠', price: 20000 }] },
  {
    title: '운전석/조수석 손잡이 커버',
    options: [
      { name: HANDLE_COVER_FRONT, label: HANDLE_COVER_FRONT, price: 12000 },
      { name: HANDLE_COVER_REAR, label: HANDLE_COVER_REAR, price: 13000, note: HANDLE_COVER_REAR_NOTE },
    ],
  },
  { title: '견인고리 커버', desc: '기본색상은 레드 입니다. 원하시는 색상은 아래 요청사항에 적어 주세요.', options: [{ name: '견인고리 커버', label: '견인고리 커버', price: 8000 }] },
  { title: '사이버트럭 전면 번호판 로고', desc: '원하시는 색상으로 변경 가능. 아래 요청사항에 적어 주세요.', options: [{ name: '전면 번호판 로고', label: '번호판 로고', price: 60000 }] },
  { title: REAR_PLATE_LOGO, desc: '원하시는 색상으로 변경 가능. 아래 요청사항에 적어 주세요.', options: [{ name: REAR_PLATE_LOGO, label: REAR_PLATE_LOGO, price: 15000 }] },
  { title: '사이버트럭 비스트 앰블럼', desc: '기본색상 레드&화이트. 원하시는 색상으로 변경 가능. 아래 요청사항에 적어 주세요.', options: [{ name: '비스트 앰블럼', label: '앰블럼', price: 5000 }] },
  { title: REAR_CAMERA_VENT, options: [{ name: REAR_CAMERA_VENT, label: REAR_CAMERA_VENT, price: 18000 }] },
  { title: '스타링크 거치대(실내+트럭내부)', options: [{ name: '스타링크 거치대(실내+트럭내부)', label: '스타링크 거치대(실내+트럭내부)', price: 5000 }] },
];
export const SHIPPING = { name: '우체국 택배', label: '우체국 택배', price: 4500 };

/** 경동화물(경동택배) 공식 운송장조회 URL */
export function kyungdongTrackUrl(no: string): string {
  return `https://kdexp.com/service/delivery/etc/delivery.do?barcode=${encodeURIComponent(no.replace(/\D/g, ''))}`;
}

export function epostTrackUrl(no: string): string {
  return `https://service.epost.go.kr/trace.RetrieveDomRigiTraceList.comm?sid1=${encodeURIComponent(no.replace(/\D/g, ''))}`;
}

export interface LiveProduct { name: string; price: number; retired?: boolean; note?: string; guideUrl?: string }

/** 판매 중지된 제품(기존 주문 계산용으로만 남김) — 주문 페이지에 안 보임. Apps Script 가 retired 를 안 보내도 숨김 */
export const RETIRED_NAMES = ['손잡이 커버 Set (4EA)', '손잡이 커버'];

/**
 * 주문 관리 앱 「제품 관리」(시트 설정 탭 products)를 그대로 반영한 주문 목록.
 * - 순서·판매가·추가/삭제는 앱 기준. 설명·묶음(옵션 2개 그룹)은 위 CATALOG 에 있으면 그대로 씀.
 * - live 가 없으면(불러오기 실패) 기본 CATALOG.
 */
export function buildCatalog(live: LiveProduct[] | null): { groups: BuyerGroup[]; shipping: BuyerOption } {
  if (!live || !live.length) return { groups: CATALOG, shipping: SHIPPING };
  const price = new Map(live.map((p) => [p.name, p.price]));
  const groups: BuyerGroup[] = [];
  const used = new Set<BuyerGroup>();
  for (const p of live) {
    if (p.name === SHIPPING.name || p.name === '기타' || p.retired || RETIRED_NAMES.includes(p.name)) continue;
    const g = CATALOG.find((x) => x.options.some((o) => o.name === p.name));
    if (g) {
      if (used.has(g)) continue;
      used.add(g);
      const notes = new Map(live.map((x) => [x.name, (x.note || '').trim()]));
      const guides = new Map(live.map((x) => [x.name, (x.guideUrl || '').trim()]));
      groups.push({
        ...g,
        options: g.options.filter((o) => price.has(o.name)).map((o) => ({
          ...o,
          price: price.get(o.name)!,
          note: notes.get(o.name) || o.note,
          guideUrl: guides.get(o.name) || o.guideUrl,
        })),
      });
    } else {
      groups.push({ title: p.name, options: [{ name: p.name, label: p.name, price: p.price, note: p.note, guideUrl: p.guideUrl }] });
    }
  }
  const sp = price.get(SHIPPING.name);
  return { groups, shipping: { ...SHIPPING, price: typeof sp === 'number' ? sp : SHIPPING.price } };
}

/** 조회 화면 등에서 제품 안내 문구 — live note 우선, 없으면 기본 카탈로그 */
export function noteForProduct(name: string, live?: LiveProduct[] | null): string | undefined {
  const fromLive = live?.find((p) => p.name === name)?.note?.trim();
  if (fromLive) return fromLive;
  for (const g of CATALOG) {
    const n = g.options.find((o) => o.name === name)?.note?.trim();
    if (n) return n;
  }
  if (name === HANDLE_COVER_REAR) return HANDLE_COVER_REAR_NOTE;
  return undefined;
}

/** 조회 화면 등에서 설치 가이드 링크 */
export function guideForProduct(name: string, live?: LiveProduct[] | null): string | undefined {
  const fromLive = live?.find((p) => p.name === name)?.guideUrl?.trim();
  if (fromLive) return fromLive;
  for (const g of CATALOG) {
    const n = g.options.find((o) => o.name === name)?.guideUrl?.trim();
    if (n) return n;
  }
  return undefined;
}
