'use client'

import { useId, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

type Row=Record<string,unknown>
type Session={access:string,refresh:string}
type Person={id:string,email:string,role:string}
type Field={name:string,label:string,type?:string,options?:{value:string,label:string}[]}
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}})
const display=(value:unknown)=>Array.isArray(value)?value.join(', '):String(value??'—')
const money=(value:unknown)=>'₹'+String(value??'0.00').replace(/\B(?=(\d{3})+(?!\d)\.)/g,',')
const pretty=(value:string)=>value.replaceAll('_',' ')
const decimal=z.string().regex(/^(0|[1-9]\d{0,11})\.\d{2}$/).refine(v=>v!=='0.00')

async function api<T>(path:string, token?:string, method='GET', body?:object, key?:string):Promise<T> {
  const headers=new Headers()
  if(token) headers.set('Authorization','Bearer '+token)
  if(body) headers.set('Content-Type','application/json')
  if(key) headers.set('Idempotency-Key',key)
  const response=await fetch('/api/v1'+path,{method,headers,body:body?JSON.stringify(body):undefined})
  if(response.status===204) return undefined as T
  const data=await response.json()
  if(!response.ok) throw new Error(pretty(data.error?.code??'Request failed'))
  return data.data
}

function Action({title,fields,submit}:{title:string,fields:Field[],submit:(data:Record<string,string>)=>Promise<unknown>}) {
  const prefix=useId()
  const form=useForm<Record<string,string>>()
  const action=useMutation({mutationFn:submit,onSuccess:()=>form.reset()})
  return <form className="card form" onSubmit={form.handleSubmit(values=>action.mutate(values))}>
    <h2>{title}</h2>
    <div className="fields">{fields.map(field=><div key={field.name}><label htmlFor={prefix+field.name}>{field.label}</label>
      {field.options?<select id={prefix+field.name} required {...form.register(field.name)}><option value="">Select…</option>
        {field.options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select>
        :<input id={prefix+field.name} required type={field.type??'text'} {...form.register(field.name)}/>}
    </div>)}</div>
    <button className="primary" disabled={action.isPending}>{action.isPending?'Working…':title}</button>
    {action.isError&&<p role="alert" className="error">{action.error.message}</p>}
    {action.isSuccess&&<p role="status" className="success">Saved.</p>}
  </form>
}

function Login({done}:{done:(session:Session)=>void}) {
  const [challenge,setChallenge]=useState<{challenge:string,simulatedCode:string}>()
  const [register,setRegister]=useState(false)
  const fields=[{name:'email',label:'Email',type:'email'},{name:'password',label:'Password',type:'password'}]
  const signIn=async(values:Record<string,string>)=>{
    if(challenge) {
      done(await api<Session>('/auth/mfa',undefined,'POST',{challenge:challenge.challenge,code:values.code}))
      return
    }
    if(register) await api('/auth/register',undefined,'POST',values)
    setChallenge(await api('/auth/login',undefined,'POST',values))
  }
  return <main className="login"><div className="brand"><b>F</b> FinCore</div>
    <p className="eyebrow">SIMULATED FINANCE</p><h1>Digital wallet</h1>
    <p>Manage simulated funds and monitor payment operations.</p>
    {challenge&&<p role="status">Simulation code <strong>{challenge.simulatedCode}</strong></p>}
    <Action key={challenge?'code':register?'register':'login'} title={challenge?'Verify code':register?'Create account':'Sign in'}
      fields={challenge?[{name:'code',label:'Verification code'}]:register?[{name:'displayName',label:'Display name'},...fields]:fields}
      submit={signIn}/>
    {challenge?<button onClick={()=>setChallenge(undefined)}>Back to sign in</button>
      :<button onClick={()=>setRegister(!register)}>{register?'Back to sign in':'Create a customer account'}</button>}
  </main>
}

function Collection({path,title,token,columns,empty='No records yet.'}:{path:string,title:string,token:string,columns:string[],empty?:string}) {
  const [offset,setOffset]=useState(0)
  const [search,setSearch]=useState('')
  const query=useQuery({queryKey:[token,path,offset],queryFn:()=>api<Row[]>(path+(path.includes('?')?'&':'?')+'limit=10&offset='+offset,token)})
  const rows=(query.data??[]).filter(row=>columns.some(key=>display(row[key]).toLowerCase().includes(search.toLowerCase())))
  return <section className="card"><div className="section-head"><h2>{title}</h2><label className="filter">Filter this page
    <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search records"/></label></div>
    {query.isPending?<p role="status">Loading records…</p>:query.isError?<p role="alert">{query.error.message}</p>
      :rows.length===0?<p>{empty}</p>:<div className="table-wrap"><table><thead><tr>{columns.map(column=><th key={column}>{pretty(column)}</th>)}</tr></thead>
        <tbody>{rows.map((row,index)=><tr key={display(row.id??row.transfer_id??index)}>{columns.map(column=><td key={column}>{display(row[column])}</td>)}</tr>)}</tbody>
      </table></div>}
    <div className="pagination"><button disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-10))}>Previous</button>
      <span>Page {offset/10+1}</span><button disabled={(query.data?.length??0)<10} onClick={()=>setOffset(offset+10)}>Next</button></div>
  </section>
}

