import express, { type Request, type Response, type NextFunction } from 'express'
import helmet from 'helmet'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { z, ZodError } from 'zod'
import { authenticate } from './auth.js'
import { id, label, page, paymentEvent, paymentInput, transferInput } from './contracts.js'
import { db, Failure, transaction } from './db.js'
import { identity } from './identity.js'
import { audit, balances, transfer } from './ledger.js'
import { applyEvent, createPayment, refund, reverse, signature, verifyEvent } from './payments.js'
import { openapi } from './openapi.js'
import { correctionRequests } from './corrections.js'

export const app = express()
app.disable('x-powered-by')
app.use(helmet())
let requestCount = 0
app.use((req, res, next) => {
  requestCount++
  const requestId = randomUUID()
  const start = performance.now()
  res.locals.requestId = requestId
  res.set('X-Request-Id', requestId).set('Cache-Control', 'no-store')
  res.on('finish', () => console.log(JSON.stringify({requestId, method: req.method,
    status: res.statusCode, ms: Math.round(performance.now() - start)})))
  next()
})

const api = express.Router()
app.use('/api/v1', api)
api.post('/payments/webhook', express.raw({type: 'application/json', limit: '16kb'}), async (req, res) => {
  if (!Buffer.isBuffer(req.body)) throw new Failure(415, 'expected_json')
  res.json({data: await applyEvent(verifyEvent(req.body, req.get('x-fincore-signature') ?? ''), res.locals.requestId)})
})
api.use(express.json({limit: '32kb'}))
api.use('/auth', identity)
api.use('/correction-requests', correctionRequests)
api.get('/openapi.json', (_req, res) => res.json(openapi))
const swaggerAssets = dirname(createRequire(import.meta.url).resolve('swagger-ui-dist'))
api.get('/docs/:asset', (req, res) => {
  const asset = req.params.asset
  if (!['swagger-ui.css','swagger-ui-bundle.js','swagger-ui-standalone-preset.js'].includes(asset)) {
    throw new Failure(404, 'resource_not_found')
  }
  res.sendFile(asset, { root: swaggerAssets })
})
api.get('/docs-init.js', (_req, res) => res.type('application/javascript').send(
  'SwaggerUIBundle({url:"/api/v1/openapi.json",dom_id:"#swagger-ui",presets:[SwaggerUIBundle.presets.apis,SwaggerUIStandalonePreset],layout:"StandaloneLayout",validatorUrl:null})'))
api.get('/docs', (_req, res) => res.type('html').send(
  '<!doctype html><html lang="en"><meta charset="utf-8"><title>FinCore API</title><link rel="stylesheet" href="/api/v1/docs/swagger-ui.css"><div id="swagger-ui"></div><script src="/api/v1/docs/swagger-ui-bundle.js"></script><script src="/api/v1/docs/swagger-ui-standalone-preset.js"></script><script src="/api/v1/docs-init.js"></script></html>'))
api.get('/metrics', (_req, res) => res.type('text/plain').send(
  '# TYPE fincore_http_requests_total counter\nfincore_http_requests_total ' + requestCount + '\n'))
api.get('/health', (_req, res) => res.json({data: {status: 'ok'}}))
api.get('/ready', async (_req, res) => {
  try { await db.query('SELECT 1') } catch { throw new Failure(503, 'database_unavailable') }
  res.json({data: {status: 'ready'}})
})

async function actor(req: Request, roles?: string[], confirmed = false) {
  const user = await authenticate(req.get('authorization'))
  if (roles && !roles.includes(user.role)) throw new Failure(403, 'forbidden')
  if (confirmed && !user.confirmed) throw new Failure(403, 'reauthentication_required')
  return user
}

const staff = ['support','operations','finance','platform']
const key = (req: Request) => z.string().min(8).max(100).parse(req.get('Idempotency-Key'))
const param = (req: Request) => id.parse(req.params.id)
const send = (res: Response, data: unknown, status = 200) => res.status(status).json({data})
function found<T>(row: T | undefined) {
  if (!row) throw new Failure(404, 'resource_not_found')
  return row
}

