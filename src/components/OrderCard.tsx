import { useState } from 'react';
import { activeShipments, shipmentLabel, shippableItems, shippedQty, smsTrackingOf } from '../shipments';
import { carrierOf, carrierName, trackUrl } from '../carrier';
import { formatOrderDate, relativeLabel } from '../dates';
import type { Order, OrderStatus } from '../types';
import { STATUS_OPTIONS } from '../types';
import type { Product } from '../products';
import { ProductBadges } from './ProductBadges';
import { buildReceiptSmsBody, buildCompleteSmsBody, buildShippingSmsBody, buildSmsLink, buildLookupLink, buildLookupSmsBody, formatPhoneDisplay } from '../sms';
import { PayBadge } from './PayBadge';
import { avatarColor, statusPill } from './Dashboard';
import { matchBlacklist, type BlacklistEntry } from '../blacklist';
import { refundTotal } from '../refunds';
import { isAsOrder, orderNoOf } from '../asOrder';
import { formatWon, orderAmount, orderItemProgress, orderPartProgress, productComponents, progressTotals } from '../production';

interface Props {
  order: Order;
  products: Product[];
  onEdit: (order: Order) => void;
  onDelete: (id: string) => void;
  onStatus: (id: string, status: OrderStatus) => void;
  copyText: (text: string, okMessage: string) => void;
  onTogglePriority: (id: string) => void;
  onTogglePaid: (id: string) => void;
  onItemDone: (id: string, key: string, count: number) => void;
  /** 세트 제품 구성품 개수 지정 */
  onPartDone?: (id: string, product: string, part: string, count: number) => void;
  onShip: (id: string, items: Record<string, number>, mode?: 'counter' | 'visit') => void;
  onCancelShip: (id: string, shipId: string) => void;
  /** 경동화물: 제작 체크한 품목 + 송장번호(수동) + 선불 택배비(원, 선택 — 지출로 기록) → 바로 접수 완료·송장 처리 */
  onCourierShip?: (id: string, items: Record<string, number>, trackingNumber: string, fee: number) => void;
  /** 잘못 입력한 경동화물 발송건 취소 (택배비 지출도 같이 지움) */
  onCancelCourier?: (id: string, shipId: string) => void;
  /** 남은 품목을 전부 제작 완료로 체크 */
  onMakeAll?: (id: string) => void;
  /** 환불 창 열기 */
  onRefund?: (order: Order) => void;
  /** 블랙리스트 등록 창 열기 (이 주문 정보로 미리 채움) */
  onBlacklist?: (order: Order) => void;
  blacklist?: BlacklistEntry[];
  /** 완료된 원주문에서 AS 무상 재제작·재발송 주문 만들기 */
  onAs?: (order: Order) => void;
  /** 이 원주문에서 나온 AS 주문 수 */
  asCount?: number;
  /** AS 주문의 원주문 (있으면) */
  asParent?: Order | null;
  /** 주문 카드로 이동 */
  onJump?: (id: string) => void;
  /** 홈에서 찾아온 주문 강조 */
  highlighted?: boolean;
}

