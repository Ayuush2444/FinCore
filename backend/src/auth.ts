import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { PoolClient } from 'pg'
import { Failure, db, transaction } from './db.js'
import { audit } from './ledger.js'

export const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const token = () => randomBytes(32).toString('base64url')
export const secretHash = (value: string, secret: string) =>
  createHmac('sha256', secret).update(value).digest('hex')

export function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + scryptSync(password, salt, 64).toString('hex')
}

export function verifies(password: string, encoded: string) {
  const [salt, digest] = encoded.split(':')
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(digest, 'hex'))
}

export async function authenticate(header?: string) {
  if (!header?.startsWith('Bearer ')) throw new Failure(401, 'unauthenticated')
  const { rows: [user] } = await db.query(`SELECT u.id,u.email,u.role,s.id AS session_id,
    COALESCE(s.confirmed_until > now(),false) AS confirmed
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.access_hash=$1
    AND s.revoked_at IS NULL AND s.access_expires>now() AND s.expires_at>now() AND u.active`,
    [hash(header.slice(7))])
  if (!user) throw new Failure(401, 'unauthenticated')
  return user as {id: string, email: string, role: string, session_id: string, confirmed: boolean}
}

export async function issue(client: PoolClient, user: string, session?: string) {
  const access = token()
  const refresh = token()
  if (session) {
    await client.query(`UPDATE sessions SET access_hash=$2,access_expires=now()+interval '15 minutes'
      WHERE id=$1`, [session, hash(access)])
  } else {
    const { rows: [row] } = await client.query(`INSERT INTO sessions(user_id,access_hash,access_expires,expires_at)
      VALUES ($1,$2,now()+interval '15 minutes',now()+interval '7 days') RETURNING id`, [user, hash(access)])
    session = row.id
  }
  await client.query('INSERT INTO refresh_tokens(token_hash,session_id) VALUES ($1,$2)', [hash(refresh), session])
  return { access, refresh }
}

export async function rotate(refresh: string, requestId: string) {
  const result = await transaction(async client => {
    const { rows: [row] } = await client.query(`SELECT s.id,s.user_id,r.used_at,
      s.revoked_at IS NULL AND s.expires_at > now() AND u.active AS valid
      FROM refresh_tokens r JOIN sessions s ON s.id=r.session_id JOIN users u ON u.id=s.user_id
      WHERE r.token_hash=$1 FOR UPDATE OF s,r`, [hash(refresh)])
    if (!row?.valid) return null
    if (row.used_at) {
      await client.query('UPDATE sessions SET revoked_at=now() WHERE id=$1', [row.id])
      await audit(client, row.user_id, 'session.refresh_reuse', row.id, requestId)
      return null
    }
    await client.query('UPDATE refresh_tokens SET used_at=now() WHERE token_hash=$1', [hash(refresh)])
    return issue(client, row.user_id, row.id)
  })
  if (!result) throw new Failure(401, 'invalid_refresh')
  return result
}

