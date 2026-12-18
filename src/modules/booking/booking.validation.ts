import { z } from 'zod';

export const bookingLookup = z.object({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
});

export type BookingLookup = z.infer<typeof bookingLookup>;