export function OrderCard({
  order,
  products,
  onEdit,
  onDelete,
  onStatus,
  copyText,
  onTogglePriority,
  onTogglePaid,
  onItemDone,
  onPartDone,
  onShip,
  onCancelShip,
  onCourierShip,
  onCancelCourier,
  onMakeAll,
  onRefund,
  onBlacklist,
  blacklist,
  onAs,
  asCount = 0,
  asParent,
  onJump,
  highlighted = false,
}: Props) {
  const blHit = blacklist?.length ? matchBlacklist(order.phone, order.address, blacklist) : null;
  const refunded = refundTotal(order);
  const phoneOk = order.phone.replace(/\D/g, '').length >= 10;
  const active = order.status === '대기' || order.status === '제작중';
  const createdTs = order.createdAt || order.updatedAt;
  const progress = active ? orderItemProgress(order, products.map((p) => p.name)) : [];
  const totals = progressTotals(progress);
  const allDone = totals.total > 0 && totals.done >= totals.total;
  const ships = activeShipments(order);
  const avail = shippableItems(order, progress);
  const availKeys = Object.keys(avail);
  const [pick, setPick] = useState<Record<string, number> | null>(null);
  const [pickMode, setPickMode] = useState<'counter' | 'visit' | 'courier'>('counter');
  const [courierTn, setCourierTn] = useState('');
  const [courierFee, setCourierFee] = useState('');
  const smsTrack = smsTrackingOf(order);
  const pickTotal = pick ? Object.values(pick).reduce((a, b) => a + b, 0) : 0;
  const shipped = shippedQty(order);
  const unshippedLeft = progress.some((it) => it.qty - (shipped[it.key] || 0) > 0);
  const nextNo = ships.reduce((m, x) => Math.max(m, x.no), 0) + 1;



  return (
    <article id={`order-${order.id}`} className={`order-card ${order.priority ? 'priority' : ''}${isAsOrder(order) ? ' is-as' : ''}${highlighted ? ' is-jump-target' : ''}`}>
      <header className="order-card-header">
        <div className="order-title-row">
          <span className="avatar order-avatar" style={{ background: avatarColor(order.name || '?') }} aria-hidden>{(order.name || '?').slice(0, 1)}</span>
          <h2 className="order-name">{order.name}</h2>
          <span className="order-date" title={new Date(createdTs).toLocaleString('ko-KR')}>
            {formatOrderDate(createdTs)} 접수
            {active ? <em> · {relativeLabel(createdTs)}</em> : null}
          </span>
          <button
            type="button"
            className={`btn-icon priority-btn ${order.priority ? 'on' : ''}`}
            aria-label={order.priority ? '우선순위 해제' : '우선순위 설정'}
            onClick={() => onTogglePriority(order.id)}
          >
            {order.priority ? '★' : '☆'}
          </button>
        </div>
        <div className="order-pills">
          <span className={`pill ${statusPill(order).cls}`}>{statusPill(order).label}</span>
          {ships.length ? (
            <span className="pill ship">
              {ships.some((x) => x.delivered) ? '배달완료' : ships.some((x) => x.trackingNumber) ? '발송됨' : ships.some((x) => x.postStatus === 'requested') ? '우체국 전송 대기' : '발송'}
              {ships.length > 1 ? ` ×${ships.length}` : ''}
            </span>
          ) : null}
          {order.priority ? <span className="pill make">우선</span> : null}
          {isAsOrder(order) ? (
            <button type="button" className="pill as-pill as-link" data-allow-locked title={order.asReason || 'AS 무상 재제작·재발송'} onClick={() => order.parentId && onJump?.(order.parentId)}>
              AS · 무상{order.parentId ? ` · 원주문 ${orderNoOf(order.parentId)}` : ''}{asParent ? '' : order.parentId ? ' (원주문 없음)' : ''}
            </button>
          ) : null}
          {!isAsOrder(order) && asCount > 0 ? <span className="pill as-pill">AS {asCount}건</span> : null}
        </div>
      </header>

      <div className="order-body">
        {blHit ? (
          <p className="bl-warn" role="alert">
            🚫 블랙리스트와 {blHit.by === 'phone' ? '전화번호가' : '주소가'} 같아요{blHit.entry.reason ? ` · ${blHit.entry.reason}` : ''}{blHit.entry.name ? ` (${blHit.entry.name})` : ''}
          </p>
        ) : null}
        <div className="order-items"><ProductBadges items={order.items} products={products} prices={order.prices} at={order.createdAt} /></div>
        {progress.length ? (
          <div className="make-list" aria-label="품목별 제작 체크">
            <div className="make-head">
              <span>제작 체크</span>
              <span className={`make-count ${allDone ? 'done' : ''}`}>
                제작 {totals.done}/{totals.total}
              </span>
            </div>
            {progress.map((it) => {
              const full = it.done >= it.qty;
              const prod = products.find((p) => p.name === it.key);
              if (prod && productComponents(prod).length && onPartDone) {
                const parts = orderPartProgress(order, prod, it.qty);
                const need = parts.reduce((s, x) => s + x.need, 0);
                const done = parts.reduce((s, x) => s + x.done, 0);
                return (
                  <div key={it.key} className={`make-item make-set ${full ? 'done' : ''}`}>
                    <div className="make-set-head">
                      <span className="make-box">{full ? '✓' : ''}</span>
                      <span className="make-label">{it.label}</span>
                      <span className="make-qty">{it.qty > 1 ? `${it.done}/${it.qty}세트 · ` : ''}{full ? '완성' : `${done}/${need}개`}</span>
                    </div>
                    {parts.map((pt) => {
                      const set = (n: number) => onPartDone(order.id, it.key, pt.name, n);
                      const ok = pt.done >= pt.need;
                      return (
                        <div key={pt.name} className={`part-row ${ok ? 'ok' : ''}`}>
                          <span className="part-name">{pt.name}</span>
                          <span className="part-count"><b>{pt.done}</b>/{pt.need}</span>
                          <span className="part-bar"><i style={{ width: `${pt.need ? (pt.done / pt.need) * 100 : 0}%` }} /></span>
                          <span className="part-btns">
                            <button type="button" className="btn-icon" aria-label={`${pt.name} 1개 빼기`} disabled={pt.done <= 0} onClick={() => set(pt.done - 1)}>−</button>
                            <button type="button" className="btn-icon" aria-label={`${pt.name} 1개 더하기`} disabled={ok} onClick={() => set(pt.done + 1)}>＋</button>
                            {pt.need >= 4 ? <button type="button" className="part-plus" disabled={ok} onClick={() => set(pt.done + 4)}>+4</button> : null}
                            {pt.need >= 8 ? <button type="button" className="part-plus" disabled={ok} onClick={() => set(pt.done + 8)}>+8</button> : null}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              }
              return (
                <div key={it.key} className={`make-item ${full ? 'done' : ''}`}>
                  <button
                    type="button"
                    className="make-tap"
                    onClick={() => onItemDone(order.id, it.key, full ? 0 : it.done + 1)}
                    aria-label={`${it.label} 제작 ${it.done}/${it.qty}`}
                  >
                    <span className="make-box">{full ? '✓' : it.done > 0 ? it.done : ''}</span>
                    <span className="make-label">{it.label}</span>
                    <span className="make-qty">{it.qty > 1 ? `${it.done}/${it.qty}` : full ? '완료' : ''}</span>
                  </button>
                  {it.done > 0 && it.qty > 1 ? (
                    <button
                      type="button"
                      className="btn-icon make-minus"
                      aria-label="1개 빼기"
                      onClick={() => onItemDone(order.id, it.key, it.done - 1)}
                    >
                      −
                    </button>
                  ) : null}
                </div>
              );
            })}
            {pick ? (
              <div className="ship-picker" role="group" aria-label="우체국 전송 품목 선택">
                <div className="ship-picker-head">{pickMode === 'courier' ? '🚛 경동화물' : pickMode === 'visit' ? '🚚 방문 접수' : '🏤 창구 접수'} · {nextNo}차 품목</div>
                {availKeys.map((k) => (
                  <div key={k} className="ship-pick-row">
                    <span className="ship-pick-name">{k}</span>
                    <span className="qty-stepper">
                      <button type="button" className="btn-icon" aria-label="1개 빼기" disabled={!pick[k]}
                        onClick={() => setPick({ ...pick, [k]: Math.max(0, (pick[k] || 0) - 1) })}>−</button>
                      <b>{pick[k] || 0}</b>
                      <button type="button" className="btn-icon" aria-label="1개 더하기" disabled={(pick[k] || 0) >= avail[k]}
                        onClick={() => setPick({ ...pick, [k]: Math.min(avail[k], (pick[k] || 0) + 1) })}>＋</button>
                    </span>
                  </div>
                ))}
                {pickMode === 'courier' ? (
                  <div className="courier-fields">
                    <label className="field">
                      <span>경동화물 송장번호</span>
                      <input value={courierTn} onChange={(e) => setCourierTn(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="숫자만 (예: 3202113441986)" aria-label="경동화물 송장번호" />
                    </label>
                    <label className="field">
                      <span>택배비 (선불, 원) · 비우면 기록 안 함</span>
                      <input value={courierFee} onChange={(e) => setCourierFee(e.target.value.replace(/[^\d]/g, ''))} inputMode="numeric" autoComplete="off" placeholder="예: 35000" aria-label="경동화물 택배비" />
                    </label>
                    <p className="hint">우체국 접수 요청은 안 만들어요. 등록하면 바로 「접수 완료 · 송장」으로 처리되고, 택배비는 지출(택배비)로 기록돼요.</p>
                  </div>
                ) : null}
                <div className="ship-picker-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => setPick(null)}>취소</button>
                  {pickMode === 'courier' ? (
                    <button type="button" className="btn ship-btn courier" disabled={pickTotal === 0 || !courierTn.replace(/\D/g, '')}
                      onClick={() => { onCourierShip?.(order.id, pick, courierTn, Number(courierFee) || 0); setPick(null); setCourierTn(''); setCourierFee(''); }}>
                      🚛 {pickTotal}개 경동화물 발송 등록
                    </button>
                  ) : (
                    <button type="button" className={`btn ship-btn${pickMode === 'visit' ? ' visit' : ''}`} disabled={pickTotal === 0}
                      onClick={() => { onShip(order.id, pick, pickMode); setPick(null); }}>
                      {pickTotal}개 전송 요청
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="ship-btns make-complete">
                {(['counter', 'visit'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`btn ship-btn${m === 'visit' ? ' visit' : ''}`}
                    disabled={availKeys.length === 0}
                    onClick={() => { setPickMode(m); setPick({ ...avail }); }}
                  >
                    {m === 'visit' ? '🚚 방문 접수' : '🏤 창구 접수'}{availKeys.length ? ` (${Object.values(avail).reduce((x, y) => x + y, 0)}개)` : ''}
                  </button>
                ))}
                {onCourierShip ? (
                  <button
                    type="button"
                    className="btn ship-btn courier"
                    disabled={availKeys.length === 0}
                    onClick={() => { setPickMode('courier'); setPick({ ...avail }); }}
                  >
                    🚛 경동화물 (송장 직접 입력)
                  </button>
                ) : null}
              </div>
            )}
            {!pick && availKeys.length === 0 && unshippedLeft ? (
              <div className="ship-hint">
                <span>접수는 <b>제작 체크한 품목</b>만 보낼 수 있어요.</span>
                {onMakeAll ? <button type="button" className="btn btn-ghost btn-compact" onClick={() => onMakeAll(order.id)}>✓ 전부 제작 완료 체크</button> : null}
              </div>
            ) : null}
          </div>
        ) : null}
        {ships.length ? (
          <ul className="ship-list" aria-label="우체국 발송">
            {ships.map((sh) => (
              <li key={sh.id} className={`ship-line ${sh.postStatus}`}>
                <span className="ship-no">{sh.no}차</span>
                {sh.carrier === 'kyungdong'
                  ? <span className="mode-badge courier">경동화물</span>
                  : <span className={`mode-badge ${sh.mode === 'visit' ? 'visit' : 'counter'}`}>{sh.mode === 'visit' ? '방문' : '창구'}</span>}
                <span className="ship-items">{shipmentLabel(sh)}</span>
                <span className="ship-state">
                  {sh.postStatus === 'registered'
                    ? (sh.carrier === 'kyungdong'
                      ? `✅ 경동화물${sh.trackingNumber ? ` · 송장 ${sh.trackingNumber}` : ''}${sh.fee ? ` · 택배비 ${formatWon(sh.fee)}` : ''}`
                      : `✅ 접수 완료${sh.trackingNumber ? ` · 송장 ${sh.trackingNumber}` : sh.receiptNo ? ` · ${sh.receiptNo}` : ''}`)
                    : '📮 전송 대기'}
                  {sh.delivered ? <span className="ship-flag">🏠 배달완료{sh.deliveredAt ? ` ${new Date(sh.deliveredAt).getMonth() + 1}/${new Date(sh.deliveredAt).getDate()}` : ''}</span> : null}
                  {sh.trackingNumber ? <span className="ship-flag">{sh.smsSent ? '💬 문자 보냄' : '💬 문자 전'}</span> : null}
                </span>
                {sh.postStatus === 'requested' ? (
                  <button type="button" className="btn-icon ship-cancel" aria-label={`${sh.no}차 전송 취소`}
                    onClick={() => { if (window.confirm(`${sh.no}차 우체국 전송 요청을 취소할까?`)) onCancelShip(order.id, sh.id); }}>✕</button>
                ) : null}
                {sh.carrier === 'kyungdong' && sh.postStatus === 'registered' && onCancelCourier ? (
                  <button type="button" className="btn-icon ship-cancel" aria-label={`${sh.no}차 경동화물 발송 취소`}
                    onClick={() => { if (window.confirm(`${sh.no}차 경동화물 발송 기록을 지울까? (택배비 지출도 같이 지워져)`)) onCancelCourier(order.id, sh.id); }}>✕</button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="order-address">{order.address || '주소 없음'}</p>
        <PayBadge order={order} products={products} onToggle={onTogglePaid} showAmount />
        <p className="order-phone">{formatPhoneDisplay(order.phone) || '연락처 없음'}</p>
        {order.trackingNumber ? (
          <p className="order-tracking" title="등기번호">
            송장 <code>{order.trackingNumber}</code>
          </p>
        ) : null}
        {ships.filter((x) => x.carrier === 'kyungdong' && x.trackingNumber).map((x) => (
          <p key={x.id} className="order-tracking" title="경동화물 송장">
            {carrierName(carrierOf(x))} 송장 <code>{x.trackingNumber}</code>{' '}
            <a href={trackUrl('kyungdong', x.trackingNumber!)} target="_blank" rel="noreferrer">배송조회 ›</a>
          </p>
        ))}
      </div>

      <div className="copy-row" role="group" aria-label="복사">
        <button
          type="button"
          className="btn btn-copy"
          onClick={() => copyText(order.name, '이름 복사됨')}
        >
          이름
        </button>
        <button
          type="button"
          className="btn btn-copy"
          onClick={() => copyText(order.address, '주소 복사됨')}
        >
          주소
        </button>
        <button
          type="button"
          className="btn btn-copy"
          onClick={() => copyText(order.phone, '연락처 복사됨')}
        >
          연락처
        </button>
        <button
          type="button"
          className="btn btn-copy btn-copy-post"
          onClick={() => copyText(`${order.address}\n${order.phone}`, '복사됨')}
        >
          우체국용
        </button>
      </div>

      <div className="status-row" role="group" aria-label="상태 변경">
        {order.status === '환불' ? <button type="button" className="status-btn status-환불 active" disabled>환불됨</button> : null}
        {STATUS_OPTIONS.map((s) => (
          <button
            key={s}
            type="button"
            className={`status-btn status-${s} ${order.status === s ? 'active' : ''}`}
            onClick={() => onStatus(order.id, s)}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="action-row">
        {phoneOk ? (
          <div className="sms-group">
            <a className="btn btn-secondary" href={buildSmsLink(order.phone)}>
              문자
            </a>
            {!isAsOrder(order) ? (
              <a
                className={`btn ${order.status === '대기' ? 'btn-receipt' : 'btn-ghost'}`}
                href={buildSmsLink(order.phone, buildReceiptSmsBody(order, formatWon(orderAmount(order, products))))}
              >
                접수문자
              </a>
            ) : null}
            <a
              className="btn btn-ghost"
              href={buildSmsLink(order.phone, buildCompleteSmsBody())}
            >
              완료안내
            </a>
            <a
              className="btn btn-ghost"
              href={buildSmsLink(order.phone, buildShippingSmsBody(smsTrack.trackingNumber, smsTrack.carrier, order))}
            >
              발송안내
            </a>
            <a
              className="btn btn-ghost"
              href={buildSmsLink(order.phone, buildLookupSmsBody(order))}
              onClick={() => copyText(buildLookupLink(order), '조회 링크 복사됨')}
            >
              🔗 조회 링크
            </a>
          </div>
        ) : (
          <span className="hint">연락처 없음 · SMS 불가</span>
        )}
      </div>

      {refunded > 0 ? (
        <p className="refund-line">
          ↩ 환불 −{formatWon(refunded)} <small>{(order.refunds || []).map((r) => `${new Date(r.at).getMonth() + 1}/${new Date(r.at).getDate()}${r.memo ? ` ${r.memo}` : ''}`).join(' · ')}</small>
        </p>
      ) : null}
      <div className="meta-row">
        <button type="button" className="btn btn-ghost" onClick={() => onEdit(order)}>
          수정
        </button>
        {onAs && order.status === '완료' && !isAsOrder(order) ? (
          <button type="button" className="btn btn-ghost" onClick={() => onAs(order)}>
            🔧 AS 재제작/재발송
          </button>
        ) : null}
        {onRefund ? (
          <button type="button" className="btn btn-ghost" onClick={() => onRefund(order)}>
            환불
          </button>
        ) : null}
        {onBlacklist ? (
          <button type="button" className="btn btn-ghost" onClick={() => onBlacklist(order)}>
            🚫 블랙리스트
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn-danger-ghost"
          onClick={() => {
            if (window.confirm(`「${order.name}」 주문을 삭제할까요?`)) {
              onDelete(order.id);
            }
          }}
        >
          삭제
        </button>
      </div>
    </article>
  );
}
