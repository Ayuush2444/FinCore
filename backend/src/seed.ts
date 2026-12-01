import { db, transaction } from './db.js'
import { passwordHash } from './auth.js'
import { post } from './ledger.js'

try {
  await transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(829304353)')
    const wallets = []
    const { rows: [clearing] } = await client.query(`INSERT INTO wallets(label)
      VALUES ('Simulator clearing') ON CONFLICT (label) WHERE owner_id IS NULL DO UPDATE
      SET label=EXCLUDED.label RETURNING id`)
    for (const role of ['customer', 'recipient', 'support', 'operations', 'finance', 'platform']) {
      const { rows: [user] } = await client.query(`INSERT INTO users(email,password_hash,role)
        VALUES ($1,$2,$3) ON CONFLICT(email) DO UPDATE SET email=EXCLUDED.email RETURNING id`,
        [role + '@fincore.test', passwordHash('Local-FinCore-2026!'), role === 'recipient' ? 'customer' : role])
      await client.query(`INSERT INTO customer_profiles VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [user.id, role[0].toUpperCase() + role.slice(1)])
      if (role !== 'customer' && role !== 'recipient') continue
      const { rows: [wallet] } = await client.query(`INSERT INTO wallets(owner_id,label) VALUES ($1,'Primary wallet')
        ON CONFLICT DO NOTHING RETURNING id`, [user.id])
      if (wallet) await post(client, 'seed', clearing.id, wallet.id, role === 'customer' ? '5000.00' : '2000.00')
      const { rows: [primary] } = await client.query(
        "SELECT id FROM wallets WHERE owner_id=$1 AND label='Primary wallet'", [user.id])
      wallets.push({owner: user.id, wallet: primary.id})
    }
    await client.query(`INSERT INTO beneficiaries(owner_id,destination_id,label)
      VALUES ($1,$2,'Demo recipient') ON CONFLICT DO NOTHING`, [wallets[0].owner, wallets[1].wallet])
  })
  console.log('Synthetic profiles and wallets seeded')
} finally { await db.end() }

