import type { NextRequest } from 'next/server'

async function proxy(req:NextRequest,{params}:{params:Promise<{path:string[]}>}) {
  const {path}=await params
  const origin=process.env.API_ORIGIN ?? 'http://127.0.0.1:4000'
  const url=origin+'/api/v1/'+path.map(encodeURIComponent).join('/')+req.nextUrl.search
  const headers=new Headers()
  for (const name of ['authorization','content-type','idempotency-key','x-fincore-signature']) {
    const value=req.headers.get(name)
    if (value) headers.set(name,value)
  }
  try {
    const result=await fetch(url,{method:req.method,headers,cache:'no-store',signal:AbortSignal.timeout(10000),
      body:['GET','HEAD'].includes(req.method)?undefined:await req.arrayBuffer()})
    const forward=new Headers({'Cache-Control':'no-store'})
    for (const name of ['content-type','content-disposition','x-request-id','content-security-policy','x-content-type-options']) {
      const value=result.headers.get(name)
      if (value) forward.set(name,value)
    }
    return new Response(result.body,{status:result.status,headers:forward})
  } catch {
    return Response.json({error:{code:'api_unavailable'}},{status:503})
  }
}
export {proxy as GET,proxy as POST,proxy as PATCH,proxy as DELETE}

