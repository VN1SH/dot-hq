/*
 * Dot HQ private Site. This module is bundled by scripts/bundle.mjs.
 * Only Sites-authenticated tools/call can store a task report.
 * Browser state is read-only, separately scoped to the viewer's Site identity.
 */
const HEADERS={
  'Cache-Control':'private, no-store, max-age=0',
  'Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()'
}
const send=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...HEADERS,'Content-Type':'application/json; charset=utf-8'}})
const rpc=(id,result)=>send({jsonrpc:'2.0',id,result})
const rpcError=(id,code,message)=>send({jsonrpc:'2.0',id,error:{code,message}})
const tool=(id,data,isError=false)=>rpc(id,{content:[{type:'text',text:typeof data==='string'?data:JSON.stringify(data)}],...(isError?{isError:true}:{})})
const text=(maxLength,description,minLength=1)=>({type:'string',minLength,maxLength,description})
const integer=maximum=>({type:'integer',minimum:0,maximum})
const optional=s=>({...s,type:[s.type,'null']})
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false})
const array=(items,maxItems)=>({type:'array',items,maxItems})
const idField={...text(64,'Short, locally chosen alias, never a session ID or private reference.'),pattern:'^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$'}
const dateField={...text(35,'ISO 8601 timestamp with an explicit time zone.'),format:'date-time'}
const taskStatus=['running','queued','waiting','blocked','completed','failed','cancelled','unknown']
const reportSchema=object({
  report_id:{...idField,description:'Unique event alias. Retry identically; use a new alias for each changed snapshot.'},
  task_id:idField,agent:text(28,'Short agent alias. Use Dot for the main coordinator.'),
  parent:optional(text(28,'Reported parent agent alias. Omit if not known.')),
  title:text(100,'Sanitized short title. No private identifiers, URLs or log text.'),
  status:{type:'string',enum:taskStatus},occurred_at:dateField,
  step:optional(text(180,'Current step in plain language.')),summary:optional(text(380,'Sanitized public-facing result or blocker, not raw conversation text.')),
  model:optional(text(60,'Actual, verified model only; do not infer it.')),
  progress:optional(integer(100)),created_at:optional(dateField),started_at:optional(dateField),finished_at:optional(dateField),
  elapsed_seconds:optional(integer(315360000)),priority:optional(text(24,'Reported priority.')),category:optional(text(32,'Reported category.')),
  done:optional(array(text(120,'Completed step.'),6)),next:optional(array(text(120,'Planned next step.'),6)),
  tokens:optional(object(Object.fromEntries(['input','output','reasoning','cached','total'].map(k=>[k,optional(integer(1000000000000))])))),
  tools:optional(array(object({name:text(42,'Tool display name only; do not include arguments.'),count:integer(1000000)},['name','count']),8)),
  files:optional(array(object({name:text(90,'Safe file display name, not a path.'),url:optional(text(240,'Optional trusted ChatGPT Library link or a local task anchor only.'))},['name']),8))
},['report_id','task_id','agent','title','status','occurred_at'])
const readSchema=object({task_id:{...idField,description:'Optional short task alias to read its most recent snapshots.'}})
const TOOLS=[
 {name:'hq_status',title:'View reports · 查看汇报',description:'Read only the signed-in viewer’s voluntarily reported snapshots. No session or device access. Without task_id, returns the latest summary for up to 30 tasks.',inputSchema:readSchema,annotations:{readOnlyHint:true,openWorldHint:false,destructiveHint:false}},
 {name:'hq_report',title:'Report task · 提交快照',description:'Append one authorized, sanitized snapshot to your private Dot HQ. Include only volunteered data, not raw prompts, session IDs, logs, secrets, account details, or guessed token counts. Use a stable task alias and new report_id per snapshot. All optional fields describe this snapshot only. Exact retries are idempotent.',inputSchema:reportSchema,annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}}
]
const encoder=new TextEncoder()
const isObj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
class Invalid extends Error{}
function check(ok,message='Invalid report.'){if(!ok)throw new Invalid(message)}
function allowedFileURL(value){
  if(/^\/#task=[a-zA-Z0-9][A-Za-z0-9_-]{0,63}$/.test(value))return true
  return /^https:\/\/chatgpt\.com\/library(?:\/libfile[_-][A-Za-z0-9_-]{8,72}|\/?\?(?:file|file_id|id)=libfile[_-][A-Za-z0-9_-]{8,72})$/.test(value)
}
function asDate(value){
  const match=/^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.exec(value)
  const ms=Date.parse(value)
  check(match&&Number.isFinite(ms)&&new Date(match[1]).toISOString().slice(0,10)===match[1],'Invalid ISO date/time; include seconds and time zone.')
  return new Date(ms).toISOString()
}
const sensitive=/(?:[a-z]+:\/\/|www\.|[^\s@]+@[^\s@]+\.[^\s@]+|(?:\b\d{1,3}\.){3}\d{1,3}\b|\b(?:bearer\s+\S+|sk-[A-Za-z0-9_-]{10,}|gh[pousr]_[A-Za-z0-9]{10,})|(?:password|cookie|secret|api[-_ ]?key|access[-_ ]?token|session(?:id)?|密码|令牌|密钥)\s*[:=：]|(?:[A-Za-z]:[\\/]|\/(?:home|root|users|tmp|mnt|workspace|var)\/)|[A-Fa-f0-9]{32,}|-----BEGIN [A-Z ]+KEY)/i
function clean(value,schema,field='report'){
  const kind=Array.isArray(schema.type)?schema.type[0]:schema.type
  if(value===null&&Array.isArray(schema.type))return null
  if(kind==='object'){
    check(isObj(value)&&Object.keys(value).every(k=>Object.hasOwn(schema.properties,k)),'Unknown fields or invalid object.')
    check(schema.required.every(k=>Object.hasOwn(value,k)),'Required field missing.')
    const output={}
    for(const [key,child] of Object.entries(schema.properties))if(Object.hasOwn(value,key))output[key]=clean(value[key],child,key)
    return output
  }
  if(kind==='array'){
    check(Array.isArray(value)&&value.length<=schema.maxItems,'Too many items or invalid list.')
    return value.map(item=>clean(item,schema.items,field))
  }
  if(kind==='integer'){
    check(Number.isSafeInteger(value)&&value>=schema.minimum&&value<=schema.maximum,'Number outside allowed range.')
    return value
  }
  check(typeof value==='string'&&!/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(value),'Expected single-line text.')
  value=value.trim().normalize('NFC')
  check(value.length>0&&(!schema.maxLength||value.length<=schema.maxLength),'Text is empty or too long.')
  if(schema.enum)check(schema.enum.includes(value),'Invalid status.')
  if(schema.pattern)check(new RegExp(schema.pattern).test(value),'Invalid alias.')
  if(schema.format==='date-time')return asDate(value)
  if(field==='name')check(!/[\\/]/.test(value),'Use a display name, not a path.')
  if(field==='url')check(allowedFileURL(value),'Unsafe or unsupported file URL. Omit URL and supply name only.')
  else check(!sensitive.test(value),'Remove personal data, credentials, paths, raw identifiers and URLs.')
  return value
}
async function scope(request){
  const user=request.headers.get('oai-authenticated-user-id')?.trim()
  if(!user)return null
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(user)))
  return [...bytes].map(b=>b.toString(16).padStart(2,'0')).join('')
}
async function insert(db,owner,report){
  check(report.parent!==report.agent,'An agent cannot be its own parent.')
  const payload=JSON.stringify(report)
  check(encoder.encode(payload).length<=6400,'Snapshot too large; summarize it.')
  const [write,verify]=await db.batch([
    db.prepare('INSERT INTO hq_reports (owner_key, report_id, task_id, occurred_at, payload) VALUES (?, ?, ?, ?, ?) ON CONFLICT (owner_key,report_id) DO NOTHING').bind(owner,report.report_id,report.task_id,report.occurred_at,payload),
    db.prepare('SELECT payload FROM hq_reports WHERE owner_key=? AND report_id=?').bind(owner,report.report_id)
  ])
  if(!verify.results?.[0])throw Error('readback')
  check(verify.results[0].payload===payload,'Conflicting report_id. Use a new report_id for changed data.')
  return {ok:true,duplicate:write.meta.changes===0,task_id:report.task_id,report_id:report.report_id,status:report.status,occurred_at:report.occurred_at}
}
async function status(db,owner,args){
  if(args.task_id){
    const {results}=await db.prepare('SELECT payload FROM hq_reports WHERE owner_key=? AND task_id=? ORDER BY occurred_at DESC, seq DESC LIMIT 4').bind(owner,args.task_id).all()
    return {task_id:args.task_id,reports:results.map(row=>JSON.parse(row.payload)),limit:4}
  }
  const {results}=await db.prepare('SELECT payload FROM (SELECT payload,occurred_at,seq,ROW_NUMBER() OVER (PARTITION BY task_id ORDER BY occurred_at DESC,seq DESC) AS n FROM hq_reports WHERE owner_key=?) WHERE n=1 ORDER BY occurred_at DESC,seq DESC LIMIT 31').bind(owner).all()
  return {more:results.length>30,tasks:results.slice(0,30).map(row=>{
    const {task_id,report_id,title,agent,status,occurred_at,progress=null}=JSON.parse(row.payload)
    return {task_id,report_id,title,agent,status,occurred_at,progress}
  })}
}
async function state(db,owner,url){
  const src=url.searchParams.get('offset')??'0'
  if(!/^(?:0|[1-9][0-9]{0,6})$/.test(src))return send({error:'Invalid pagination.'},400)
  const {results}=await db.prepare('SELECT payload, MAX(seq) OVER() AS revision FROM hq_reports WHERE owner_key=? ORDER BY occurred_at DESC,seq DESC LIMIT 81 OFFSET ?').bind(owner,Number(src)).all()
  return send({revision:results[0]?.revision??0,reports:results.slice(0,80).map(row=>JSON.parse(row.payload)),more:results.length>80})
}
async function body(req){
  if(Number(req.headers.get('content-length'))>16384)throw new Invalid()
  const reader=req.body?.getReader(),d=new TextDecoder('utf-8',{fatal:true})
  if(!reader)throw Error()
  let size=0,src=''
  while(true){
    const part=await reader.read()
    if(part.done)break
    size+=part.value.byteLength
    if(size>16384){await reader.cancel();throw new Invalid()}
    src+=d.decode(part.value,{stream:true})
  }
  return JSON.parse(src+d.decode())
}
async function mcp(req,db){
  if(req.method!=='POST')return send({error:'Method not allowed.'},405)
  if(req.headers.get('sec-fetch-site')==='cross-site')return send({error:'Forbidden.'},403)
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))return send({error:'Expected application/json.'},415)
  let msg
  try{msg=await body(req)}catch(e){return e instanceof Invalid?send({error:'Too large.'},413):rpcError(null,-32700,'Parse error')}
  if(!isObj(msg)||msg.jsonrpc!=='2.0'||typeof msg.method!=='string')return rpcError(null,-32600,'Invalid Request')
  const {id=null,method,params}=msg
  if(!(id===null||typeof id==='string'&&id.length<=128||Number.isSafeInteger(id)))return rpcError(null,-32600,'Invalid id')
  const serverInfo={name:'dot-hq',version:'1.0.0'}
  if(method==='server/discover')return rpc(id,{supportedVersions:['2026-07-28'],capabilities:{tools:{}},serverInfo})
  if(method==='initialize')return rpc(id,{protocolVersion:'2026-07-28',capabilities:{tools:{}},serverInfo})
  if(method==='notifications/initialized')return new Response(null,{status:202,headers:HEADERS})
  if(method==='ping')return rpc(id,{})
  if(method==='tools/list')return rpc(id,{tools:TOOLS})
  if(method!=='tools/call')return rpcError(id,-32601,'Method not found')
  if(!isObj(params)||!['hq_report','hq_status'].includes(params.name))return rpcError(id,-32602,'Unknown tool')
  if(id===null)return rpcError(id,-32600,'Tool calls require a request id.')
  const owner=await scope(req)
  if(!owner)return tool(id,'Signed-in Site identity required.',true)
  try{
    const write=params.name==='hq_report'
    const args=clean(params.arguments===undefined?{}:params.arguments,write?reportSchema:readSchema)
    return tool(id,write?await insert(db,owner,args):await status(db,owner,args))
  }catch(e){
    return tool(id,e instanceof Invalid?e.message:'Report store unavailable. Verify with hq_status before retrying the same report_id.',true)
  }
}
export default {
  async fetch(request,env){
    try{
      const url=new URL(request.url)
      if(url.pathname==='/mcp')return await mcp(request,env.DB)
      if(request.method!=='GET'&&request.method!=='HEAD')return send({error:'Method not allowed.'},405)
      if(url.pathname==='/api/state'){
        const owner=await scope(request)
        if(!owner)return send({error:'Sign-in required.'},401)
        return await state(env.DB,owner,url)
      }
      if(url.pathname==='/'||url.pathname==='/index.html')return new Response(request.method==='HEAD'?null:HTML,{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':CSP}})
      return send({error:'Not found.'},404)
    }catch{return send({error:'Could not read the requested data.'},503)}
  }
}

