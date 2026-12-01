import { z } from 'zod';

export const bookingIdParams = z.object({
  id: z.string().trim().min(1).max(64),
});

export const createOrderBody = z
  .object({
    purpose: z.enum(['advance', 'balance']).default('balance'),
    methodHint: z.enum(['upi', 'card', 'netbanking', 'wallet']).optional(),
  })
  .default({});

export const verifyPaymentBody = z.object({
  providerOrderId: z.string().trim().min(1).max(120),
  providerPaymentId: z.string().trim().min(1).max(120),
  signature: z.string().trim().min(1).max(256),
  methodLabel: z.string().trim().max(80).optional(),
});
