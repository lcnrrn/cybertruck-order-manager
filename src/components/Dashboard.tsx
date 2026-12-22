import { useMemo } from 'react';
import { Banknote, ChevronRight, Mailbox, MessageSquare, Plus, TriangleAlert } from 'lucide-react';
import type { Order } from '../types';
import type { Product } from '../products';
import { formatWon, orderAmount, orderItemProgress } from '../production';
import { isFullyShipped } from '../shipments';
import { buildAttention, isOpenOrder, payClassOf, readyToShip } from '../attention';
import type { SheetExtras } from '../google/sheetExtras';

const AVATAR_COLORS = ['#3b82f6', '#a855f7', '#22c55e', '#f97316', '#ec4899', '#06b6d4', '#eab308', '#f43f5e', '#14b8a6', '#818cf8'];
export function avatarColor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export function statusPill(o: Order): { cls: string; label: string } {
  if (o.status === '완료') return { cls: 'done', label: '완료' };
  if (o.status === '환불') return { cls: 'refund', label: '환불' };
  if (o.status === '제작중') return { cls: 'make', label: '제작중' };
  return { cls: 'wait', label: '대기' };
}

interface Props {
  orders: Order[];
  products: Product[];
  extras: SheetExtras;
  postPending: number;
  smsPending: number;
  onGo: (tab: 'orders' | 'make' | 'sales' | 'customers') => void;
  onOpen: (sheet: 'epost' | 'shipsms' | 'tracking' | 'deposit' | 'filament') => void;
  onNew: () => void;
  onEdit: (o: Order) => void;
  onFilter: (f: '미입금' | '제작중' | '작업중') => void;
}

function payTone(pay: string | null): string {
  if (pay === '미입금') return 'unpaid';
  if (pay === '증정' || pay === '무상 AS' || pay === '베타테스트') return 'gift';
  if (pay === '결제완료') return 'paid';
  return 'wait';
}

