import { Queue, Worker } from 'bullmq'
import { db } from './db.js'

const connection = { host: process.env.REDIS_HOST ?? '127.0.0.1', port: Number(process.env.REDIS_PORT ?? 6379) }
const queue = new Queue('fincore-maintenance', { connection })
const worker = new Worker('fincore-maintenance', async () => {
  // The local delivery simulator records delivery in PostgreSQL.
  await db.query(`UPDATE notifications SET delivered_at=now() WHERE id IN
    (SELECT id FROM notifications WHERE delivered_at IS NULL ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED)`)
  const {rows} = await db.query(`SELECT t.id,t.amount,
    ARRAY(SELECT p.amount::text FROM transfers p WHERE p.owner_id=t.owner_id AND p.id<>t.id
      AND p.created_at BETWEEN t.created_at-interval '1 hour' AND t.created_at
      ORDER BY p.created_at DESC LIMIT 100) AS recent,
    ARRAY(SELECT p.amount::text FROM transfers p WHERE p.owner_id=t.owner_id AND p.created_at<t.created_at
      ORDER BY p.created_at DESC LIMIT 30) AS history
    FROM transfers t WHERE t.risk_checked_at IS NULL ORDER BY t.created_at LIMIT 25`)
  for (const item of rows) {
    const response = await fetch((process.env.ANALYTICS_URL ?? 'http://127.0.0.1:8000')+'/v1/risk',{
      method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(3000),
      body:JSON.stringify({amount:item.amount,amounts_last_hour:item.recent,historical_amounts:item.history})
    })
    if (!response.ok) throw new Error('Analytics unavailable')
    const result = await response.json() as { score:number, flags:string[] }
    await db.query(`WITH marked AS (UPDATE transfers SET risk_checked_at=now()
      WHERE id=$1 AND risk_checked_at IS NULL RETURNING id)
      INSERT INTO risk_alerts(transfer_id,score,flags) SELECT id,$2,$3 FROM marked WHERE $2>0
      ON CONFLICT DO NOTHING`,[item.id,result.score,result.flags])
  }
},{ connection })
worker.on('error', () => console.error('Worker connection error'))
worker.on('failed', (job) => {
  if (!job?.id || job.attemptsMade < (job.opts.attempts ?? 1)) return
  void db.query(`INSERT INTO background_job_failures(job_id,reason) VALUES($1,'maintenance_failed')
    ON CONFLICT DO NOTHING`,[job.id]).catch(()=>console.error('Failed to record terminal job failure'))
})
await queue.upsertJobScheduler('maintenance',{every:10000},{
  name:'maintenance',opts:{attempts:3,backoff:{type:'exponential',delay:1000},removeOnComplete:100,removeOnFail:100}
})
for (const signal of ['SIGTERM','SIGINT'] as const) process.once(signal,async()=>{
  await worker.close()
  await queue.close()
  await db.end()
})

