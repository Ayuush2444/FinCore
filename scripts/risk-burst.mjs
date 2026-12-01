import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { execFileSync } from 'node:child_process'

const base=process.env.FINCORE_BASE_URL??'http://127.0.0.1:3000'
const password='Local-FinCore-2026!'
async function call(path,token,body,key) {
  const headers={}
  if(token) headers.Authorization='Bearer '+token
  if(body) headers['Content-Type']='application/json'
  if(key) headers['Idempotency-Key']=key
  const result=await fetch(base+'/api/v1'+path,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body),
    signal:AbortSignal.timeout(5000)})
  const data=await result.json()
  assert.ok(result.ok,path+' '+data.error?.code)
  return data.data
}
async function login(role) {
  const {challenge,simulatedCode}=await call('/auth/login',null,{email:role+'@fincore.test',password})
  const {access}=await call('/auth/mfa',null,{challenge,code:simulatedCode})
  await call('/auth/confirm',access,{password})
  return access
}
const customer=await login('customer')
const ops=await login('operations')
const finance=await login('finance')
const source=(await call('/wallets',customer)).find(wallet=>wallet.label==='Primary wallet')
const beneficiary=(await call('/beneficiaries?limit=100',customer)).find(row=>row.label==='Demo recipient')
const current=await call('/wallets/'+source.id,customer)
const transfers=[]
const drill=process.argv.includes('--latency-drill')
let paused=false
function docker(...args) { return execFileSync('docker',['compose',...args],{encoding:'utf8',timeout:15000}).trim() }
const log=(check,details={})=>console.log(JSON.stringify({time:new Date().toISOString(),check,...details}))
try {
  const started=Math.floor(Date.now()/1000)
  if(drill) {
    docker('pause','analytics-service')
    paused=true
    log('analytics paused to simulate request timeouts')
  }
  for(let index=0;index<6;index++){
    transfers.push(await call('/transfers',customer,{source:source.id,beneficiary:beneficiary.id,amount:'1.00'},randomUUID()))
  }
  if(drill) {
    const cutoff=Date.now()+42_000
    while(true) {
      const failed=docker('exec','-T','postgres','psql','-At','-U','fincore','-d','fincore','-c',
        'SELECT count(*) FROM background_job_failures WHERE failed_at>=to_timestamp('+started+')')
      if(Number(failed)>0) {
        log('worker recorded terminal failure after retries',{failed:Number(failed)})
        break
      }
      assert.ok(Date.now()<cutoff,'Timeout waiting for exhausted retries')
      await sleep(2000)
    }
    docker('unpause','analytics-service')
    paused=false
    log('analytics resumed')
  }
  const last=transfers.at(-1)
  const cutoff=Date.now()+40_000
  do {
    const alerts=await call('/operations/risk-alerts?limit=100',ops)
    const alert=alerts.find(item=>item.transfer_id===last.id)
    if(alert) {
      assert.ok(alert.flags.includes('high_velocity'))
      log('worker risk alert',{transfer:last.id,flags:alert.flags,score:alert.score})
      break
    }
    assert.ok(Date.now()<cutoff,'Timed out waiting for high velocity alert')
    await sleep(1000)
  } while(true)
} finally {
  if(paused) docker('unpause','analytics-service')
  for(const transfer of transfers) await call('/transfers/'+transfer.id+'/reversal',finance,{},randomUUID())
}
const after=await call('/wallets/'+source.id,customer)
assert.equal(after.available,current.available)
log('risk burst compensated',{reversals:transfers.length})

