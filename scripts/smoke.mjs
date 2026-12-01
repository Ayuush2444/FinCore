import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

const base=process.env.FINCORE_BASE_URL??'http://127.0.0.1:3000'
const password='Local-FinCore-2026!'
async function call(path,{token,method='GET',body,key,status=200}={}) {
  const headers={}
  if(token) headers.Authorization='Bearer '+token
  if(body) headers['Content-Type']='application/json'
  if(key) headers['Idempotency-Key']=key
  const response=await fetch(base+'/api/v1'+path,{method,headers,body:body&&JSON.stringify(body),signal:AbortSignal.timeout(5000)})
  const content=await response.json()
  assert.equal(response.status,status,`${method} ${path}: ${content.error?.code??response.status}`)
  return content.data
}
async function login(email) {
  const {challenge,simulatedCode}=await call('/auth/login',{method:'POST',body:{email,password}})
  const {access}=await call('/auth/mfa',{method:'POST',body:{challenge,code:simulatedCode}})
  await call('/auth/confirm',{method:'POST',token:access,body:{password}})
  return access
}
function log(check,details) { console.log(JSON.stringify({time:new Date().toISOString(),check,...details})) }

await call('/ready')
const email='smoke-'+randomUUID()+'@fincore.test'
await call('/auth/register',{method:'POST',body:{email,password,displayName:'Synthetic smoke customer'},status:201})
const newCustomer=await login(email)
const wallet=await call('/wallets',{method:'POST',token:newCustomer,body:{label:'Smoke wallet'},status:201})
const customer=await login('customer@fincore.test')
const finance=await login('finance@fincore.test')
const support=await login('support@fincore.test')
const platform=await login('platform@fincore.test')
const operations=await login('operations@fincore.test')
const primary=(await call('/wallets',{token:customer})).find(w=>w.label==='Primary wallet')
const beneficiary=await call('/beneficiaries',{method:'POST',token:customer,body:{destination:wallet.id,label:'Synthetic '+wallet.id},status:201})
const transfer=await call('/transfers',{method:'POST',token:customer,key:randomUUID(),
  body:{source:primary.id,beneficiary:beneficiary.id,amount:'3.00'},status:201})
const statement=await call('/wallets/'+wallet.id+'/statement',{token:newCustomer})
assert.ok(statement.some(line=>line.id===transfer.journal_id&&line.side==='credit'&&line.amount==='3.00'))
const dispute=await call('/disputes',{method:'POST',token:customer,body:{transfer:transfer.id,reason:'Synthetic incident review'},status:201})
await call('/disputes/'+dispute.id,{method:'PATCH',token:support,body:{state:'investigating'}})
await call('/disputes/'+dispute.id,{method:'PATCH',token:operations,body:{state:'resolved'}})
await call('/transfers/'+transfer.id,{token:support})
const correction=await call('/correction-requests',{method:'POST',token:customer,
  body:{kind:'reversal',target:transfer.id,reason:'Synthetic correction review'},status:201})
await call('/transfers/'+transfer.id+'/reversal',{method:'POST',token:finance,key:randomUUID(),status:201})
assert.equal((await call('/correction-requests',{token:customer})).find(row=>row.id===correction.id).state,'approved')
assert.equal((await call('/wallets/'+wallet.id,{token:newCustomer})).available,'0.00')
log('customer transfer, dispute, statement and reversal', {transfer:transfer.id,dispute:dispute.id})
const intent=await call('/payments',{method:'POST',token:customer,key:randomUUID(),body:{wallet:primary.id,amount:'1.25'},status:201})
const event={id:randomUUID(),intent:intent.id,amount:'1.25',outcome:'succeeded'}
assert.equal((await call('/simulator/events',{method:'POST',token:operations,body:event})).matched,true)
assert.equal((await call('/simulator/events',{method:'POST',token:operations,body:event})).duplicate,true)
await call('/payments/'+intent.id+'/refund',{method:'POST',token:finance,key:randomUUID(),status:201})
const reconciliation=await call('/operations/reconciliation',{method:'POST',token:operations,status:201})
assert.ok((await call('/operations/reconciliation/'+reconciliation.id,{token:operations}))
  .some(item=>item.event_id===event.id&&item.matched))
await call('/admin/users',{token:platform})
await call('/admin/users',{token:operations,status:403})
log('signed payment replay, refund, reconciliation and role boundaries',{intent:intent.id,reconciliation:reconciliation.id})
const start=Date.now()
while(true) {
  const notifications=await call('/notifications',{token:customer})
  const delivered=notifications.filter(item=>item.message.includes(transfer.id)&&item.delivered_at)
  if(delivered.length===2) {
    log('worker delivered simulated email and SMS',{channels:delivered.map(item=>item.channel).sort()})
    break
  }
  assert.ok(Date.now()-start<35_000,'Timed out waiting for notification delivery')
  await sleep(1000)
}
assert.equal((await call('/wallets/'+primary.id,{token:customer})).available,primary.available)
log('opening balance preserved after correction flows',{currency:'INR'})

