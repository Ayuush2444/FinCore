import { createHmac, timingSafeEqual } from 'node:crypto'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { Failure, transaction } from './db.js'
import { hash } from './auth.js'
import { paymentEvent, paymentInput } from './contracts.js'
import { assertFunds, audit, lockWallets, once, post } from './ledger.js'

export function signature(body: Buffer, timestamp: string) {
  const secret = process.env.WEBHOOK_SECRET
  if (!secret) throw new Failure(503, 'simulator_unconfigured')
  return createHmac('sha256', secret).update(timestamp + '.').update(body).digest('hex')
}

export function verifyEvent(body: Buffer, header: string) {
  const match = /^(\d{10})\.([a-f0-9]{64})$/.exec(header)
  if (!match || Math.abs(Date.now() / 1000 - Number(match[1])) > 300 ||
      !timingSafeEqual(Buffer.from(match[2]), Buffer.from(signature(body, match[1])))) {
    throw new Failure(401, 'invalid_webhook_signature')
  }
  try { return paymentEvent.parse(JSON.parse(body.toString('utf8'))) }
  catch { throw new Failure(422, 'invalid_provider_event') }
}

async function clearing(client: PoolClient) {
  const { rows: [wallet] } = await client.query("SELECT id FROM wallets WHERE owner_id IS NULL AND label='Simulator clearing'")
  if (!wallet) throw new Failure(503, 'simulator_unconfigured')
  return wallet.id as string
}

export async function createPayment(actor: string, input: z.infer<typeof paymentInput>, key: string, request: string) {
  return once(actor, 'payment', key, input, async client => {
    const [wallet] = await lockWallets(client, input.wallet)
    if (wallet.owner_id !== actor) throw new Failure(404, 'wallet_not_found')
    await assertFunds(client, input.wallet, input.amount)
    const { rows: [hold] } = await client.query(`INSERT INTO holds(wallet_id,amount,state)
      VALUES($1,$2,'active') RETURNING id`, [input.wallet, input.amount])
    const { rows: [intent] } = await client.query(`INSERT INTO payment_intents(wallet_id,hold_id,amount)
      VALUES($1,$2,$3) RETURNING id,wallet_id,amount,state,created_at`, [input.wallet, hold.id, input.amount])
    await audit(client, actor, 'payment.pending', intent.id, request)
    return intent
  })
}

export async function applyEvent(event: z.infer<typeof paymentEvent>, request: string) {
  return transaction(async client => {
    const { rows: [intent] } = await client.query('SELECT * FROM payment_intents WHERE id=$1 FOR UPDATE', [event.intent])
    if (!intent) throw new Failure(404, 'payment_not_found')
    const fingerprint = hash(JSON.stringify(event))
    const insert = await client.query(`INSERT INTO provider_events(id,intent_id,amount,outcome,payload_hash)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, [event.id, event.intent, event.amount, event.outcome, fingerprint])
    if (!insert.rowCount) {
      const { rows: [existing] } = await client.query('SELECT payload_hash FROM provider_events WHERE id=$1', [event.id])
      if (existing.payload_hash !== fingerprint) throw new Failure(409, 'provider_event_conflict')
      return { duplicate: true, state: intent.state }
    }
    if (intent.state !== 'pending' || intent.amount !== event.amount) {
      await audit(client, null, 'payment.unmatched', event.id, request)
      return { duplicate: false, state: intent.state, matched: false }
    }
    const success = event.outcome === 'succeeded'
    let journal = null
    if (success) {
      const account = await clearing(client)
      await lockWallets(client, intent.wallet_id, account)
      journal = await post(client, 'payment', intent.wallet_id, account, event.amount)
    } else {
      await client.query('SELECT id FROM wallets WHERE id=$1 FOR UPDATE', [intent.wallet_id])
    }
    await client.query('UPDATE holds SET state=$2 WHERE id=$1', [intent.hold_id, success ? 'captured' : 'released'])
    await client.query('UPDATE payment_intents SET state=$2,journal_id=$3 WHERE id=$1', [intent.id, event.outcome, journal])
    await client.query('INSERT INTO settlements(intent_id,provider_event_id,state) VALUES ($1,$2,$3)',
      [intent.id, event.id, success ? 'settled' : 'failed'])
    await audit(client, null, 'payment.' + event.outcome, intent.id, request)
    return { duplicate: false, state: event.outcome, matched: true }
  })
}

export async function refund(actor: string, intentId: string, key: string, request: string) {
  return once(actor, 'refund', key, intentId, async client => {
    const { rows: [intent] } = await client.query('SELECT * FROM payment_intents WHERE id=$1 FOR UPDATE', [intentId])
    if (!intent) throw new Failure(404, 'payment_not_found')
    if (intent.state !== 'succeeded') throw new Failure(409, 'not_refundable')
    const account = await clearing(client)
    await lockWallets(client, intent.wallet_id, account)
    const journal = await post(client, 'refund', account, intent.wallet_id, intent.amount)
    const { rows: [result] } = await client.query(
      'INSERT INTO refunds(intent_id,journal_id) VALUES ($1,$2) RETURNING *', [intentId, journal])
    await client.query("UPDATE payment_intents SET state='refunded' WHERE id=$1", [intentId])
    await client.query("UPDATE correction_requests SET state='approved' WHERE intent_id=$1 AND state='pending'", [intentId])
    await audit(client, actor, 'refund.posted', result.id, request)
    return result
  })
}

export async function reverse(actor: string, transferId: string, key: string, request: string) {
  return once(actor, 'reversal', key, transferId, async client => {
    const { rows: [transfer] } = await client.query('SELECT * FROM transfers WHERE id=$1 FOR UPDATE', [transferId])
    if (!transfer) throw new Failure(404, 'transfer_not_found')
    const previous = await client.query('SELECT id FROM reversals WHERE transfer_id=$1', [transferId])
    if (previous.rowCount) throw new Failure(409, 'already_reversed')
    await lockWallets(client, transfer.source_id, transfer.destination_id)
    await assertFunds(client, transfer.destination_id, transfer.amount)
    const journal = await post(client, 'reversal', transfer.destination_id, transfer.source_id, transfer.amount)
    const { rows: [result] } = await client.query(
      'INSERT INTO reversals(transfer_id,journal_id) VALUES ($1,$2) RETURNING *', [transferId, journal])
    await client.query("UPDATE correction_requests SET state='approved' WHERE transfer_id=$1 AND state='pending'", [transferId])
    await audit(client, actor, 'reversal.posted', result.id, request)
    return result
  })
}