api.get('/profile', async (req, res) => {
  const user = await actor(req)
  send(res, found((await db.query('SELECT display_name FROM customer_profiles WHERE user_id=$1', [user.id])).rows[0]))
})
api.patch('/profile', async (req, res) => {
  const user = await actor(req)
  const { displayName } = z.object({displayName: label}).parse(req.body)
  send(res, await transaction(async client => {
    const { rows: [row] } = await client.query(`INSERT INTO customer_profiles VALUES($1,$2)
      ON CONFLICT(user_id) DO UPDATE SET display_name=EXCLUDED.display_name RETURNING display_name`, [user.id, displayName])
    await audit(client, user.id, 'profile.updated', user.id, res.locals.requestId)
    return row
  }))
})

const walletView = `SELECT b.*, (balance::numeric-held::numeric)::numeric(18,2)::text AS available
  FROM (${balances}) b`
api.get('/wallet-summary', async (req, res) => {
  const user = await actor(req, ['customer'])
  const { rows: [summary] } = await db.query(`SELECT
    COALESCE(sum(balance::numeric),0)::numeric(22,2) AS balance,
    COALESCE(sum(held::numeric),0)::numeric(22,2) AS held,
    COALESCE(sum(available::numeric),0)::numeric(22,2) AS available,
    COALESCE((SELECT sum(t.amount) FROM transfers t LEFT JOIN reversals r ON r.transfer_id=t.id
      WHERE t.owner_id=$1 AND r.id IS NULL AND t.created_at >= date_trunc('month', now(), 'UTC')),0)
      ::numeric(22,2) AS month_transfers
    FROM (${walletView}) w WHERE owner_id=$1`, [user.id])
  send(res, summary)
})
api.get('/wallets', async (req, res) => {
  const user = await actor(req, ['customer'])
  const {limit, offset} = page.parse(req.query)
  send(res, (await db.query(walletView + ' WHERE owner_id=$1 ORDER BY label,id LIMIT $2 OFFSET $3',
    [user.id, limit, offset])).rows)
})
api.get('/wallets/:id', async (req, res) => {
  const user = await actor(req, ['customer'])
  send(res, found((await db.query(walletView + ' WHERE owner_id=$1 AND id=$2', [user.id, param(req)])).rows[0]))
})
api.post('/wallets', async (req, res) => {
  const user = await actor(req, ['customer'])
  const input = z.object({label}).parse(req.body)
  send(res, await transaction(async client => {
    const {rows: [wallet]} = await client.query('INSERT INTO wallets(owner_id,label) VALUES ($1,$2) RETURNING *',
      [user.id, input.label])
    await audit(client, user.id, 'wallet.created', wallet.id, res.locals.requestId)
    return wallet
  }), 201)
})
api.get('/beneficiaries', async (req, res) => {
  const user = await actor(req, ['customer'])
  const {limit, offset} = page.parse(req.query)
  send(res, (await db.query(`SELECT id,label,destination_id FROM beneficiaries WHERE owner_id=$1
    ORDER BY label,id LIMIT $2 OFFSET $3`, [user.id, limit, offset])).rows)
})
api.post('/beneficiaries', async (req, res) => {
  const user = await actor(req, ['customer'])
  const input = z.object({label,destination: id}).parse(req.body)
  send(res, await transaction(async client => {
    const {rows: [row]} = await client.query(`INSERT INTO beneficiaries(owner_id,destination_id,label)
      SELECT $1,id,$3 FROM wallets WHERE id=$2 AND owner_id IS NOT NULL RETURNING *`, [user.id, input.destination, input.label])
    found(row)
    await audit(client, user.id, 'beneficiary.created', row.id, res.locals.requestId)
    return row
  }), 201)
})
api.patch('/beneficiaries/:id', async (req, res) => {
  const user = await actor(req, ['customer'])
  const input = z.object({label}).parse(req.body)
  send(res, await transaction(async client => {
    const {rows: [row]} = await client.query('UPDATE beneficiaries SET label=$3 WHERE id=$1 AND owner_id=$2 RETURNING *',
      [param(req), user.id, input.label])
    found(row)
    await audit(client, user.id, 'beneficiary.updated', row.id, res.locals.requestId)
    return row
  }))
})
api.delete('/beneficiaries/:id', async (req, res) => {
  const user = await actor(req, ['customer'])
  await transaction(async client => {
    const {rows: [row]} = await client.query('DELETE FROM beneficiaries WHERE id=$1 AND owner_id=$2 RETURNING id',
      [param(req), user.id])
    found(row)
    await audit(client, user.id, 'beneficiary.deleted', row.id, res.locals.requestId)
  })
  res.status(204).end()
})
const transferRows = `SELECT t.*, CASE WHEN r.id IS NULL THEN 'posted' ELSE 'reversed' END AS status
  FROM transfers t LEFT JOIN reversals r ON r.transfer_id=t.id`