const nav:Record<string,string[]>={
  customer:['Overview','Wallets','Beneficiaries','Transfers','Payments','Statements','Disputes','Corrections','Notifications','Profile'],
  support:['Disputes','Investigation','Profile'],
  operations:['Overview','Risk alerts','Investigation','Disputes','Reconciliation','Settlements','Audit','Profile'],
  finance:['Overview','Reconciliation','Settlements','Corrections','Audit','Profile'],
  platform:['Users','System health','Audit','Profile']
}

function Workspace({session,exit}:{session:Session,exit:()=>void}) {
  const token=session.access
  const cache=useQueryClient()
  const me=useQuery({queryKey:[token,'me'],queryFn:()=>api<Person>('/auth/me',token)})
  const [section,setSection]=useState('')
  const [dark,setDark]=useState(false)
  const [walletId,setWalletId]=useState('')
  const [status,setStatus]=useState('')
  const [runId,setRunId]=useState('')
  const retryKeys=useRef(new Map<string,string>())
  const customer=me.data?.role==='customer'
  const walletQuery=useQuery({queryKey:[token,'wallet-options'],queryFn:()=>api<Row[]>('/wallets?limit=100',token),enabled:customer})
  const beneficiaryQuery=useQuery({queryKey:[token,'beneficiary-options'],queryFn:()=>api<Row[]>('/beneficiaries?limit=100',token),enabled:customer})
  const items=nav[me.data?.role??'']??[]
  const page=section||items[0]
  const report=useQuery({queryKey:[token,'report'],queryFn:()=>api<Row>('/operations/report',token),
    enabled:page==='Overview'&&!customer&&Boolean(me.data)})
  const history=useQuery({queryKey:[token,'history'],queryFn:()=>api<Row[]>('/transfers?limit=100',token),enabled:customer&&page==='Overview'})
  const summary=useQuery({queryKey:[token,'wallet-summary'],queryFn:()=>api<Row>('/wallet-summary',token),enabled:customer&&page==='Overview'})
  const profile=useQuery({queryKey:[token,'profile'],queryFn:()=>api<Row>('/profile',token),enabled:page==='Profile'})
  const health=useQuery({queryKey:[token,'health'],queryFn:()=>api<Row>('/ready',token),enabled:page==='System health'})
  const wallets=walletQuery.data??[]
  const walletOptions=wallets.map(w=>({value:display(w.id),label:display(w.label)}))
  const beneficiaryOptions=(beneficiaryQuery.data??[]).map(w=>({value:display(w.id),label:display(w.label)}))
  const post=async(path:string,values:object|undefined,method='POST',idempotent=false)=>{
    const operation=path+JSON.stringify(values)
    let key: string|undefined
    if(idempotent) {
      key=retryKeys.current.get(operation)??crypto.randomUUID()
      retryKeys.current.set(operation,key)
    }
    await api(path,token,method,values,key)
    if(idempotent) retryKeys.current.delete(operation)
    await cache.invalidateQueries({queryKey:[token]})
  }
  const doMoney=async(path:string,values:Record<string,string>)=>{
    if(!decimal.safeParse(values.amount).success) throw new Error('Enter a positive amount with two decimal places.')
    if(!window.confirm('Confirm this simulated financial operation?')) throw new Error('Action cancelled.')
    await post(path,values,'POST',true)
  }
  const collection=(path:string,title:string,columns:string[])=><Collection key={path} path={path} title={title} token={token} columns={columns}/>
  const confirmation=<Action title="Confirm sensitive actions" fields={[{name:'password',label:'Password',type:'password'}]} submit={v=>post('/auth/confirm',v)}/>
  const transferForm=<Action title="Send simulated funds" fields={[
    {name:'source',label:'From wallet',options:walletOptions},{name:'beneficiary',label:'Beneficiary',options:beneficiaryOptions},
    {name:'amount',label:'Amount (INR)'}]} submit={v=>doMoney('/transfers',v)}/>
  const download=async()=>{
    const response=await fetch('/api/v1/wallets/'+walletId+'/statement?format=csv&limit=100',{headers:{Authorization:'Bearer '+token}})
    if(!response.ok){setStatus('Statement download failed.');return}
    const url=URL.createObjectURL(await response.blob())
    const link=document.createElement('a')
    link.href=url;link.download='fincore-simulated-statement.csv';link.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
    setStatus('Statement downloaded.')
  }
  if(me.isPending)return <main className="login" role="status">Loading workspace…</main>
  if(me.isError)return <main className="login"><p role="alert">{me.error.message}</p><button onClick={exit}>Return to sign in</button></main>
  return <div className={'shell'+(dark?' dark':'')}><aside><div className="brand"><b>F</b> FinCore</div>
    <p className="eyebrow">SIMULATION</p><nav aria-label="Main navigation">{items.map(item=><button key={item}
      aria-current={page===item?'page':undefined} onClick={()=>{setSection(item);setStatus('')}}>{item}</button>)}</nav>
    <button onClick={()=>setDark(!dark)}>{dark?'Light theme':'Dark theme'}</button></aside>
    <main className="workspace"><header><div><p className="eyebrow">{me.data?.role} workspace</p><h1>{page}</h1></div>
      <div className="account"><span>{me.data?.email}</span><button onClick={async()=>{try{await api('/auth/logout',token,'POST')}finally{exit()}}}>Sign out</button></div>
    </header>
    {page==='Overview'&&customer&&<>
      {summary.isError&&<p role="alert">{summary.error.message}</p>}
      {summary.data&&<div className="cards"><section className="card metric"><p>Total balance · SIMULATED</p><strong>{money(summary.data.balance)}</strong>
        <small>Available {money(summary.data.available)} · Held {money(summary.data.held)}</small></section>
        <section className="card metric"><p>Sent this month · SIMULATED</p><strong>{money(summary.data.month_transfers)}</strong>
          <button onClick={()=>setSection('Transfers')}>Send funds</button></section></div>}
      <div className="cards">{wallets.map(w=><section className="card balance" key={display(w.id)}><p>{display(w.label)} · SIMULATED</p>
        <strong>{money(w.balance)}</strong><div><span>Available {money(w.available)}</span><span>Held {money(w.held)}</span></div></section>)}</div>
      {walletQuery.isError&&<p role="alert">{walletQuery.error.message}</p>}
      {!walletQuery.isPending&&wallets.length===0&&<p>Create a wallet to get started.</p>}
      <section className="card"><h2>Recent outgoing transfers</h2>{history.data?.length?<div className="chart" role="img" aria-label="Recent simulated transfer amounts">
        <ResponsiveContainer><BarChart data={history.data.filter(t=>t.owner_id===me.data?.id).slice(0,10).reverse().map(t=>({date:display(t.created_at).slice(0,10),amount:Number(t.amount)}))}>
          <CartesianGrid vertical={false} stroke="#c9d7dd"/><XAxis dataKey="date"/><YAxis/><Tooltip/><Bar dataKey="amount" fill="#14836f" radius={[6,6,0,0]}/>
        </BarChart></ResponsiveContainer></div>:<p>Transfer activity will appear here.</p>}</section>
      {collection('/transfers','Recent transactions',['id','amount','status','created_at'])}
    </>}
    {page==='Overview'&&!customer&&<div className="cards">{report.isError?<p role="alert">{report.error.message}</p>
      :report.isPending?<p>Loading metrics…</p>:Object.entries(report.data??{}).map(([k,v])=><section className="card metric" key={k}>
        <p>{pretty(k)}</p><strong>{['transfer_volume','debit_total','credit_total'].includes(k)?money(v):display(v)}</strong><small>SIMULATED</small></section>)}</div>}
    {page==='Wallets'&&<>{collection('/wallets','Simulated wallets',['id','label','currency','balance','available','held'])}
      <Action title="Create wallet" fields={[{name:'label',label:'Wallet name'}]} submit={v=>post('/wallets',v)}/></>}
    {page==='Beneficiaries'&&<>{collection('/beneficiaries','Beneficiaries',['id','label','destination_id'])}
      <Action title="Add beneficiary" fields={[{name:'label',label:'Beneficiary name'},{name:'destination',label:'Destination wallet ID'}]} submit={v=>post('/beneficiaries',v)}/>
      <Action title="Rename beneficiary" fields={[{name:'id',label:'Beneficiary',options:beneficiaryOptions},{name:'label',label:'New name'}]}
        submit={({id,label})=>post('/beneficiaries/'+id,{label},'PATCH')}/>
      <Action title="Remove beneficiary" fields={[{name:'id',label:'Beneficiary',options:beneficiaryOptions}]} submit={async({id})=>{
        if(!window.confirm('Remove this beneficiary?'))throw new Error('Action cancelled.')
        await post('/beneficiaries/'+id,undefined,'DELETE')
      }}/></>}
    {page==='Transfers'&&<>{confirmation}{transferForm}{collection('/transfers','Transactions',['id','amount','status','created_at'])}</>}
    {page==='Payments'&&<>{confirmation}<Action title="Create payment intent"
      fields={[{name:'wallet',label:'Wallet',options:walletOptions},{name:'amount',label:'Amount (INR)'}]}
      submit={v=>doMoney('/payments',v)}/>{collection('/payments','Payment activity',['id','amount','state','created_at'])}</>}
    {page==='Statements'&&<><section className="card"><h2>Simulated account statement</h2><label htmlFor="statement-wallet">Wallet</label>
      <select id="statement-wallet" value={walletId} onChange={e=>setWalletId(e.target.value)}><option value="">Select wallet</option>
        {walletOptions.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>
      <button disabled={!walletId} onClick={download}>Download CSV</button><span role="status">{status}</span></section>
      {walletId&&collection('/wallets/'+walletId+'/statement','Statement entries',['date','kind','side','amount'])}</>}
    {page==='Disputes'&&<>{collection('/disputes','Disputes',['id','transfer_id','reason','state'])}
      {customer?<Action title="Open dispute" fields={[{name:'transfer',label:'Transfer ID'},{name:'reason',label:'Reason'}]}
        submit={v=>post('/disputes',v)}/>:<Action title="Update dispute" fields={[{name:'id',label:'Dispute ID'},
          {name:'state',label:'New state',options:[{value:'investigating',label:'Investigating'},{value:'resolved',label:'Resolved'}]}]}
        submit={({id,state})=>post('/disputes/'+id,{state},'PATCH')}/>}</>}
    {page==='Investigation'&&<><Action title="Find transfer" fields={[{name:'id',label:'Transfer ID'}]} submit={async({id})=>{
      const row=await api<Row>('/transfers/'+id,token);setStatus(display(row.id)+' · '+money(row.amount)+' · '+display(row.status))
    }}/><p role="status">{status}</p></>}
    {page==='Risk alerts'&&collection('/operations/risk-alerts','Decision support alerts',['transfer_id','score','flags','created_at'])}
    {page==='Notifications'&&collection('/notifications','Simulated deliveries',['channel','message','delivered_at'])}
    {page==='Settlements'&&collection('/operations/settlements','Settlements',['intent_id','provider_event_id','state'])}
    {page==='Audit'&&collection('/admin/audit','Audit events',['action','resource','request_id','created_at'])}
    {page==='Reconciliation'&&<>{confirmation}<Action title="Run reconciliation" fields={[]} submit={()=>post('/operations/reconciliation',{})}/>
      <Action title="Send simulated provider event" fields={[{name:'intent',label:'Payment intent ID'},{name:'amount',label:'Amount (INR)'},
        {name:'outcome',label:'Outcome',options:[{value:'succeeded',label:'Succeeded'},{value:'failed',label:'Failed'}]}]}
        submit={v=>post('/simulator/events',{...v,id:crypto.randomUUID()})}/>
      {collection('/operations/reconciliation','Reconciliation runs',['id','created_at'])}
      <Action title="Inspect reconciliation run" fields={[{name:'id',label:'Run ID'}]} submit={async({id})=>{
        await api('/operations/reconciliation/'+id+'?limit=1',token);setRunId(id)
      }}/>
      {runId&&collection('/operations/reconciliation/'+runId,'Event variances',['event_id','matched','variance'])}</>}
    {page==='Corrections'&&<>{collection('/correction-requests','Correction requests',['id','transfer_id','intent_id','reason','state'])}
      {customer?<Action title="Request a correction" fields={[
        {name:'kind',label:'Correction type',options:[{value:'refund',label:'Payment refund'},{value:'reversal',label:'Transfer reversal'}]},
        {name:'target',label:'Payment intent or transfer ID'},{name:'reason',label:'Reason'}]}
        submit={v=>post('/correction-requests',v)}/>:<>{confirmation}<Action title="Post simulated refund" fields={[{name:'id',label:'Payment intent ID'}]}
      submit={({id})=>post('/payments/'+id+'/refund',{},'POST',true)}/><Action title="Post compensating reversal" fields={[{name:'id',label:'Transfer ID'}]}
      submit={({id})=>post('/transfers/'+id+'/reversal',{},'POST',true)}/><Action title="Reject correction request" fields={[{name:'id',label:'Request ID'}]}
      submit={({id})=>post('/correction-requests/'+id+'/reject',{},'PATCH')}/></>}</>}
    {page==='Users'&&<>{collection('/admin/users','User access',['id','email','role','active'])}{confirmation}
      <Action title="Update user access" fields={[{name:'id',label:'User ID'},{name:'role',label:'Role',options:Object.keys(nav).map(r=>({value:r,label:r}))},
        {name:'active',label:'Account state',options:[{value:'true',label:'Active'},{value:'false',label:'Inactive'}]}]}
        submit={({id,role,active})=>post('/admin/users/'+id,{role,active:active==='true'},'PATCH')}/></>}
    {page==='System health'&&<><section className="card"><h2>API readiness</h2><p role="status">{health.error?.message??display(health.data?.status)}</p></section>
      {collection('/admin/job-failures','Background job failures',['job_id','reason','failed_at'])}</>}
    {page==='Profile'&&<><section className="card"><h2>Display name</h2><p>{display(profile.data?.display_name)}</p></section>
      <Action title="Update profile" fields={[{name:'displayName',label:'Display name'}]} submit={v=>post('/profile',v,'PATCH')}/></>}
    </main></div>
}

export default function Home() {
  const [session,setSession]=useState<Session>()
  return <QueryClientProvider client={queryClient}>{session?<Workspace key={session.access} session={session}
    exit={()=>{setSession(undefined);queryClient.clear()}}/>:<Login done={setSession}/>}</QueryClientProvider>
}

