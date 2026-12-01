import { z } from 'zod'
export const id = z.string().uuid()
export const label = z.string().trim().min(1).max(100)
export const amount = z.string().regex(/^(0|[1-9]\d{0,11})\.\d{2}$/).refine(value => value !== '0.00')
export const password = z.string().min(12).max(128)
export const credentials = z.object({ email: z.string().email().max(254).transform(value => value.toLowerCase()), password })
export const paymentEvent = z.object({ id, intent: id, amount, outcome: z.enum(['succeeded', 'failed']) }).strict()
export const paymentInput = z.object({ wallet: id, amount })
export const transferInput = z.object({ source: id, beneficiary: id, amount })
export const page = z.object({ limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100000).default(0) })

