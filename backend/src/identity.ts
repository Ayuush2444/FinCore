import { Router } from 'express'
import { randomInt } from 'node:crypto'
import { z } from 'zod'
import { db, Failure, transaction } from './db.js'
import { authenticate, issue, passwordHash, rotate, secretHash, verifies } from './auth.js'
import { audit } from './ledger.js'
import { credentials, id, label, password } from './contracts.js'

export const identity = Router()
const dummy = passwordHash('dummy credential for timing')
const codeHash = (code: string) => {
  const secret = process.env.MFA_SECRET
  if (!secret) throw new Failure(503, 'mfa_unconfigured')
  return secretHash(code, secret)
}

identity.post('/register', async (req, res) => {
  const input = credentials.extend({ displayName: label }).parse(req.body)
  const result = await transaction(async client => {
    const { rows: [user] } = await client.query(
      'INSERT INTO users(email,password_hash) VALUES ($1,$2) RETURNING id,email,role',
      [input.email, passwordHash(input.password)])
    await client.query('INSERT INTO customer_profiles VALUES ($1,$2)', [user.id, input.displayName])
    await audit(client, user.id, 'identity.registered', user.id, res.locals.requestId)
    return user
  })
  res.status(201).json({ data: result })
})

identity.post('/login', async (req, res) => {
  const input = credentials.parse(req.body)
  const { rows: [user] } = await db.query('SELECT * FROM users WHERE email=$1', [input.email])
  const correct = verifies(input.password, user?.password_hash ?? dummy)
  if (!correct || !user?.active) {
    await auditPool(user?.id ?? null, 'identity.login_failed', res.locals.requestId)
    throw new Failure(401, 'invalid_credentials')
  }
  const result = await transaction(async client => {
    const code = String(randomInt(100000,1000000))
    const { rows: [challenge] } = await client.query(`INSERT INTO mfa_challenges(user_id,code_hash,expires_at)
      VALUES ($1,$2,now()+interval '5 minutes') RETURNING id`, [user.id, codeHash(code)])
    await audit(client, user.id, 'identity.mfa_started', challenge.id, res.locals.requestId)
    return { challenge: challenge.id, simulatedCode: code }
  })
  res.json({ data: result })
})

async function auditPool(user: string | null, action: string, request: string) {
  await transaction(client => audit(client, user, action, user ?? 'identity', request))
}

identity.post('/mfa', async (req, res) => {
  const { challenge, code } = z.object({ challenge: id, code: z.string().regex(/^\d{6}$/) }).parse(req.body)
  const result = await transaction(async client => {
    const { rows: [row] } = await client.query(`SELECT m.* FROM mfa_challenges m JOIN users u ON u.id=m.user_id
      WHERE m.id=$1 AND m.consumed_at IS NULL AND m.attempts<5 AND m.expires_at>now() AND u.active FOR UPDATE OF m`, [challenge])
    if (!row) return null
    await client.query('UPDATE mfa_challenges SET attempts=attempts+1 WHERE id=$1', [challenge])
    if (row.code_hash !== codeHash(code)) {
      await audit(client, row.user_id, 'identity.mfa_failed', challenge, res.locals.requestId)
      return null
    }
    await client.query('UPDATE mfa_challenges SET consumed_at=now() WHERE id=$1', [challenge])
    await audit(client, row.user_id, 'identity.signed_in', challenge, res.locals.requestId)
    return issue(client, row.user_id)
  })
  if (!result) throw new Failure(401, 'invalid_mfa')
  res.json({ data: result })
})

identity.post('/refresh', async (req, res) => {
  const { refresh } = z.object({ refresh: z.string().length(43) }).parse(req.body)
  res.json({ data: await rotate(refresh, res.locals.requestId) })
})

identity.get('/me', async (req, res) => {
  const { id, email, role } = await authenticate(req.get('authorization'))
  res.json({ data: { id, email, role } })
})

identity.post('/confirm', async (req, res) => {
  const actor = await authenticate(req.get('authorization'))
  const input = z.object({ password }).parse(req.body)
  await transaction(async client => {
    const { rows: [user] } = await client.query('SELECT password_hash FROM users WHERE id=$1', [actor.id])
    if (!verifies(input.password, user.password_hash)) throw new Failure(401, 'invalid_credentials')
    await client.query("UPDATE sessions SET confirmed_until=now()+interval '5 minutes' WHERE id=$1", [actor.session_id])
    await audit(client, actor.id, 'identity.confirmed', actor.session_id, res.locals.requestId)
  })
  res.json({ data: { confirmed: true } })
})

identity.post('/logout', async (req, res) => {
  const actor = await authenticate(req.get('authorization'))
  await transaction(async client => {
    await client.query('UPDATE sessions SET revoked_at=now() WHERE id=$1', [actor.session_id])
    await audit(client, actor.id, 'identity.signed_out', actor.session_id, res.locals.requestId)
  })
  res.status(204).end()
})

