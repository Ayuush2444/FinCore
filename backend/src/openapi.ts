const money={type:'string',pattern:'^(0|[1-9][0-9]{0,11})[.][0-9]{2}$',example:'500.00'}
const id={type:'string',format:'uuid'}
const text={type:'string'}
const password={type:'string',format:'password',minLength:12,maxLength:128}
const integer={type:'integer'}
const token={type:'string',minLength:43,maxLength:43}
const enumOf=(...values:string[])=>({type:'string',enum:values})
const event={id,intent:id,amount:money,outcome:enumOf('succeeded','failed')}

type Options={body?:Record<string,unknown>,status?:number,anonymous?:boolean,paged?:boolean,idempotent?:boolean,
  query?:{name:string,schema:object}[],csv?:boolean,signature?:boolean}
const paths:Record<string,Record<string,unknown>>={}
function add(path:string,method:string,summary:string,opts:Options={}) {
  const params:object[]=[]
  if(path.includes('{id}')) params.push({name:'id',in:'path',required:true,schema:id})
  if(opts.paged) params.push({name:'limit',in:'query',schema:{...integer,minimum:1,maximum:100,default:25}},
    {name:'offset',in:'query',schema:{...integer,minimum:0,default:0}})
  if(opts.idempotent) params.push({name:'Idempotency-Key',in:'header',required:true,schema:{...text,minLength:8,maxLength:100}})
  if(opts.signature) params.push({name:'X-FinCore-Signature',in:'header',required:true,schema:text})
  for(const query of opts.query??[])params.push({...query,in:'query'})
  const status=opts.status??200
  paths[path]??={}
  paths[path][method]={
    summary,security:opts.anonymous?[]:[{bearer:[]}],parameters:params,
    ...(opts.body?{requestBody:{required:true,content:{'application/json':{schema:{
      type:'object',properties:opts.body,required:Object.keys(opts.body)}}}}}:{}),
    responses:{
      [status]:{description:status===204?'No content':'Success',...(status===204?{}:{content:{
        'application/json':{schema:{type:'object',required:['data'],properties:{data:opts.paged?{type:'array',items:{type:'object'}}:{type:'object'}}}},
        ...(opts.csv?{'text/csv':{schema:text}}:{})
      }})},
      default:{$ref:'#/components/responses/Error'},
    },
  }
}
add('/health','get','Liveness',{anonymous:true})
add('/ready','get','PostgreSQL readiness',{anonymous:true})
add('/auth/register','post','Register a simulated customer',{anonymous:true,status:201,body:{email:text,password,displayName:text}})
add('/auth/login','post','Start simulated MFA',{anonymous:true,body:{email:text,password}})
add('/auth/mfa','post','Exchange one-time code for session tokens',{anonymous:true,body:{challenge:id,code:text}})
add('/auth/refresh','post','Rotate session tokens',{anonymous:true,body:{refresh:token}})
add('/auth/me','get','Current identity')
add('/auth/confirm','post','Confirm password for sensitive actions',{body:{password}})
add('/auth/logout','post','Revoke session',{status:204})
add('/profile','get','Current display profile')
add('/profile','patch','Update display name',{body:{displayName:text}})
add('/wallets','get','List own simulated wallets',{paged:true})
add('/wallet-summary','get','Summarize owned wallet balances and this month’s net posted outgoing transfers')
add('/wallets','post','Create a wallet',{status:201,body:{label:text}})
add('/wallets/{id}','get','Get owned wallet and available balance')
add('/wallets/{id}/statement','get','Read or download journal lines',{paged:true,csv:true,
  query:[{name:'format',schema:enumOf('json','csv')}]})
add('/beneficiaries','get','List owned beneficiaries',{paged:true})
add('/beneficiaries','post','Add a recipient wallet',{status:201,body:{label:text,destination:id}})
add('/beneficiaries/{id}','patch','Rename a beneficiary',{body:{label:text}})
add('/beneficiaries/{id}','delete','Remove a beneficiary',{status:204})
add('/transfers','get','List sent and received transfers',{paged:true,query:[{name:'status',schema:enumOf('posted','reversed')}]})
add('/transfers','post','Post a transfer after confirming password',{status:201,idempotent:true,body:{source:id,beneficiary:id,amount:money}})
add('/transfers/{id}','get','Get an authorized transfer')
add('/transfers/{id}/reversal','post','Finance posts a compensating reversal',{status:201,idempotent:true})
add('/reversals/{id}','get','Finance retrieves a reversal')
add('/payments','get','List owned payment intents',{paged:true})
add('/payments','post','Create a payment intent and reserve funds',{status:201,idempotent:true,body:{wallet:id,amount:money}})
add('/payments/{id}','get','Get an authorized payment intent')
add('/payments/webhook','post','Apply a signed simulator event',{anonymous:true,signature:true,body:event})
add('/simulator/events','post','Operations or Finance submits a local simulated event',{body:event})
add('/payments/{id}/refund','post','Finance posts a full refund',{status:201,idempotent:true})
add('/refunds/{id}','get','Finance retrieves a refund')
add('/disputes','get','List authorized disputes',{paged:true})
add('/disputes','post','Open a transfer dispute',{status:201,body:{transfer:id,reason:text}})
add('/disputes/{id}','get','Read an authorized dispute')
add('/disputes/{id}','patch','Support or Operations advances dispute state',{body:{state:enumOf('investigating','resolved')}})
add('/notifications','get','List own simulated notification deliveries',{paged:true})
add('/operations/report','get','Operations and Finance report totals')
add('/operations/risk-alerts','get','List risk decision-support flags',{paged:true})
add('/operations/settlements','get','List simulator settlements',{paged:true})
add('/operations/reconciliation','get','List reconciliation runs',{paged:true})
add('/operations/reconciliation','post','Record a reconciliation run',{status:201})
add('/operations/reconciliation/{id}','get','List reconciliation item variances',{paged:true})
add('/admin/users','get','Platform lists user access',{paged:true})
add('/admin/users/{id}','patch','Platform updates user access',{body:{active:{type:'boolean'},role:enumOf('customer','support','operations','finance','platform')}})
add('/admin/audit','get','Read authorized audit events',{paged:true})
add('/admin/job-failures','get','Platform lists failed maintenance jobs',{paged:true})
add('/correction-requests','get','List authorized correction requests',{paged:true})
add('/correction-requests','post','Request a refund or reversal',{status:201,body:{kind:enumOf('refund','reversal'),target:id,reason:text}})
add('/correction-requests/{id}/reject','patch','Finance rejects a pending correction request')

export const openapi={
  openapi:'3.0.3',info:{title:'FinCore Local Simulation API',version:'1.0.0'},
  servers:[{url:'/api/v1'}],paths,
  components:{
    securitySchemes:{bearer:{type:'http',scheme:'bearer'}},
    responses: {
      Error: {
        description: 'Request rejected with a safe error code and a correlation ID',
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {error: {type: 'object', properties: {code: text, requestId: id}}},
            },
          },
        },
      },
    },
  },
}

