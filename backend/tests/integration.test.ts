import { afterAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { randomUUID } from 'node:crypto'
import { app } from '../src/app.js'
import { db, transaction } from '../src/db.js'
import { post } from '../src/ledger.js'
import { signature } from '../src/payments.js'
import { hash } from '../src/auth.js'

const api=request(app)
const password='Local-FinCore-2026!'
process.env.WEBHOOK_SECRET='test-only'
process.env.MFA_SECRET='test-only'
async function login(role:string) {
  const login=await api.post('/api/v1/auth/login').send({email:role+'@fincore.test',password})
  expect(login.status).toBe(200)
  const result=await api.post('/api/v1/auth/mfa').send({challenge:login.body.data.challenge,code:login.body.data.simulatedCode})
  expect(result.status).toBe(200)
  const tokens=result.body.data as {access:string,refresh:string}
  const auth='Bearer '+tokens.access
  expect((await api.post('/api/v1/auth/confirm').set('Authorization',auth).send({password})).status).toBe(200)
  return {auth,...tokens}
}

describe.runIf(process.env.FINCORE_DB_TEST==='1')('PostgreSQL financial flows',()=>{
  afterAll(()=>db.end())

  it('scopes data and revokes rotated sessions on refresh reuse',async()=>{
    const user=await login('customer')
    const recipient=await login('recipient')
    const wallet=(await api.get('/api/v1/wallets').set('Authorization',recipient.auth)).body.data[0]
    expect((await api.get('/api/v1/wallets/'+wallet.id).set('Authorization',user.auth)).status).toBe(404)
    expect((await api.get('/api/v1/admin/users').set('Authorization',user.auth)).status).toBe(403)
    const rotation=await api.post('/api/v1/auth/refresh').send({refresh:user.refresh})
    expect(rotation.status).toBe(200)
    expect((await api.post('/api/v1/auth/refresh').send({refresh:user.refresh})).status).toBe(401)
    expect((await api.get('/api/v1/auth/me').set('Authorization','Bearer '+rotation.body.data.access)).status).toBe(401)
  })

  it('rejects wrong and consumed MFA codes and expired access tokens',async()=>{
    const challenge=await api.post('/api/v1/auth/login').send({email:'support@fincore.test',password})
    expect(challenge.status).toBe(200)
    const {challenge:id,simulatedCode}=challenge.body.data
    const attempt=(code:string)=>api.post('/api/v1/auth/mfa').send({challenge:id,code})
    const wrong=simulatedCode==='111111'?'222222':'111111'
    expect((await attempt(wrong)).status).toBe(401)
    const session=await attempt(simulatedCode)
    expect(session.status).toBe(200)
    expect((await attempt(simulatedCode)).status).toBe(401)
    const access=session.body.data.access
    await db.query("UPDATE sessions SET access_expires=now()-interval '1 second' WHERE access_hash=$1",[hash(access)])
    expect((await api.get('/api/v1/auth/me').set('Authorization','Bearer '+access)).status).toBe(401)
  })

  it('enforces concurrent spend limits, deduplicates transfer and reverses with a balanced journal',async()=>{
    const user=await login('customer')
    const finance=await login('finance')
    const source=(await api.get('/api/v1/wallets').set('Authorization',user.auth)).body.data.find((w:{label:string})=>w.label==='Primary wallet')
    const beneficiary=(await api.get('/api/v1/beneficiaries').set('Authorization',user.auth)).body.data
      .find((row:{label:string})=>row.label==='Demo recipient')
    const input={source:source.id,beneficiary:beneficiary.id,amount:'3000.00'}
    const send=(key:string,body=input)=>api.post('/api/v1/transfers').set('Authorization',user.auth).set('Idempotency-Key',key).send(body)
    const keys=[randomUUID(),randomUUID()]
    const results=await Promise.all(keys.map(key=>send(key)))
    expect(results.map(r=>r.status).sort()).toEqual([201,409])
    const winner=results.findIndex(r=>r.status===201)
    const transfer=results[winner].body.data
    expect((await send(keys[winner])).body.data.id).toBe(transfer.id)
    expect((await send(keys[winner],{...input,amount:'3200.00'})).body.error.code).toBe('idempotency_conflict')
    expect((await api.post('/api/v1/transfers/'+transfer.id+'/reversal')
      .set('Authorization',finance.auth).set('Idempotency-Key',randomUUID()).send({})).status).toBe(201)
    const imbalance=await db.query(`SELECT journal_id FROM ledger_entries GROUP BY journal_id
      HAVING sum(CASE side WHEN 'credit' THEN amount ELSE -amount END)<>0`)
    expect(imbalance.rowCount).toBe(0)
    const after=(await api.get('/api/v1/wallets/'+source.id).set('Authorization',user.auth)).body.data
    expect(after.balance).toBe(source.balance)
  })

  it('registers an isolated customer and validates wallet and profile operations',async()=>{
    const email=randomUUID()+'@fincore.test'
    const register=await api.post('/api/v1/auth/register').send({email,password,displayName:'First name'})
    expect(register.status).toBe(201)
    const log=await api.post('/api/v1/auth/login').send({email,password})
    const {challenge,simulatedCode}=log.body.data
    const result=await api.post('/api/v1/auth/mfa').send({challenge,code:simulatedCode})
    const auth='Bearer '+result.body.data.access
    expect((await api.patch('/api/v1/profile').set('Authorization',auth).send({displayName:'Updated name'})).status).toBe(200)
    expect((await api.get('/api/v1/profile').set('Authorization',auth)).body.data.display_name).toBe('Updated name')
    const wallet=await api.post('/api/v1/wallets').set('Authorization',auth).send({label:'New wallet'})
    expect(wallet.status).toBe(201)
    expect((await api.get('/api/v1/wallet-summary').set('Authorization',auth)).body.data)
      .toEqual({balance:'0.00',held:'0.00',available:'0.00',month_transfers:'0.00'})
    expect((await api.get('/api/v1/wallets?limit=101').set('Authorization',auth)).status).toBe(422)
    const statement=await api.get('/api/v1/wallets/'+wallet.body.data.id+'/statement?format=csv').set('Authorization',auth)
    expect(statement.headers['content-type']).toContain('text/csv')
    expect(statement.text).toBe('id,kind,date,side,amount\n')
    expect((await api.post('/api/v1/payments').set('Authorization',auth).send({wallet:wallet.body.data.id,amount:'1.00'})).status)
      .toBe(403)
  })

  it('rejects unbalanced journals, rolls back failed writes and protects posted entries',async()=>{
    await expect(transaction(client=>client.query("INSERT INTO ledger_transactions(kind) VALUES('test')")))
      .rejects.toMatchObject({code:'23514'})
    const {rows:[entry]}=await db.query('SELECT journal_id,wallet_id FROM ledger_entries LIMIT 1')
    await expect(db.query('UPDATE ledger_entries SET amount=amount+1 WHERE journal_id=$1',[entry.journal_id]))
      .rejects.toMatchObject({code:'23514'})
    await expect(transaction(client=>post(client,'test',entry.wallet_id,randomUUID(),'1.00')))
      .rejects.toMatchObject({code:'23503'})
    expect((await db.query("SELECT id FROM ledger_transactions WHERE kind='test'")).rowCount).toBe(0)
  })

  it('replays failed signed settlements safely, reconciles mismatches and refunds captured payments',async()=>{
    const user=await login('customer')
    const staff=await login('finance')
    const wallet=(await api.get('/api/v1/wallets').set('Authorization',user.auth)).body.data.find((w:{label:string})=>w.label==='Primary wallet')
    const create=()=>api.post('/api/v1/payments').set('Authorization',user.auth)
      .set('Idempotency-Key',randomUUID()).send({wallet:wallet.id,amount:'1.00'})
    const first=await create()
    expect(first.status).toBe(201)
    const event={id:randomUUID(),intent:first.body.data.id,amount:'1.00',outcome:'failed'}
    const webhook=(data:typeof event)=>{
      const body=JSON.stringify(data)
      const time=String(Math.floor(Date.now()/1000))
      return api.post('/api/v1/payments/webhook').type('json')
        .set('x-fincore-signature',time+'.'+signature(Buffer.from(body),time)).send(body)
    }
    expect((await webhook({...event,id:randomUUID(),amount:'2.00'})).body.data.matched).toBe(false)
    const calls=await Promise.all([webhook(event),webhook(event)])
    expect(calls.map(r=>r.body.data.duplicate).sort()).toEqual([false,true])
    expect(calls[0].body.data.state).toBe('failed')
    const second=await create()
    expect((await webhook({...event,id:randomUUID(),intent:second.body.data.id,outcome:'succeeded'})).body.data.state).toBe('succeeded')
    expect((await api.post('/api/v1/payments/'+second.body.data.id+'/refund')
      .set('Authorization',staff.auth).set('Idempotency-Key',randomUUID()).send({})).status).toBe(201)
    const reconciliation=await api.post('/api/v1/operations/reconciliation').set('Authorization',staff.auth).send({})
    expect(reconciliation.status).toBe(201)
    const rows=await api.get('/api/v1/operations/reconciliation/'+reconciliation.body.data.id).set('Authorization',staff.auth)
    expect(rows.body.data.some((row:{matched:boolean,variance:string})=>!row.matched&&row.variance==='1.00')).toBe(true)
    const after=(await api.get('/api/v1/wallets/'+wallet.id).set('Authorization',user.auth)).body.data
    expect(after.available).toBe(wallet.available)
    expect(after.held).toBe(wallet.held)
  })
})

