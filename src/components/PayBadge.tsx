import type { Order } from '../types';
import type { Product } from '../products';
import { formatWon, orderAmount } from '../production';
import { refundTotal } from '../refunds';

interface Props {
  order: Order;
  products: Product[];
  onToggle: (id: string) => void;
  showAmount?: boolean;
  /** 결제구분 탭 값. 증정·무상 AS·베타테스트는 미입금으로 보이지 않게 한다. */
  payClass?: string | null;
}

/** 금액 + 입금 상태 배지 (누르면 입금완료 ↔ 미입금) */
export function PayBadge({ order, products, onToggle, showAmount, payClass }: Props) {
  const amt = orderAmount(order, products);
  const complimentary = payClass === '증정' || payClass === '무상 AS' || payClass === '베타테스트';
  if (amt <= 0 && !order.paid && !complimentary) return null;
  const paid = Boolean(order.paid);
  const refunded = refundTotal(order);
  const fullRefund = order.status === '환불';
  const label = fullRefund ? '환불완료' : complimentary ? payClass : paid ? '입금완료' : '미입금';
  return (
    <button
      type="button"
      className={`pay-badge ${fullRefund ? 'refunded' : complimentary ? 'paid' : paid ? 'paid' : 'unpaid'}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle(order.id);
      }}
      title={complimentary ? `결제구분 ${payClass}` : paid ? '누르면 미입금으로' : '누르면 입금완료로'}
    >
      {label}
      {showAmount || (!paid && !fullRefund && !complimentary) ? ` · ${formatWon(amt)}` : ''}
      {refunded > 0 && !fullRefund ? <em className="pay-refund"> · 환불 −{formatWon(refunded)}</em> : null}
    </button>
  );
}
