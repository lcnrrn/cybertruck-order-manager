import { useState } from 'react';
import type { Order } from '../types';
import { parseOrderProducts, SHIPPING_NAME } from '../production';
import type { Product } from '../products';
import { buildAsItems, orderNoOf, type AsDraftInput } from '../asOrder';

interface Props {
  parent: Order;
  products: Product[];
  onCreate: (parent: Order, input: AsDraftInput) => void;
  onClose: () => void;
}

/** 완료된 원주문에서 AS 무상 재제작·재발송 주문을 새로 만드는 창 */
export function AsOrderPanel({ parent, products, onCreate, onClose }: Props) {
  const names = products.map((p) => p.name);
  const items = parseOrderProducts(parent.items, names, Date.now()).products.filter((p) => p.name !== SHIPPING_NAME);
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [shipping, setShipping] = useState(true);
  const [priority, setPriority] = useState(true);
  const [reason, setReason] = useState('');
  const picked = Object.values(picks).some((q) => q > 0);
  const input: AsDraftInput = { picks, shipping, reason, priority };

  return (
    <div className="sheet-body as-panel">
      <h2 className="sheet-title">🔧 AS 재제작/재발송 · {parent.name}</h2>
      <p className="hint">
        원주문 {orderNoOf(parent.id)}의 이름·주소·연락처·요청을 그대로 복사해서 <b>무상(0원)</b> AS 주문을 새로 만들어요. 원주문은 그대로 둬요.
      </p>
      <p className="hint">다시 만들거나 다시 보낼 품목만 골라 주세요.</p>
      <ul className="as-pick-list">
        {items.map((it) => {
          const q = picks[it.name] || 0;
          return (
            <li key={it.name} className={`as-pick${q > 0 ? ' on' : ''}`}>
              <label>
                <input
                  type="checkbox"
                  checked={q > 0}
                  onChange={(e) => setPicks((cur) => ({ ...cur, [it.name]: e.target.checked ? 1 : 0 }))}
                />
                <span>{it.name}</span>
                <small>주문 {it.qty}개</small>
              </label>
              {q > 0 && it.qty > 1 ? (
                <span className="as-qty">
                  <button type="button" className="btn btn-ghost btn-compact" onClick={() => setPicks((cur) => ({ ...cur, [it.name]: Math.max(1, q - 1) }))}>−</button>
                  <b>{q}</b>
                  <button type="button" className="btn btn-ghost btn-compact" onClick={() => setPicks((cur) => ({ ...cur, [it.name]: Math.min(it.qty, q + 1) }))}>+</button>
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      <label className="as-check">
        <input type="checkbox" checked={shipping} onChange={(e) => setShipping(e.target.checked)} /> 우체국 택배 (무상 · 택배비는 지출로 잡혀요)
      </label>
      <label className="as-check">
        <input type="checkbox" checked={priority} onChange={(e) => setPriority(e.target.checked)} /> ★ 우선 제작
      </label>
      <label className="as-reason">
        <span>AS 사유</span>
        <input className="source-custom-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 표면 불량 재제작" />
      </label>
      <p className="hint as-preview">{buildAsItems(parent, input)}</p>
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>취소</button>
        <button type="button" className="btn btn-primary" disabled={!picked} onClick={() => onCreate(parent, input)}>AS 주문 만들기</button>
      </div>
    </div>
  );
}
