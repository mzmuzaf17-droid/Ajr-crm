/** B1 (docs/loyiha.md 17): order delivery steps. The rules live in Postgres (set_order_delivery);
 *  this list only decides which buttons the card shows. */
export const DELIVERY_STATES = ['with_courier', 'delivered', 'returned', 'canceled'] as const;
export type DeliveryState = (typeof DELIVERY_STATES)[number];

export const DELIVERY_LABEL: Record<DeliveryState, string> = {
  with_courier: 'Kuryerga berildi',
  delivered: 'Yetkazildi',
  returned: 'Qaytdi',
  canceled: 'Bekor',
};

/** Card text for an order that has not been handed to a courier yet. */
export const NOT_SENT_LABEL = 'Kuryerga berilmagan';

export const RETURN_REASONS = ['refused', 'not_home', 'phone_off', 'wrong_address', 'changed_mind', 'other'] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

export const RETURN_REASON_LABEL: Record<ReturnReason, string> = {
  refused: 'Rad etdi',
  not_home: 'Uyda yo‘q',
  phone_off: 'Telefon o‘chiq',
  wrong_address: 'Manzil noto‘g‘ri',
  changed_mind: 'Fikridan qaytdi',
  other: 'Boshqa',
};

export function deliveryChoices(state: DeliveryState | null): DeliveryState[] {
  switch (state) {
    case null:
    case 'returned':
      return ['with_courier', 'canceled'];
    case 'with_courier':
      return ['delivered', 'returned'];
    default:
      return [];
  }
}

export const needsNote = (r: ReturnReason) => r === 'other';

/** Badge colours of the delivery state (none: not given to a courier yet). */
export const DELIVERY_TONE: Record<DeliveryState | 'none', string> = {
  none: 'bg-muted text-subtle',
  with_courier: 'bg-primary-soft text-primary-strong',
  delivered: 'bg-success-soft text-success-strong',
  returned: 'bg-warning-soft text-warning-strong',
  canceled: 'bg-danger-soft text-danger-strong',
};
