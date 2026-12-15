/*
 * Dot HQ private Site. This module is bundled by scripts/bundle.mjs.
 * Only Sites-authenticated tools/call can store a task report.
 * Report state is read-only in the browser. Owners may edit only their own names.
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
const tokenFields=['input','output','reasoning','cached','total']
const counts=object(Object.fromEntries(tokenFields.map(k=>[k,optional(integer(1000000000000))])))
const usageSchema=object({
  usage_id:idField,task_id:idField,
  authorization:{type:'string',enum:['approved_task_summary'],description:'Only with explicit permission to import the selected task-level totals.'},
  source:{type:'string',enum:['external_record','external_estimate']},
  as_of:{...dateField,description:'Actual cutoff of the task-wide cumulative figures. Not a report or dispatch time.'},
  tokens:counts
},['usage_id','task_id','authorization','source','as_of','tokens'])
const reportSchema=object({
  report_id:{...idField,description:'Unique event alias. Retry identically; use a new alias for each changed snapshot.'},
  task_id:idField,agent:text(28,'Short agent alias. Use Dot for the main coordinator.'),
  parent:optional(text(28,'Actual direct supervisor alias, not the global coordinator unless directly assigned.')),
  parent_task_id:optional({...idField,description:'Verified existing parent task alias only. Submit its snapshot first. Supply parent with its actual executor. Never infer from names.'}),
  title:text(100,'Sanitized short title. No private identifiers, URLs or log text.'),
  status:{type:'string',enum:taskStatus},occurred_at:dateField,
  wait_reason:optional({type:'string',enum:['schedule'],description:'Only on waiting when the current stage is complete, the worker has stopped, and an authorized follow-up is scheduled. Not a user confirmation.'}),
  resume_at:optional({...dateField,description:'Known scheduled follow-up time, not execution start. Only with wait_reason schedule; no automatic resume.'}),
  step:optional(text(180,'Current step in plain language.')),summary:optional(text(380,'Sanitized public-facing result or blocker, not raw conversation text.')),
  model:optional(text(60,'Actual, verified model only; do not infer it.')),
  progress:optional(integer(100)),created_at:optional(dateField),started_at:optional({...dateField,description:'Confirmed execution start only. Preserve it through one continuous phase. Never use assignment or ordinary status times.'}),
  start_event:optional({type:'string',enum:['started'],description:'Only when this exact running event marks the actual start. Saves occurred_at as started_at. Otherwise omit.'}),
  phase:optional({...idField,description:'Local execution-phase alias. Change on restart or reassignment; keep unchanged on progress.'}),finished_at:optional(dateField),
  elapsed_seconds:optional(integer(315360000)),priority:optional(text(24,'Reported priority.')),category:optional(text(32,'Reported category.')),
  done:optional(array(text(120,'Completed step.'),6)),next:optional(array(text(120,'Planned next step.'),6)),
  tokens:optional(counts),
  tools:optional(array(object({name:text(42,'Tool display name only; do not include arguments.'),count:integer(1000000)},['name','count']),8)),
  files:optional(array(object({name:text(90,'Safe file display name, not a path.'),url:optional(text(240,'Optional trusted ChatGPT Library link or a local task anchor only.'))},['name']),8))
},['report_id','task_id','agent','title','status','occurred_at'])
const readSchema=object({task_id:{...idField,description:'Optional short task alias to read its most recent snapshots.'}})
const TOOLS=[
 {name:'hq_status',title:'View reports · 查看汇报',description:'Read only the signed-in viewer’s voluntarily reported snapshots. No session or device access. Use the reserved task_id dot-hq-roster to read only the six owner-chosen names. Without task_id, returns up to 30 task summaries.',inputSchema:readSchema,annotations:{readOnlyHint:true,openWorldHint:false,destructiveHint:false}},
 {name:'hq_report',title:'Report task · 提交快照',description:'Append one authorized, sanitized snapshot to your private Dot HQ. Include only volunteered data, not raw prompts, session IDs, logs, secrets, account details, or guessed token counts. Use a stable task alias and new report_id per snapshot. All optional fields describe this snapshot only. Exact retries are idempotent.',inputSchema:reportSchema,annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}},
 {name:'hq_usage',title:'Import authorized totals · 导入授权汇总',description:'Only on explicit user request, save a sanitized cumulative token snapshot for an existing private task. Only authorized external records or estimates. No raw data, account totals, automatic reads or billing. Never add to task reports. Use hq_status(task_id) to verify external_usage.',inputSchema:usageSchema,annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}}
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
// Compatibility for an authenticated report written by a host with an older
// tool schema. Only explicit, whole step attestations are recognized.
const pauseRule=a=>"("+a+".status_tag='waiting' AND ("+a+".wait_kind='schedule' OR ("+a+
  ".wait_kind IS NULL AND ("+a+".step_text IN ('本阶段已完成，等待定时续办','Stage complete; awaiting scheduled follow-up','本阶段完成，等待定时复测','Stage complete; awaiting scheduled recheck') OR "+
  a+".step_text GLOB '本阶段完成，等待 [0-9][0-9]/[0-9][0-9] [0-9][0-9]:[0-9][0-9] 定时复测；无需用户确认'))))"
const pauseJSON=(a,field)=>pauseRule(a).replaceAll(a+".status_tag","json_extract("+field+",'$.status')")
  .replaceAll(a+".wait_kind","json_extract("+field+",'$.wait_reason')").replaceAll(a+".step_text","json_extract("+field+",'$.step')")
async function insert(db,owner,report){
  check(report.task_id!==rosterKey,'Reserved task alias.')
  const key=v=>v?.normalize('NFKC').toLowerCase()
  check(!report.parent||key(report.parent)!==key(report.agent),'An agent cannot be its own parent.')
  const linked=!!report.parent_task_id
  const relationError='Unverified parent. Check the assigned supervisor and the earlier parent task.'
  if(linked)check(report.parent&&key(report.agent)!=='dot'&&report.parent_task_id!==rosterKey&&
    key(report.parent_task_id)!==key(report.task_id),relationError)
  for(const alias of [report.parent_task_id,report.parent,report.agent,report.task_id]){
    if(alias)check(!/^(?:(?:thr(?:ead)?|session|agent|run|conv(?:ersation)?|TaskTopic|libfile|ccarenv|appgprj|plugin_asdk)_[a-z0-9_-]{12,}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.test(alias),'Use only short local aliases.')
  }
  if(report.wait_reason)check(report.status==='waiting'&&!report.finished_at&&!report.start_event,'A scheduled pause is waiting, not a task finish or start.')
  if(report.resume_at)check(report.wait_reason==='schedule'&&report.resume_at>report.occurred_at,'Set an explicitly scheduled follow-up time after this update.')
  if(report.start_event==='started'){
    check(report.status==='running'&&(!report.started_at||report.started_at===report.occurred_at),'A start event must be the confirmed execution start.')
    report.started_at=report.occurred_at
  }
  if(report.started_at){
    check(!['queued','unknown'].includes(report.status)&&report.started_at<=report.occurred_at&&
      (!report.created_at||report.started_at>=report.created_at)&&(!report.finished_at||report.started_at<=report.finished_at),'Invalid execution start.')
  }
  const payload=JSON.stringify(report)
  check(encoder.encode(payload).length<=6400,'Snapshot too large; summarize it.')
  // Guard the edge in the same SQL statement as the insertion. Each parent
  // must predate the child's FIRST insertion, so even raced updates cannot
  // form a cycle. An explicit edge cannot silently move to another project.
  // Legacy snapshots never acquire an inferred edge. Exact retries read the
  // original payload even after the parent is reassigned or completed.
  const guard=linked?
    " WHERE (SELECT json_extract(p.payload,'$.agent') FROM hq_reports p "+
    "WHERE p.owner_key=? AND p.task_id=? AND p.occurred_at<=? ORDER BY p.occurred_at DESC,p.seq DESC LIMIT 1)=? "+
    "AND (SELECT MIN(seq) FROM hq_reports WHERE owner_key=? AND task_id=?) "+
    "< IFNULL((SELECT MIN(seq) FROM hq_reports WHERE owner_key=? AND task_id=?),9223372036854775807) "+
    "AND NOT EXISTS(SELECT 1 FROM hq_reports h WHERE h.owner_key=? AND h.task_id=? "+
    "AND json_extract(h.payload,'$.parent_task_id')<>?)":" WHERE 1"
  const args=linked?[owner,report.parent_task_id,report.occurred_at,report.parent,
    owner,report.parent_task_id,owner,report.task_id,owner,report.task_id,report.parent_task_id]:[]
  const resumeGuard=report.status==='running'?
    " AND NOT EXISTS(SELECT 1 FROM hq_reports p WHERE p.seq=(SELECT z.seq FROM hq_reports z WHERE z.owner_key=? "+
    "AND z.task_id=? AND z.occurred_at<=? AND "+pauseJSON('z','z.payload')+" ORDER BY z.occurred_at DESC,z.seq DESC LIMIT 1) "+
    "AND NOT ((? IS NOT NULL AND ?>=COALESCE(json_extract(p.payload,'$.resume_at'),p.occurred_at) AND ?>p.occurred_at "+
    "AND ? IS NOT NULL AND json_extract(p.payload,'$.phase') IS NOT ?) OR EXISTS "+
    "(SELECT 1 FROM hq_reports r WHERE r.owner_key=p.owner_key AND r.task_id=p.task_id AND r.occurred_at>p.occurred_at "+
    "AND r.occurred_at<=? AND json_extract(r.payload,'$.status')='running' AND json_extract(r.payload,'$.agent')=? "+
    "AND json_extract(r.payload,'$.phase') IS ? AND json_extract(r.payload,'$.started_at')>=COALESCE(json_extract(p.payload,'$.resume_at'),p.occurred_at) "+
    "AND json_extract(r.payload,'$.started_at')>p.occurred_at AND json_extract(p.payload,'$.phase') IS NOT ?)))":""
  if(resumeGuard)args.push(owner,report.task_id,report.occurred_at,report.started_at??null,report.started_at??null,
    report.started_at??null,report.phase??null,report.phase??null,report.occurred_at,report.agent,report.phase??null,report.phase??null)
  const [write,verify]=await db.batch([
    db.prepare('INSERT INTO hq_reports (owner_key, report_id, task_id, occurred_at, payload) SELECT ?, ?, ?, ?, ?'+guard+resumeGuard+' ON CONFLICT (owner_key,report_id) DO NOTHING').bind(owner,report.report_id,report.task_id,report.occurred_at,payload,...args),
    db.prepare('SELECT payload FROM hq_reports WHERE owner_key=? AND report_id=?').bind(owner,report.report_id)
  ])
  if(resumeGuard)check(verify.results?.[0],linked?'Verify the parent task and, after a scheduled pause, confirm the new phase start.':'After a scheduled pause, confirm a new phase start before reporting running.')
  if(linked)check(verify.results?.[0],relationError)
  if(!verify.results?.[0])throw Error('readback')
  check(verify.results[0].payload===payload,'Conflicting report_id. Use a new report_id for changed data.')
  return {ok:true,duplicate:write.meta.changes===0,task_id:report.task_id,report_id:report.report_id,status:report.status,occurred_at:report.occurred_at}
}
// This is a separate, opt-in ledger. No direct browser writes or outbound requests.
// A retry cannot move the cutoff backwards or replace the same cutoff.
async function importUsage(db,owner,data){
  const t=data.tokens
  check(tokenFields.some(k=>t[k]!=null),'At least one supplied count is required.')
  check(Date.parse(data.as_of)<=Date.now()+60000,'The cutoff cannot be in the future.')
  const payload=JSON.stringify(data)
  const checks=tokenFields.map(k=>"(? IS NOT NULL AND ? >= json_extract(prev.payload,'$.tokens."+k+"') OR json_extract(prev.payload,'$.tokens."+k+"') IS NULL)").join(' AND ')
  const values=tokenFields.flatMap(k=>[t[k]??null,t[k]??null])
  const sql="INSERT INTO hq_external_usage(owner_key,usage_id,task_id,as_of,payload) SELECT ?,?,?,?,? "+
    "WHERE EXISTS(SELECT 1 FROM hq_reports WHERE owner_key=? AND task_id=? AND occurred_at<=?) "+
    "AND NOT EXISTS(SELECT 1 FROM (SELECT as_of,payload FROM hq_external_usage WHERE owner_key=? AND task_id=? ORDER BY as_of DESC LIMIT 1) prev "+
    "WHERE prev.as_of>=? OR (json_extract(prev.payload,'$.source')='external_record' AND ?='external_estimate') "+
    "OR (json_extract(prev.payload,'$.source')=? AND NOT ("+checks+"))) ON CONFLICT DO NOTHING"
  const [write,verify]=await db.batch([
    db.prepare(sql).bind(owner,data.usage_id,data.task_id,data.as_of,payload,owner,data.task_id,data.as_of,owner,data.task_id,data.as_of,data.source,data.source,...values),
    db.prepare('SELECT payload FROM hq_external_usage WHERE owner_key=? AND usage_id=?').bind(owner,data.usage_id)
  ])
  check(verify.results?.[0]?.payload===payload,'Unknown task, conflicting identifier, stale cutoff or decreasing cumulative values. Check hq_status.')
  return {ok:true,duplicate:write.meta.changes===0,usage_id:data.usage_id,task_id:data.task_id,as_of:data.as_of}
}
// Resolve only from explicit evidence in the same continuous execution phase.
// Never mutate immutable snapshots. Reassignment, a queued/unknown/terminal
// record, or an explicit phase boundary stops the look-back, even beyond a page.
const priorStart="(SELECT h.payload FROM hq_reports h WHERE h.owner_key=r.owner_key AND h.task_id=r.task_id "+
  "AND (h.occurred_at<r.occurred_at OR (h.occurred_at=r.occurred_at AND h.seq<r.seq)) "+
  "AND ("+pauseJSON('h','h.payload')+" OR json_extract(h.payload,'$.started_at') IS NOT NULL OR json_extract(h.payload,'$.status') NOT IN ('running','waiting','blocked') "+
  "OR json_extract(h.payload,'$.agent') IS NOT json_extract(r.payload,'$.agent') OR json_extract(h.payload,'$.phase') IS NOT json_extract(r.payload,'$.phase') "+
  "OR (json_extract(h.payload,'$.created_at') IS NOT NULL AND json_extract(r.payload,'$.created_at') IS NOT NULL AND json_extract(h.payload,'$.created_at')<>json_extract(r.payload,'$.created_at'))) "+
  "ORDER BY h.occurred_at DESC,h.seq DESC LIMIT 1)"
const extras=",CASE WHEN json_extract(r.payload,'$.started_at') IS NULL THEN "+priorStart+" END AS prior,"+
  "(SELECT u.payload FROM hq_external_usage u WHERE u.owner_key=r.owner_key AND u.task_id=r.task_id ORDER BY u.as_of DESC LIMIT 1) AS usage"
const legacyScheduleStep=step=>/^(?:本阶段已完成，等待定时续办|Stage complete; awaiting scheduled follow-up|本阶段完成，等待定时复测|Stage complete; awaiting scheduled recheck|本阶段完成，等待 [0-9]{2}\/[0-9]{2} [0-9]{2}:[0-9]{2} 定时复测；无需用户确认)$/.test(step||'')
function projected(row){
  const t=JSON.parse(row.payload)
  if(t.status==='waiting'&&!t.wait_reason&&legacyScheduleStep(t.step))t.wait_reason='schedule'
  if(t.status==='queued'){delete t.started_at;return t}
  if(t.started_at||!row.prior||t.status==='unknown')return t
  const p=JSON.parse(row.prior)
  const precedingPause=p.status==='waiting'&&(p.wait_reason==='schedule'||(!p.wait_reason&&legacyScheduleStep(p.step)))
  if(precedingPause)return t
  if(p.started_at&&p.agent===t.agent&&(p.phase??null)===(t.phase??null)&&['running','blocked','waiting'].includes(p.status)
     &&(!p.created_at||!t.created_at||t.created_at===p.created_at)&&(!t.created_at||t.created_at<=p.started_at)
     &&p.started_at<=p.occurred_at&&(!t.finished_at||p.started_at<=t.finished_at))t.started_at=p.started_at
  return t
}
// Name labels never identify or provision a runtime worker. Only the Site's
// authenticated owner edits their own roster, separately from task reports.
const rosterKey='dot-hq-roster'
const rosterSlots=Array.from({length:6},(_,i)=>'dots'+(i+1))
const reservedName=/^(?:(?:dot|dots|worker|agent|assistant|lead|boss|supervisor|system|admin|owner|root|all|everyone|chatgpt|codex|openai|unknown|none|null|主管|主控|主代理|执行者|子代理|所有人|全部|系统|管理员|助手|未知|主dot|子dot)(?:[-_]?\d*)?)$/iu
function cleanRoster(body){
  check(isObj(body)&&Object.keys(body).length===2&&Number.isSafeInteger(body.revision)&&body.revision>=0&&Array.isArray(body.entries)&&body.entries.length===6,'invalid')
  const names=new Set()
  return body.entries.map((e,i)=>{
    const slot=rosterSlots[i]
    check(isObj(e)&&Object.keys(e).length===2&&e.slot===slot&&typeof e.name==='string'&&e.name.length<=64,'invalid')
    check(!/[\u0000-\u001f\u007f-\u009f]/u.test(e.name),'invalid')
    const name=e.name.normalize('NFKC').trim()||slot
    check(/^[A-Za-z\u3400-\u4dbf\u4e00-\u9fff][A-Za-z0-9_\u3400-\u4dbf\u4e00-\u9fff-]{0,15}$/u.test(name)&&!sensitive.test(name),'invalid')
    const key=name.toLowerCase()
    check(name===slot||!reservedName.test(key),'reserved')
    check(!names.has(key),'duplicate')
    names.add(key)
    return {slot,name}
  })
}
async function readRoster(db,owner){
  const {results}=await db.prepare('SELECT revision,payload FROM hq_roster WHERE owner_key=?').bind(owner).all()
  const row=results[0]
  return projectRoster(row)
}
function projectRoster(row){
  if(!row)return {revision:0,entries:rosterSlots.map(slot=>({slot,name:slot}))}
  const roster={revision:row.revision,entries:JSON.parse(row.payload)}
  return {revision:row.revision,entries:cleanRoster(roster)}
}
async function editRoster(req,db){
  if(req.method!=='POST')return send({error:'method'},405)
  const owner=await scope(req)
  if(!owner)return send({error:'unauthorized'},401)
  if(req.headers.get('origin')!==new URL(req.url).origin||req.headers.get('sec-fetch-site')!=='same-origin'||
    req.headers.get('x-dot-hq-action')!=='save-roster')return send({error:'forbidden'},403)
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))return send({error:'media'},415)
  let doc,entries
  try{doc=await body(req);entries=cleanRoster(doc)}
  catch(e){return send({error:e instanceof Invalid&&['reserved','duplicate'].includes(e.message)?e.message:'invalid'},400)}
  const custom=entries.filter(e=>e.name!==e.slot).map(e=>e.name.toLowerCase())
  if(custom.length){
    // Detect collisions only; do not export other workers or their tasks.
    const query="SELECT 1 FROM hq_reports WHERE owner_key=? AND lower(trim(json_extract(payload,'$.agent'))) IN ("+custom.map(()=>'?').join(',')+") LIMIT 1"
    const {results}=await db.prepare(query).bind(owner,...custom).all()
    if(results.length)return send({error:'reserved'},400)
  }
  const payload=JSON.stringify(entries)
  const write=doc.revision===0
    ?db.prepare('INSERT INTO hq_roster(owner_key,revision,payload) VALUES(?,1,?) ON CONFLICT(owner_key) DO NOTHING').bind(owner,payload)
    :db.prepare('UPDATE hq_roster SET revision=revision+1,payload=? WHERE owner_key=? AND revision=?').bind(payload,owner,doc.revision)
  const [saved,read]=await db.batch([write,db.prepare('SELECT revision,payload FROM hq_roster WHERE owner_key=?').bind(owner)])
  const row=read.results?.[0]
  if(!saved.meta.changes||row?.payload!==payload||row.revision!==doc.revision+1)return send({error:'conflict'},409)
  return send({roster:{revision:row.revision,entries}})
}
async function status(db,owner,args){
  if(args.task_id===rosterKey)return {task_id:rosterKey,roster:await readRoster(db,owner)}

  if(args.task_id){
    const {results}=await db.prepare('SELECT r.payload'+extras+' FROM hq_reports r WHERE r.owner_key=? AND r.task_id=? ORDER BY r.occurred_at DESC,r.seq DESC LIMIT 4').bind(owner,args.task_id).all()
    return {task_id:args.task_id,reports:results.map(projected),external_usage:results[0]?.usage?JSON.parse(results[0].usage):null,limit:4}
  }
  const {results}=await db.prepare('SELECT payload FROM (SELECT payload,occurred_at,seq,ROW_NUMBER() OVER (PARTITION BY task_id ORDER BY occurred_at DESC,seq DESC) AS n FROM hq_reports WHERE owner_key=?) WHERE n=1 ORDER BY occurred_at DESC,seq DESC LIMIT 31').bind(owner).all()
  return {more:results.length>30,tasks:results.slice(0,30).map(row=>{
    const {task_id,report_id,title,agent,status,occurred_at,progress=null,parent,parent_task_id,wait_reason,resume_at}=projected(row)
    return {task_id,report_id,title,agent,status,occurred_at,progress,...(parent?{parent}:{}),...(parent_task_id?{parent_task_id}:{}),...(wait_reason?{wait_reason}:{}),...(resume_at?{resume_at}:{})}
  })}
}
const priorStatement="SELECT h.payload FROM hq_reports h WHERE h.owner_key=? AND h.task_id=? "+
  "AND (h.occurred_at<? OR (h.occurred_at=? AND h.seq<?)) "+
  "AND CASE WHEN json_valid(h.payload) THEN ("+pauseJSON('h','h.payload')+
  " OR json_extract(h.payload,'$.started_at') IS NOT NULL OR json_extract(h.payload,'$.status') NOT IN ('running','waiting','blocked') "+
  "OR json_extract(h.payload,'$.agent') IS NOT ? OR json_extract(h.payload,'$.phase') IS NOT ? "+
  "OR (json_extract(h.payload,'$.created_at') IS NOT NULL AND ? IS NOT NULL AND json_extract(h.payload,'$.created_at')<>?)) ELSE 0 END "+
  "ORDER BY h.occurred_at DESC,h.seq DESC LIMIT 1"
function stateIssue(stage,e){
  // Stable categories only. No identifiers, values, raw errors or database text.
  const msg=typeof e?.message==='string'?e.message:''
  const clues=[['unsupported',/not supported|unsupported|not authorized|authori[sz]ation denied/i],
    ['schema',/no such table|no such column|no such function|ambiguous column/i],['syntax',/syntax|near .*SQLITE_ERROR|incomplete input|misuse/i],
    ['binding',/bind|datatype mismatch|wrong number/i],['limit',/exceeded|limit|timeout|too many|overload|interrupt|too large/i],
    ['transport',/network|connect|fetch failed|backend|not available/i],['database',/d1|sqlite|sql/i]]
  const kind=e instanceof SyntaxError?'decode':clues.find(([,pattern])=>pattern.test(msg))?.[0]||'unknown'
  console.error('hq_state_unavailable',{stage,kind})
}
async function state(db,owner,url){
  const src=url.searchParams.get('offset')??'0'
  if(!/^(?:0|[1-9][0-9]{0,6})$/.test(src))return send({error:'Invalid pagination.'},400)
  let stage='report-clock'
  try{
    // Read the clock first. A later new snapshot remains visible to refresh
    // even if it landed in the middle of this non-transactional read.
    const revision=(await db.prepare('SELECT MAX(seq) AS revision FROM hq_reports WHERE owner_key=?').bind(owner).all()).results[0]?.revision??0
    stage='report-list'
    const rows=[]
    for(let n=0;n<81;n+=20){
      const count=Math.min(20,81-n)
      const {results}=await db.prepare('SELECT seq,payload FROM hq_reports WHERE owner_key=? AND seq<=? ORDER BY occurred_at DESC,seq DESC LIMIT ? OFFSET ?').bind(owner,revision,count,Number(src)+n).all()
      rows.push(...results)
      if(results.length<count)break
    }
    const page=rows.slice(0,80)
    stage='report-decode'
    const reports=page.map(projected)
    const enrichment=[]
    let roster=null,usageClock=0
    const externalUsage=new Map()
    try{roster=await readRoster(db,owner)}catch(e){enrichment.push('roster');stateIssue('roster-read',e)}
    try{usageClock=(await db.prepare('SELECT MAX(seq) AS revision FROM hq_external_usage WHERE owner_key=?').bind(owner).all()).results[0]?.revision??0}
    catch(e){enrichment.push('usage');stateIssue('usage-clock',e)}
    // Independent existence checks/reads; no correlated payload lookups in
    // the dashboard query. A task's earlier start is still optional evidence.
    if(usageClock&&reports.length){
      const ids=[...new Set(reports.map(r=>r.task_id))]
      try{
        const sql="SELECT task_id,payload FROM (SELECT task_id,payload,ROW_NUMBER() OVER (PARTITION BY task_id ORDER BY as_of DESC,seq DESC) AS n FROM hq_external_usage WHERE owner_key=? AND seq<=? AND task_id IN ("+ids.map(()=>'?').join(',')+")) WHERE n=1"
        const found=(await db.prepare(sql).bind(owner,usageClock,...ids).all()).results
        for(const row of found)externalUsage.set(row.task_id,JSON.parse(row.payload))
      }catch(e){enrichment.push('usage-details');stateIssue('usage-details',e)}
    }
    // Each of these simple indexed lookups examines only its task partition
    // and at most returns one payload. Batch the small groups, never the feed.
    const lookups=[]
    for(const [index,row] of page.entries()){
      const t=reports[index]
      if(t.started_at||t.status==='queued'||t.status==='unknown')continue
      lookups.push({index,args:[owner,t.task_id,t.occurred_at,t.occurred_at,row.seq,t.agent,t.phase??null,t.created_at??null,t.created_at??null]})
    }
    for(let n=0;n<lookups.length;n+=8){
      const group=lookups.slice(n,n+8)
      try{
        const results=await db.batch(group.map(x=>db.prepare(priorStatement).bind(...x.args)))
        for(const [i,item] of group.entries()){
          const result=results[i].results?.[0]
          if(result)reports[item.index]=projected({payload:page[item.index].payload,prior:result.payload})
        }
      }catch(e){if(!enrichment.includes('start-details')){enrichment.push('start-details');stateIssue('start-details',e)}}
    }
    return send({roster,revision:[revision,usageClock,roster?.revision??0,enrichment.join('.')].join(':'),reports,external_usage:[...externalUsage.values()],more:rows.length>80,...(enrichment.length?{partial:true}:{})})
  }catch(e){stateIssue(stage,e);return send({error:'Could not read the requested data.'},503)}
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
  const serverInfo={name:'dot-hq',version:'1.2.2'}
  if(method==='server/discover')return rpc(id,{supportedVersions:['2026-07-28'],capabilities:{tools:{}},serverInfo})
  if(method==='initialize')return rpc(id,{protocolVersion:'2026-07-28',capabilities:{tools:{}},serverInfo})
  if(method==='notifications/initialized')return new Response(null,{status:202,headers:HEADERS})
  if(method==='ping')return rpc(id,{})
  if(method==='tools/list')return rpc(id,{tools:TOOLS})
  if(method!=='tools/call')return rpcError(id,-32601,'Method not found')
  if(!isObj(params)||!['hq_report','hq_status','hq_usage'].includes(params.name))return rpcError(id,-32602,'Unknown tool')
  if(id===null)return rpcError(id,-32600,'Tool calls require a request id.')
  const owner=await scope(req)
  if(!owner)return tool(id,'Signed-in Site identity required.',true)
  try{
    if(params.name==='hq_usage')return tool(id,await importUsage(db,owner,clean(params.arguments,usageSchema)))
    const write=params.name==='hq_report'
    const args=clean(params.arguments===undefined?{}:params.arguments,write?reportSchema:readSchema)
    return tool(id,write?await insert(db,owner,args):await status(db,owner,args))
  }catch(e){
    return tool(id,e instanceof Invalid?e.message:'Report store unavailable. Verify with hq_status before retrying with the same event alias.',true)
  }
}
export default {
  async fetch(request,env){
    try{
      const url=new URL(request.url)
      if(url.pathname==='/api/roster')return await editRoster(request,env.DB)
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

