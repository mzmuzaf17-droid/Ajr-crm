export const DELIVERY_STATES = ['shipped', 'delivered', 'refused', 'returned'] as const;
export type DeliveryState = (typeof DELIVERY_STATES)[number];

export const DELIVERY_LABEL: Record<DeliveryState, string> = {
  shipped: 'Jo‘natildi',
  delivered: 'Yetkazildi',
  refused: 'Mijoz rad etdi',
  returned: 'Qaytdi',
};

export function deliveryChoices(state: DeliveryState | null): readonly DeliveryState[] {
  switch (state) {
    case null:
      return ['shipped'];
    case 'shipped':
      return ['delivered', 'refused', 'returned'];
    case 'delivered':
    case 'refused':
      return ['returned'];
    case 'returned':
      return [];
  }
}

export const deliveryNeedsReason = (state: DeliveryState) => state === 'refused' || state === 'returned';
