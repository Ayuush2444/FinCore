import { describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from '../src/app.js'
import { amount } from '../src/contracts.js'
import { signature, verifyEvent } from '../src/payments.js'
import { randomUUID } from 'node:crypto'

describe('public API and fixed precision', () => {
  it('reports health and correlates errors', async () => {
    expect((await request(app).get('/api/v1/health')).body.data.status).toBe('ok')
    const denied = await request(app).get('/api/v1/wallets')
    expect(denied.status).toBe(401)
    expect(denied.body.error.requestId).toBe(denied.headers['x-request-id'])
  })
  it('rejects malformed, negative and zero amounts', () => {
    for (const value of [0.1, '0.00', '-1.00', '0.001', '1e5']) expect(amount.safeParse(value).success).toBe(false)
    expect(amount.parse('0.01')).toBe('0.01')
  })
  it('validates signed webhook data and freshness', () => {
    process.env.WEBHOOK_SECRET = 'test-only'
    const event={id:randomUUID(),intent:randomUUID(),amount:'1.00',outcome:'failed'}
    const body=Buffer.from(JSON.stringify(event))
    const timestamp=String(Math.floor(Date.now()/1000))
    expect(verifyEvent(body,timestamp+'.'+signature(body,timestamp))).toEqual(event)
    expect(()=>verifyEvent(Buffer.from('{}'),timestamp+'.'+signature(body,timestamp))).toThrow('invalid_webhook_signature')
    const old=String(Number(timestamp)-600)
    expect(()=>verifyEvent(body,old+'.'+signature(body,old))).toThrow('invalid_webhook_signature')
  })
})