api.get('/transfers', async (req, res) => {
  const user = await actor(req, ['customer'])
  const {limit, offset, status} = page.extend({status: z.enum(['posted','reversed']).optional()}).parse(req.query)
  send(res, (await db.query(`SELECT t.* FROM (${transferRows}) t JOIN wallets w ON w.id=t.destination_id
    WHERE (t.owner_id=$1 OR w.owner_id=$1) AND ($4::text IS NULL OR t.status=$4)
    ORDER BY t.created_at DESC,t.id LIMIT $2 OFFSET $3`,
    [user.id, limit, offset, status ?? null])).rows)
})
api.get('/transfers/:id', async (req, res) => {
  const user = await actor(req)
  const scoped = user.role === 'customer'
  if (!scoped && !staff.includes(user.role)) throw new Failure(403, 'forbidden')
  send(res, found((await db.query(`SELECT t.* FROM (${transferRows}) t JOIN wallets w ON w.id=t.destination_id
    WHERE t.id=$1 AND (NOT $3::boolean OR t.owner_id=$2 OR w.owner_id=$2)`, [param(req), user.id, scoped])).rows[0]))
})
api.post('/transfers', async (req, res) => {
  const user = await actor(req, ['customer'], true)
  send(res, await transfer(user.id, transferInput.parse(req.body), key(req), res.locals.requestId), 201)
})
api.get('/payments', async (req,res) => {
  const user = await actor(req, ['customer'])
  const {limit,offset} = page.parse(req.query)
  send(res,(await db.query(`SELECT p.* FROM payment_intents p JOIN wallets w ON w.id=p.wallet_id
    WHERE w.owner_id=$1 ORDER BY p.created_at DESC,p.id LIMIT $2 OFFSET $3`,[user.id,limit,offset])).rows)
})
api.post('/payments', async (req,res) => {
  const user = await actor(req, ['customer'], true)
  send(res,await createPayment(user.id,paymentInput.parse(req.body),key(req),res.locals.requestId),201)
})
api.get('/payments/:id', async(req,res) => {
  const user = await actor(req)
  send(res,found((await db.query(`SELECT p.* FROM payment_intents p JOIN wallets w ON w.id=p.wallet_id
    WHERE p.id=$1 AND (w.owner_id=$2 OR $3::boolean)`,[param(req),user.id,staff.includes(user.role)])).rows[0]))
})
api.post('/simulator/events', async(req,res) => {
  await actor(req,['operations','finance'],true)
  const event = paymentEvent.parse(req.body)
  const timestamp = String(Math.floor(Date.now()/1000))
  const body = Buffer.from(JSON.stringify(event))
  const header = timestamp+'.'+signature(body,timestamp)
  send(res,await applyEvent(verifyEvent(body,header),res.locals.requestId))
})
api.post('/payments/:id/refund', async(req,res) => {
  const user = await actor(req,['finance'],true)
  send(res,await refund(user.id,param(req),key(req),res.locals.requestId),201)
})
api.post('/transfers/:id/reversal', async(req,res) => {
  const user = await actor(req,['finance'],true)
  send(res,await reverse(user.id,param(req),key(req),res.locals.requestId),201)
})
for (const collection of ['refunds','reversals']) {
  api.get('/'+collection+'/:id', async(req,res) => {
    await actor(req,['finance'])
    send(res,found((await db.query('SELECT * FROM '+collection+' WHERE id=$1',[param(req)])).rows[0]))
  })
}
api.post('/disputes', async(req,res) => {
  const user = await actor(req,['customer'])
  const input = z.object({transfer: id,reason:z.string().trim().min(5).max(500)}).parse(req.body)
  send(res,await transaction(async client => {
    const {rows:[row]} = await client.query(`INSERT INTO disputes(transfer_id,owner_id,reason)
      SELECT t.id,$2,$3 FROM transfers t JOIN wallets w ON w.id=t.destination_id
      WHERE t.id=$1 AND (t.owner_id=$2 OR w.owner_id=$2) RETURNING *`,[input.transfer,user.id,input.reason])
    found(row)
    await client.query("INSERT INTO dispute_events(dispute_id,actor_id,state) VALUES ($1,$2,'open')",[row.id,user.id])
    await audit(client,user.id,'dispute.opened',row.id,res.locals.requestId)
    return row
  }),201)
})
api.get('/disputes', async(req,res) => {
  const user = await actor(req)
  const {limit,offset} = page.parse(req.query)
  send(res,(await db.query(`SELECT * FROM disputes WHERE owner_id=$1 OR $2::boolean
    ORDER BY created_at DESC,id LIMIT $3 OFFSET $4`,[user.id,staff.includes(user.role),limit,offset])).rows)
})
api.get('/disputes/:id', async(req,res) => {
  const user = await actor(req)
  send(res,found((await db.query(`SELECT * FROM disputes WHERE id=$1 AND (owner_id=$2 OR $3::boolean)`,
    [param(req),user.id,staff.includes(user.role)])).rows[0]))
})
api.patch('/disputes/:id',async(req,res) => {
  const user = await actor(req,['support','operations'])
  const input = z.object({state:z.enum(['investigating','resolved'])}).parse(req.body)
  send(res,await transaction(async client => {
    const {rows:[row]} = await client.query(`UPDATE disputes SET state=$2 WHERE id=$1 AND
      (($2='investigating' AND state='open') OR ($2='resolved' AND state='investigating')) RETURNING *`,
      [param(req),input.state])
    if (!row) throw new Failure(409,'invalid_dispute_transition')
    await client.query('INSERT INTO dispute_events(dispute_id,actor_id,state) VALUES($1,$2,$3)',[row.id,user.id,row.state])
    await audit(client,user.id,'dispute.'+row.state,row.id,res.locals.requestId)
    return row
  }))
})
api.get('/wallets/:id/statement',async(req,res) => {
  const user = await actor(req,['customer'])
  const wallet = param(req)
  const {format,limit,offset} = page.extend({format:z.enum(['csv','json']).default('json')}).parse(req.query)
  found((await db.query('SELECT id FROM wallets WHERE id=$1 AND owner_id=$2',[wallet,user.id])).rows[0])
  const {rows} = await db.query(`SELECT j.id,j.kind,to_char(j.created_at AT TIME ZONE 'UTC',
    'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS date,e.side,e.amount FROM ledger_entries e
    JOIN ledger_transactions j ON j.id=e.journal_id WHERE e.wallet_id=$1 ORDER BY j.created_at DESC,j.id
    LIMIT $2 OFFSET $3`,[wallet,limit,offset])
  if (format==='csv') {
    res.type('text/csv').attachment('fincore-simulated-statement.csv')
      .send('id,kind,date,side,amount\n'+rows.map(row=>[row.id,row.kind,row.date,row.side,row.amount].join(',')).join('\n'))
    return
  }
  send(res,rows)
})
api.get('/notifications',async(req,res) => {
  const user = await actor(req)
  const {limit,offset} = page.parse(req.query)
  send(res,(await db.query('SELECT * FROM notifications WHERE owner_id=$1 ORDER BY id DESC LIMIT $2 OFFSET $3',
    [user.id,limit,offset])).rows)
})
const operationalCollections = {
  'risk-alerts': ['risk_alerts','created_at DESC, transfer_id'],
  settlements: ['settlements','id'],
  reconciliation: ['reconciliation_runs','created_at DESC,id'],
} as const
for (const [path,[table,order]] of Object.entries(operationalCollections)) {
  api.get('/operations/'+path,async(req,res) => {
    await actor(req,['operations','finance'])
    const {limit,offset}=page.parse(req.query)
    send(res,(await db.query(`SELECT * FROM ${table} ORDER BY ${order} LIMIT $1 OFFSET $2`,[limit,offset])).rows)
  })
}
api.get('/operations/reconciliation/:id',async(req,res) => {
  await actor(req,['operations','finance'])
  const {limit,offset}=page.parse(req.query)
  send(res,(await db.query('SELECT * FROM reconciliation_items WHERE run_id=$1 ORDER BY event_id LIMIT $2 OFFSET $3',
    [param(req),limit,offset])).rows)
})
api.post('/operations/reconciliation',async(req,res) => {
  const user = await actor(req,['operations','finance'],true)
  send(res,await transaction(async client => {
    const {rows:[run]}=await client.query('INSERT INTO reconciliation_runs DEFAULT VALUES RETURNING id')
    const items=await client.query(`INSERT INTO reconciliation_items(run_id,event_id,variance,matched)
      SELECT $1,e.id,e.amount-p.amount,e.amount=p.amount AND s.provider_event_id IS NOT NULL
      FROM provider_events e JOIN payment_intents p ON p.id=e.intent_id
      LEFT JOIN settlements s ON s.provider_event_id=e.id`,[run.id])
    await audit(client,user.id,'reconciliation.completed',run.id,res.locals.requestId)
    return {id:run.id,items:items.rowCount}
  }),201)
})
api.get('/operations/report',async(req,res) => {
  await actor(req,['operations','finance'])
  send(res,(await db.query(`SELECT
    (SELECT COALESCE(sum(amount),0) FROM transfers) AS transfer_volume,
    (SELECT count(*) FROM payment_intents WHERE state='pending') AS pending_payments,
    (SELECT count(*) FROM settlements WHERE state='failed') AS failed_settlements,
    (SELECT count(*) FROM disputes WHERE state<>'resolved') AS open_disputes,
    (SELECT count(*) FROM risk_alerts) AS risk_alerts,
    (SELECT COALESCE(sum(amount),0) FROM ledger_entries WHERE side='debit') AS debit_total,
    (SELECT COALESCE(sum(amount),0) FROM ledger_entries WHERE side='credit') AS credit_total`)).rows[0])
})
api.get('/admin/users',async(req,res) => {
  await actor(req,['platform'])
  const {limit,offset}=page.parse(req.query)
  send(res,(await db.query('SELECT id,email,role,active FROM users ORDER BY email LIMIT $1 OFFSET $2',[limit,offset])).rows)
})
api.patch('/admin/users/:id',async(req,res) => {
  const user=await actor(req,['platform'],true)
  const target=param(req)
  if (target===user.id) throw new Failure(409,'cannot_modify_own_access')
  const input=z.object({active:z.boolean(),role:z.enum(['customer','support','operations','finance','platform'])}).parse(req.body)
  send(res,await transaction(async client=>{
    const {rows:[row]}=await client.query('UPDATE users SET active=$2,role=$3 WHERE id=$1 RETURNING id,email,role,active',
      [target,input.active,input.role])
    found(row)
    await client.query('UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',[target])
    await audit(client,user.id,'admin.access_modified',target,res.locals.requestId)
    return row
  }))
})
api.get('/admin/audit',async(req,res)=>{
  await actor(req,['operations','finance','platform'])
  const {limit,offset}=page.parse(req.query)
  send(res,(await db.query('SELECT * FROM audit_logs ORDER BY id DESC LIMIT $1 OFFSET $2',[limit,offset])).rows)
})
api.get('/admin/job-failures',async(req,res)=>{
  await actor(req,['platform'])
  const {limit,offset}=page.parse(req.query)
  send(res,(await db.query('SELECT * FROM background_job_failures ORDER BY failed_at DESC,job_id LIMIT $1 OFFSET $2',[limit,offset])).rows)
})

app.use((_req,res,next)=>next(new Failure(404,'route_not_found')))
app.use((error: unknown,_req: Request,res: Response,_next: NextFunction) => {
  const driver = error as {code?:string,status?:number}
  const failure = error instanceof Failure ? error : error instanceof ZodError ? new Failure(422,'invalid_input')
    : driver.code==='23505' ? new Failure(409,'already_exists')
    : driver.status===400 ? new Failure(400,'malformed_json')
    : driver.status===413 ? new Failure(413,'payload_too_large')
    : new Failure(500,'internal_error')
  if (failure.status===500) console.error(JSON.stringify({requestId:res.locals.requestId,code:driver.code ?? 'unclassified'}))
  res.status(failure.status).json({error:{code:failure.code,requestId:res.locals.requestId}})
})

