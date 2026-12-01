import { Router } from 'express'
import { z } from 'zod'
import { authenticate } from './auth.js'
import { id, page } from './contracts.js'
import { db, Failure, transaction } from './db.js'
import { audit } from './ledger.js'

export const correctionRequests=Router()
correctionRequests.get('/',async(req,res)=>{
  const actor=await authenticate(req.get('authorization'))
  if(!['customer','finance'].includes(actor.role)) throw new Failure(403,'forbidden')
  const {limit,offset}=page.parse(req.query)
  const {rows}=await db.query(`SELECT * FROM correction_requests WHERE owner_id=$1 OR $2::boolean
    ORDER BY created_at DESC,id LIMIT $3 OFFSET $4`,[actor.id,actor.role==='finance',limit,offset])
  res.json({data:rows})
})
correctionRequests.post('/',async(req,res)=>{
  const actor=await authenticate(req.get('authorization'))
  if(actor.role!=='customer') throw new Failure(403,'forbidden')
  const input=z.object({kind:z.enum(['reversal','refund']),target:id,reason:z.string().trim().min(5).max(500)}).parse(req.body)
  const result=await transaction(async client=>{
    const sql=input.kind==='reversal'
      ? `INSERT INTO correction_requests(owner_id,transfer_id,reason)
        SELECT $1,t.id,$3 FROM transfers t WHERE t.id=$2 AND t.owner_id=$1
        AND NOT EXISTS(SELECT 1 FROM reversals r WHERE r.transfer_id=t.id) RETURNING *`
      : `INSERT INTO correction_requests(owner_id,intent_id,reason)
        SELECT $1,p.id,$3 FROM payment_intents p JOIN wallets w ON w.id=p.wallet_id
        WHERE p.id=$2 AND w.owner_id=$1 AND p.state='succeeded' RETURNING *`
    const {rows:[row]}=await client.query(sql,[actor.id,input.target,input.reason])
    if(!row) throw new Failure(404,'eligible_resource_not_found')
    await audit(client,actor.id,'correction.requested',row.id,res.locals.requestId)
    return row
  })
  res.status(201).json({data:result})
})
correctionRequests.patch('/:id/reject',async(req,res)=>{
  const actor=await authenticate(req.get('authorization'))
  if(actor.role!=='finance') throw new Failure(403,'forbidden')
  if(!actor.confirmed) throw new Failure(403,'reauthentication_required')
  const target=id.parse(req.params.id)
  const result=await transaction(async client=>{
    const {rows:[row]}=await client.query(`UPDATE correction_requests SET state='rejected'
      WHERE id=$1 AND state='pending' RETURNING *`,[target])
    if(!row) throw new Failure(404,'pending_request_not_found')
    await audit(client,actor.id,'correction.rejected',row.id,res.locals.requestId)
    return row
  })
  res.json({data:result})
})

