import { z } from 'zod';

const words = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .or(z.literal('').transform(() => undefined));

/** The order window: on the card, on the board and in "Vazifalar" (change_stage and close_task take the same). */
export const orderSchema = z.object({
  address: words(300),
  delivery_date: z.iso
    .date()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  note: words(1000),
  items: z
    .array(
      z.object({
        product_id: z.uuid(),
        qty: z.coerce.number().int().min(1).max(100),
        // The price of the whole line, typed by hand (4.6); the total is their sum (change_stage).
        price: z.coerce.number().int().positive('Narxini yozing').max(10_000_000_000),
      }),
    )
    .min(1, 'Avval mahsulot tanlang'),
});
export type OrderInput = z.input<typeof orderSchema>;
