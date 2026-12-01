import type { PoolClient } from 'pg'
import { createHash } from 'node:crypto'
import { Failure, transaction } from './db.js'

export async function audit(client: PoolClient, actor: string | null, action: string,
  resource: string, request: string) {
  await client.query('INSERT INTO audit_logs(actor_id,action,resource,request_id) VALUES ($1,$2,$3,$4)',
    [actor, action, resource, request])
}

export const balances = `SELECT w.*,
  COALESCE((SELECT sum(CASE side WHEN 'credit' THEN amount ELSE -amount END)
    FROM ledger_entries WHERE wallet_id=w.id),0)::numeric(18,2)::text AS balance,
  COALESCE((SELECT sum(amount) FROM holds WHERE wallet_id=w.id AND state='active'),0)
    ::numeric(18,2)::text AS held
  FROM wallets w`

export async function lockWallets(client: PoolClient, ...ids: string[]) {
  const locked = await client.query('SELECT * FROM wallets WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE', [ids])
  if (locked.rowCount !== new Set(ids).size) throw new Failure(404, 'wallet_not_found')
  if (locked.rows.some(wallet => wallet.frozen)) throw new Failure(409, 'wallet_frozen')
  return locked.rows
}

export async function assertFunds(client: PoolClient, wallet: string, amount: string) {
  const result = await client.query(`SELECT balance::numeric - held::numeric >= $2::numeric AS sufficient
    FROM (${balances} WHERE w.id=$1) AS balance_view`, [wallet, amount])
  if (!result.rows[0]?.sufficient) throw new Failure(409, 'insufficient_funds')
}

export async function post(client: PoolClient, kind: string, source: string, destination: string,
  amount: string) {
  const { rows: [journal] } = await client.query(
    'INSERT INTO ledger_transactions(kind) VALUES ($1) RETURNING id', [kind])
  await client.query(`INSERT INTO ledger_entries(journal_id,wallet_id,side,amount)
    VALUES ($1,$2,'debit',$4),($1,$3,'credit',$4)`, [journal.id, source, destination, amount])
  return journal.id as string
}

export async function once<T>(actor: string, operation: string, key: string, input: unknown,
  run: (client: PoolClient) => Promise<T>): Promise<T> {
  const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex')
  return transaction(async client => {
    await client.query(`INSERT INTO idempotency_keys(actor_id,operation,key,fingerprint)
      VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [actor, operation, key, fingerprint])
    const { rows: [row] } = await client.query(`SELECT fingerprint,response FROM idempotency_keys
      WHERE actor_id=$1 AND operation=$2 AND key=$3 FOR UPDATE`, [actor, operation, key])
    if (row.fingerprint !== fingerprint) throw new Failure(409, 'idempotency_conflict')
    if (row.response !== null) return row.response as T
    const result = await run(client)
    await client.query(`UPDATE idempotency_keys SET response=$4 WHERE actor_id=$1 AND operation=$2 AND key=$3`,
      [actor, operation, key, JSON.stringify(result)])
    return result
  })
}

export async function transfer(actor: string, input: {source: string, beneficiary: string, amount: string},
  key: string, request: string) {
  return once(actor, 'transfer', key, input, async client => {
    const { rows: [beneficiary] } = await client.query(
      'SELECT destination_id FROM beneficiaries WHERE owner_id=$1 AND id=$2 FOR SHARE', [actor, input.beneficiary])
    if (!beneficiary) throw new Failure(404, 'beneficiary_not_found')
    const destination = beneficiary.destination_id as string
    if (input.source === destination) throw new Failure(422, 'same_wallet')
    const wallets = await lockWallets(client, input.source, destination)
    if (!wallets.some(wallet => wallet.id === input.source && wallet.owner_id === actor)) {
      throw new Failure(404, 'wallet_not_found')
    }
    await assertFunds(client, input.source, input.amount)
    const journal = await post(client, 'transfer', input.source, destination, input.amount)
    const { rows: [result] } = await client.query(`INSERT INTO transfers
      (owner_id,source_id,destination_id,amount,journal_id) VALUES ($1,$2,$3,$4,$5)
      RETURNING *, 'posted' AS status`, [actor, input.source, destination, input.amount, journal])
    await audit(client, actor, 'transfer.posted', result.id, request)
    await client.query(`INSERT INTO notifications(owner_id,channel,message)
      VALUES ($1,'email',$2),($1,'sms',$2)`, [actor, 'Simulated transfer posted: ' + result.id])
    return result
  })
}