export function Dashboard({ orders, products, extras, postPending, smsPending, onGo, onOpen, onNew, onEdit, onFilter }: Props) {
  const names = products.map((p) => p.name);
  const open = useMemo(
    () =>
      orders
        .filter(isOpenOrder)
        .sort((a, b) => Number(b.status === '제작중') - Number(a.status === '제작중') || (a.createdAt || a.updatedAt) - (b.createdAt || b.updatedAt)),
    [orders],
  );
  const attention = useMemo(() => buildAttention(orders, products, extras), [orders, products, extras]);
  const attentionOrders = useMemo(() => {
    const map = new Map<string, { orderId: string; name: string; labels: string[]; detail: string }>();
    for (const item of attention) {
      const cur = map.get(item.orderId);
      if (!cur) map.set(item.orderId, { orderId: item.orderId, name: item.name, labels: [item.label], detail: item.detail });
      else if (!cur.labels.includes(item.label)) cur.labels.push(item.label);
    }
    return [...map.values()];
  }, [attention]);
  const unpaidCount = attention.filter((x) => x.kind === 'unpaid').length;
  const readyCount = open.filter((o) => readyToShip(o, products)).length;
  const making = open.filter((o) => o.status === '제작중').length;
  const waiting = open.filter((o) => o.status === '대기').length;

  return (
    <div className="dash dash-compact">
      <section className="work-strip" aria-label="오늘 작업 요약">
        <button type="button" onClick={() => onFilter('작업중')}>
          <small>작업 중</small>
          <b>{open.length}<em>건</em></b>
          <span>제작중 {making} · 대기 {waiting}</span>
        </button>
        <button type="button" className={unpaidCount ? 'warn' : ''} onClick={() => onFilter('미입금')}>
          <small>미입금</small>
          <b>{unpaidCount}<em>건</em></b>
          <span>{unpaidCount ? '입금 확인이 필요해요' : '확인할 미입금 없음'}</span>
        </button>
        <button type="button" onClick={() => onOpen('epost')}>
          <small>출고</small>
          <b>{readyCount + postPending + smsPending}<em>건</em></b>
          <span>출고대기 {readyCount} · 우체국 {postPending} · 문자 {smsPending}</span>
        </button>
        <button type="button" className={attentionOrders.length ? 'warn' : ''} onClick={() => document.getElementById('dash-attention')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
          <small>확인 필요</small>
          <b>{attentionOrders.length}<em>건</em></b>
          <span>{attentionOrders.length ? '호환·수량·출고를 먼저 보세요' : '급한 확인 없음'}</span>
        </button>
      </section>

      <div className="quick quick-compact">
        <button type="button" onClick={onNew}><Plus size={16} />새 주문</button>
        <button type="button" onClick={() => onOpen('deposit')}>
          <Banknote size={16} />입금 확인
          {unpaidCount ? <b className="qb">{unpaidCount}</b> : null}
        </button>
        <button type="button" onClick={() => onOpen('epost')}>
          <Mailbox size={16} />우체국
          {postPending ? <b className="qb">{postPending}</b> : null}
        </button>
        <button type="button" onClick={() => onOpen('shipsms')}>
          <MessageSquare size={16} />발송 문자
          {smsPending ? <b className="qb">{smsPending}</b> : null}
        </button>
      </div>

      <section className="panel" id="dash-attention">
        <div className="panel-head">
          <h3><TriangleAlert size={16} />확인 필요</h3>
          <small>{extras.payOk || extras.overviewOk ? '시트 결제구분 · 주문 한눈에 반영' : '주문 기록으로 확인'}</small>
        </div>
        {attentionOrders.length === 0 ? (
          <p className="muted-line">지금 확인할 예외가 없어요</p>
        ) : (
          <ul className="attention-list">
            {attentionOrders.map((item) => (
              <li key={item.orderId}>
                <button type="button" onClick={() => {
                  const target = orders.find((o) => o.id === item.orderId);
                  if (target) onEdit(target);
                }}>
                  <span className="attention-labels">
                    {item.labels.map((label) => (
                      <span key={label} className={`pill ${label === '미입금' || label === '수량 확인' || label === '호환 확인' ? 'unpaid' : label === '출고 대기' ? 'ship' : 'wait'}`}>{label}</span>
                    ))}
                  </span>
                  <span className="attention-detail">{item.detail}</span>
                  <ChevronRight size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h3>진행 중 주문</h3>
          <button type="button" className="link-btn" onClick={() => onGo('orders')}>전체 보기 <ChevronRight size={14} /></button>
        </div>
        {open.length === 0 ? (
          <p className="muted-line">대기·제작중 주문이 없어요</p>
        ) : (
          <ul className="recent work-list">
            {open.map((o) => {
              const st = statusPill(o);
              const pay = payClassOf(o, products, extras);
              const prog = orderItemProgress(o, names);
              const done = prog.reduce((n, p) => n + p.done, 0);
              const total = prog.reduce((n, p) => n + p.qty, 0);
              const note = extras.overviewById[o.id]?.note;
              const shipReady = prog.length > 0 && prog.every((p) => p.done >= p.qty) && !isFullyShipped(o, prog);
              return (
                <li key={o.id} onClick={() => onEdit(o)} role="button">
                  <span className="avatar" style={{ background: avatarColor(o.name || '?') }}>{(o.name || '?').slice(0, 1)}</span>
                  <span className="rmain">
                    <b>{o.name || '(이름 없음)'}</b>
                    <small>{o.items || '—'}</small>
                    {note ? <small className="work-note">{note.split(' · ')[0]}</small> : null}
                  </span>
                  <span className="rside">
                    <span className={`pill ${st.cls}`}>{st.label}</span>
                    {pay ? <span className={`pill ${payTone(pay)}`}>{pay}</span> : null}
                    {shipReady ? <span className="pill ship">출고 대기</span> : null}
                    <small>{total ? `${done}/${total}개` : ''} {formatWon(orderAmount(o, products))}</small>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
