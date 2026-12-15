import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { createHash } from 'node:crypto'
import worker from '../dist/server/index.js'

const db=new DatabaseSync(':memory:')
const sql=await readFile('dist/drizzle/0000_hq_reports.sql','utf8')
const sourceSql=await readFile('drizzle/0000_hq_reports.sql','utf8')
assert.equal(sql,sourceSql)
for(const line of sql.split('--> statement-breakpoint'))db.exec(line)
const DB={
  prepare(src){
    const query=db.prepare(src)
    return {bind:(...args)=>({
      all(){return {results:query.all(...args)}},
      execute(){return src.startsWith('INSERT')?{meta:query.run(...args)}:this.all()}
    })}
  },
  batch(stmts){
    db.exec('BEGIN')
    try{const rows=stmts.map(s=>s.execute());db.exec('COMMIT');return rows}catch(e){db.exec('ROLLBACK');throw e}
  }
}
const endpoint='https://hq.invalid'
function http(path,method='GET',payload,owner='owner-a',headers={}){
  return worker.fetch(new Request(endpoint+path,{method,body:payload,headers:{
    ...(owner?{'oai-authenticated-user-id':owner}:{}),'Content-Type':'application/json',...headers
  }}),{DB})
}
async function rpc(method,params,owner='owner-a'){
  const out=await http('/mcp','POST',JSON.stringify({jsonrpc:'2.0',id:42,method,params}),owner)
  return out.json()
}
async function call(name,args={},owner){
  const body=await rpc('tools/call',{name,arguments:args},owner)
  assert.equal(body.id,42)
  if(body.result?.isError)return {error:body.result.content[0].text}
  return JSON.parse(body.result.content[0].text)
}
const report={report_id:'first',task_id:'test-a',title:'Synthetic test',agent:'Dot',status:'running',occurred_at:'2026-06-01T12:34:56+08:00',progress:null,tokens:{input:123,output:0,cached:null,reasoning:null,total:null},files:[{name:'example.pdf'}]}
assert.equal((await http('/api/state','GET',undefined,null)).status,401)
assert.equal((await http('/api/state','POST','{}')).status,405)
assert.equal((await http('/api/state?offset=bogus')).status,400)
assert.equal((await http('/api/ingest','POST','{}')).status,405)
assert.equal((await http('/mcp','GET')).status,405)
assert.equal((await http('/mcp','POST','{}','owner-a',{'sec-fetch-site':'cross-site'})).status,403)
assert.equal((await http('/mcp','POST','{}','owner-a',{'Content-Type':'text/plain'})).status,415)
assert.equal((await http('/mcp','POST','a'.repeat(20000))).status,413)
assert.equal((await (await http('/mcp','POST','{')).json()).error.code,-32700)
assert.deepEqual((await rpc('server/discover')).result.supportedVersions,['2026-07-28'])
assert.deepEqual((await rpc('tools/list')).result.tools.map(t=>t.name),['hq_status','hq_report'])
assert.ok((await call('hq_report',report,null)).error)
assert.ok((await call('hq_status',{},null)).error)
assert.deepEqual((await call('hq_status')).tasks,[])
console.log('PASS: schema, private read/write gates, RPC discovery, media type and byte limits')
const bad=[
  {report_id:'x'.repeat(100)},{task_id:'not a path/file'},{owner:'owner-b'},{status:'live'},
  {progress:-1},{progress:100.5},{tokens:{input:-10}},{tokens:{reasoning:'123'}},{tokens:{billed:42}},
  {title:'a'.repeat(101)},{step:'line\nbreak'},{agent:'Dot',parent:'Dot'},{title:'test'+String.fromCharCode(64)+'example.invalid'},
  {title:'Authorization: '+'Bearer'+' test'},{summary:'cookie='+'test'},{step:'C:\\Temp\\case.txt'},
  {summary:'https://external.invalid'},{summary:'127.0.0.1'},{created_at:'2025-02-29T10:00:00Z'},
  {occurred_at:'2026-12-01T10:00:00'},{tools:[{name:'Find',count:3,args:'secret'}]},
  {files:[{name:'F',url:'javascript:alert(1)'}]},{files:[{name:'F',url:'https://malicious.invalid'}]},
  {files:[{name:'F',url:'//bad.invalid/'}]},{files:[{name:'F',url:'https://chatgpt.com/library?file_id=libfile_'+'12345678&token='+'test'}]},
  {files:[{name:'/etc/private'}]},{next:Array(7).fill('Next')},{title:'<b>\u202e</b>'}
]
for(const fields of bad)assert.ok((await call('hq_report',{...report,...fields})).error,'blocked '+Object.keys(fields).join())
assert.deepEqual((await call('hq_status')).tasks,[])
console.log('PASS: rejected '+bad.length+' malformed, sensitive, untrusted or unbounded inputs')
assert.equal((await call('hq_report',report)).duplicate,false)
assert.equal((await call('hq_report',report)).duplicate,true)
assert.ok((await call('hq_report',{...report,progress:30})).error)
assert.equal((await call('hq_status',{task_id:report.task_id})).reports.length,1)
assert.equal((await call('hq_status',{task_id:report.task_id})).reports[0].tokens.reasoning,null)
assert.equal((await call('hq_status',{task_id:report.task_id})).reports[0].tokens.output,0)
assert.equal((await call('hq_status',{},'owner-b')).tasks.length,0)
assert.equal((await (await http('/api/state','GET',undefined,'owner-b')).json()).reports.length,0)
assert.equal((await call('hq_report',{...report,title:'Unrelated'},'owner-b')).duplicate,false)
assert.equal((await call('hq_status')).tasks[0].title,'Synthetic test')
const current={...report,report_id:'second',status:'completed',progress:100,occurred_at:'2026-06-01T05:00:00Z',files:[{name:'example.pdf',url:'/#task=test-a'}]}
assert.equal((await call('hq_report',current)).ok,true)
const delayed={...report,report_id:'earlier',status:'queued',occurred_at:'2026-06-01T01:00:00Z'}
assert.equal((await call('hq_report',delayed)).ok,true)
assert.equal((await call('hq_status')).tasks[0].status,'completed')
let state=await (await http('/api/state')).json()
assert.deepEqual(state.reports.map(t=>t.report_id),['second','first','earlier'])
assert.ok(!JSON.stringify(state).includes('owner'))
assert.equal(state.reports[1].occurred_at,'2026-06-01T04:34:56.000Z')
assert.ok(!state.more)
console.log('PASS: scoping, duplicate replay, collision rejection, zero vs null, out-of-order chronology')
for(let i=0;i<80;i++)assert.equal((await call('hq_report',{...report,report_id:'page'+i,task_id:'task'+i})).ok,true)
assert.equal((await call('hq_status')).more,true)
assert.equal((await call('hq_status')).tasks.length,30)
assert.equal((await (await http('/api/state')).json()).reports.length,80)
assert.ok((await (await http('/api/state')).json()).more)
assert.equal((await (await http('/api/state?offset=80')).json()).reports.length,3)
const page=await http('/')
const html=await page.text()
const js=html.match(/<script>([\s\S]+?)<\/script>/)[1]
assert.ok(page.headers.get('Content-Security-Policy').includes(createHash('sha256').update(js).digest('base64')))
assert.ok(!html.includes('Synthetic test')&&!html.includes('oai-authenticated-user-id')&&!html.includes('https:'))
assert.match(page.headers.get('cache-control'),/no-store/)
console.log('PASS: pagination, CSP script hash, no embedded private snapshots')
const nodes=new Map()
let rects=0
function element(key){
  if(!nodes.has(key))nodes.set(key,{
    dataset:{},classList:{toggle(){}},addEventListener(){},setAttribute(){},removeAttribute(){},
    matches(){return false},focus(){},showModal(){this.open=true},close(){this.open=false},
    getContext(){return {fillRect(...args){assert.ok(args.every(Number.isFinite));rects++}}}
  })
  return nodes.get(key)
}
const ctx={
  navigator:{language:'zh-CN'},
  document:{querySelector:element,querySelectorAll(){return []},addEventListener(){}},matchMedia(){return {matches:true}},
  location:{hash:''},setInterval(){},clearInterval(){},setTimeout(){},clearTimeout(){},AbortController,
  fetch(){return new Promise(()=>{})},state
}
const run=src=>runInNewContext(src,ctx)
run(js)
assert.ok(rects>1000)
assert.match(element('#page').innerHTML,/正在读取/)
run('fault=true;render()')
assert.match(element('#page').innerHTML,/读取失败不代表没有任务/)
assert.ok(!element('#page').innerHTML.includes('还没有任务报告'))
run('fault=false;loaded=true;render()')
assert.match(element('#page').innerHTML,/等待首份任务报告/)
assert.ok(!element('#page').innerHTML.includes('小岚'))
run('demo=true;render()')
assert.equal(run('tasks.length'),5)
assert.equal(run('events.length'),9)
assert.match(element('#page').innerHTML,/小岚/)
assert.match(element('#banner').innerHTML,/虚构演示/)
run("showDetail('ex-1')")
assert.match(element('#detail').innerHTML,/10,300/)
run("view='control';render();filter='blocked';showResults()")
assert.match(element('#results').innerHTML,/星仔/)
assert.ok(!element('#results').innerHTML.includes('小满'))
run("view='history';query='校对';filter='all';render()")
assert.match(element('#results').innerHTML,/小满/)
run("reset();demo=false;raw=state.reports;view='office';render();showDetail('test-a')")
assert.equal(run('tasks.length'),1)
assert.match(element('#detail').innerHTML,/未记录派活配置/)
assert.match(element('#detail').innerHTML,/输出<\/dt><dd>0/)
assert.ok(!element('#detail').innerHTML.includes('小岚'))
run("raw[0].title='<img onerror=x>';render();showDetail('test-a')")
assert.ok(!element('#detail').innerHTML.includes('<img'))
assert.ok(element('#detail').innerHTML.includes('&lt;img onerror=x&gt;'))
run('fault=true;loaded=true;render()')
assert.match(element('#banner').innerHTML,/保留上次读取/)
console.log('PASS: synthetic UI unit checks (office canvas commands, demo isolation, filters, history, unknown, failure and text escaping)')
// Alias changes on one task do not rewrite history or spawn a ghost seat.
const snapshot=(id,agent,minute,status,model=null)=>({
  task_id:id,report_id:id+'-'+minute,agent,parent:agent==='Dot'?null:'Dot',
  title:'Example '+id,model,status,occurred_at:'2026-06-01T05:'+minute+':00Z'
})
ctx.fixture=[
 snapshot('led','Dot','10','running'),
 snapshot('task-a','previous alias','11','running','Old example'),
 snapshot('task-a','worker-1','12','running','Synthetic Extra High'),
 snapshot('task-b','worker-2','13','completed','Synthetic High')
]
run("raw=fixture;view='office';demo=false;loaded=true;fault=false;render()")
const room=element('#page').innerHTML
// Check only the desk layer here. Recent activity and historical details
// must still contain completed tasks and superseded aliases.
const seatedNames=()=>run("visible.filter(Boolean).map(t=>t.agent).join(',')")
const officePart=()=>element('#page').innerHTML.split('最近动态')[0]
const deskRegions=()=>[officePart().split('desk-controls')[0],officePart().split('class="list"')[1]]
assert.equal(seatedNames(),'Dot,worker-1')
assert.equal(run('members.length'),3)
assert.equal(run('onDuty.length'),2)
assert.equal(run('events.find(v=>v.report_id==="task-a-11").agent'),'previous alias')
assert.ok(!officePart().includes('previous alias'))
assert.ok(room.split('最近动态')[1].includes('previous alias'))
for(const region of deskRegions()){
  for(const value of ['Synthetic Extra High','Example task-a','未记录派活配置','主管'])assert.ok(region.includes(value),'missing '+value)
  assert.ok(!region.includes('worker-2')&&!region.includes('Example task-b'))
}
assert.match(room,/已完成/)
run("view='control';render()")
assert.match(element('#results').innerHTML,/Synthetic High/)
run("showDetail('task-b')")
assert.match(element('#detail').innerHTML,/Example task-b/)
run("view='history';render()")
assert.match(element('#results').innerHTML,/Example task-b/)
run("view='office';raw=[fixture[3]];render()")
assert.equal(seatedNames(),'Dot')
assert.equal(run('visible[0].placeholder'),true)
assert.equal(run('tasks.length'),1)
for(const status of ['completed','failed','cancelled','unknown']){
  ctx.endStatus=status
  run("raw=[{...fixture[0],status:'completed'},fixture[2],{...fixture[2],status:endStatus,report_id:'end-a',occurred_at:'2026-06-01T05:15:00Z'},fixture[3]];render()")
  assert.equal(seatedNames(),'Dot')
  assert.equal(run('visible[0].status'),'completed')
  assert.equal(run('events.length'),4)
  assert.equal(run('tasks.length'),3)
  assert.ok(!officePart().includes('data-person="worker-1"'))
}
ctx.concurrent=[snapshot('open','worker-2','01','running','Synthetic Runner'),snapshot('paused','worker-2','05','blocked'),...ctx.fixture.slice(3)]
run("raw=concurrent;render()")
assert.equal(seatedNames(),'Dot,worker-2')
assert.equal(run('visible[1]'),undefined)
assert.equal(run('visible[2].task_id'),'open')
run("raw=[{...concurrent[0],model:undefined},fixture[3]];render()")
assert.equal(run('visible[2].model'),undefined)
assert.ok(!officePart().includes('Synthetic High'))
run("raw=concurrent;render()")
for(const region of deskRegions()){
  assert.ok(region.includes('Synthetic Runner')&&region.includes('Example open'))
  assert.ok(!region.includes('Example task-b'))
}
assert.equal(run("tasks.find(t=>t.task_id==='task-b').status"),'completed')
for(const [status,label] of [['queued','排队中'],['waiting','待确认'],['blocked','受阻']]){
  ctx.pendingStatus=status
  run("raw=[{...concurrent[0],status:pendingStatus},fixture[3]];render()")
  assert.equal(run('visible[2].status'),status)
  for(const region of deskRegions())assert.ok(region.includes(label))
}
ctx.morePeople=['nova','iris','pico'].map((agent,i)=>snapshot('other'+i,agent,'2'+i,'waiting'))
run("view='office';raw=[...fixture,...concurrent,...morePeople];render()")
assert.equal(run('onDuty.length'),6)
assert.equal(run("visible.slice(0,3).map(a=>a.agent).join(',')"),'Dot,worker-1,worker-2')
assert.ok(element('#page').innerHTML.includes('换层'))
run("floor=1;render()")
assert.equal(run('visible.length'),2)
assert.equal(run('visible[0].agent'),'Dot')
assert.equal(run('visible[1].status'),'waiting')
run("raw=[fixture[0]];render()")
assert.equal(run('floor'),0)
assert.equal(run('members.length'),1)
assert.ok(!element('#page').innerHTML.includes('worker-2'))
run("raw=[{...fixture[2],model:'<img src=x>',title:'<b>task</b>'}];render()")
assert.ok(!element('#page').innerHTML.includes('<img'))
assert.ok(element('#page').innerHTML.includes('&lt;b&gt;task&lt;/b&gt;'))
assert.ok(html.includes('@container (min-width: 37rem)'))
assert.ok(html.includes('@media(max-width:670px)'))
console.log('PASS: active desks, fixed supervisor and named seat positions, alias retention, terminal/unknown removal, parallel running precedence, pending states, historical details, responsive labels, overflow floors and escaping')
const infoCheck=(record,prior=[])=>{ctx.checkRecord=record;ctx.checkPrior=prior;return run("taskInfo(checkRecord,checkPrior)")}
const q={...ctx.fixture[2],status:'queued',model:null,created_at:'2026-06-01T05:00:00Z'}
for(const phrase of ['待开工','尚未结束','尚未开始计时','未记录派活配置','未指定','未分类'])assert.ok(infoCheck(q).includes(phrase))
assert.ok(infoCheck({...q,status:'running'}).includes('缺少开工时间'))
const prior={...q,category:'设计',priority:'普通',agent:'previous',model:'previous-model',elapsed_seconds:990,step:'previous-step',tokens:{total:990}}
const fresh={...ctx.fixture[2],model:undefined,started_at:'2026-06-01T05:01:00Z'}
const displayed=infoCheck(fresh,[prior])
for(const word of ['当前已过','自然时长','设计','普通','本任务此前明确记录','2026/06/01 13:00:00'])assert.ok(displayed.includes(word))
for(const word of ['previous-model','previous-step','报告用时'])assert.ok(!displayed.includes(word))
assert.ok(!infoCheck({...fresh,category:null},[prior]).includes('设计'))
assert.ok(!infoCheck(fresh,[{...prior,task_id:'not-same'}]).includes('设计'))
assert.ok(infoCheck({...fresh,status:'completed',finished_at:'2026-06-01T05:02:00Z'}).includes('1 分 0 秒'))
assert.ok(infoCheck({...fresh,status:'completed'}).includes('缺少结束时间'))
assert.ok(infoCheck({...fresh,status:'completed',finished_at:'2026-06-01T05:00:00Z'}).includes('时间顺序待核实'))
assert.match(run("tokenInfo({tokens:null})"),/未提供用量/)
assert.match(run("tokenInfo({tokens:{total:0}})"),/总量<\/dt><dd>0/)
assert.equal(run("progressLabel({status:'running',progress:0})"),'0%')
assert.equal(run("progressLabel({status:'running',progress:null})"),'未回报进度')
console.log('PASS: explicit task metadata only, assignment separation, model isolation, timing evidence, no false zero usage or progress')

// A *simulated outer gateway*, not a substitute for testing live Sites access.
// The Worker cannot distinguish a legitimate owner from another signed-in
// principal by itself. A private allowlist must be enforced BEFORE invocation.
{
 const origins=['https://default.invalid','https://custom.invalid']
 const event={...report,task_id:'scope-check',report_id:'scope-check-1',agent:'Synthetic'}
 function mockSite(origin,principal,operation){
   if(!principal)return new Response(null,{status:401})
   if(principal!=='allowed')return new Response(null,{status:403})
   const headers={'oai-authenticated-user-id':'fixture-owner','Content-Type':'application/json'}
   if(operation==='state')return worker.fetch(new Request(origin+'/api/state',{headers}),{DB})
   const params={name:operation,arguments:operation==='hq_report'?event:{task_id:event.task_id}}
   const body=JSON.stringify({jsonrpc:'2.0',id:92,method:'tools/call',params})
   return worker.fetch(new Request(origin+'/mcp',{method:'POST',headers,body}),{DB})
 }
 for(const origin of origins){
   for(const op of ['state','hq_status','hq_report']){
     assert.equal((await mockSite(origin,null,op)).status,401)
     assert.equal((await mockSite(origin,'not-allowed',op)).status,403)
   }
   assert.deepEqual((await (await mockSite(origin,'allowed','state')).json()).reports,[])
 }
 // The native plugin always uses the original endpoint, never a custom MCP URL.
 const result=async op=>JSON.parse((await (await mockSite(origins[0],'allowed',op)).json()).result.content[0].text)
 assert.equal((await result('hq_report')).duplicate,false)
 assert.equal((await result('hq_status')).reports[0].report_id,event.report_id)
 for(const origin of origins){
   const view=await mockSite(origin,'allowed','state')
   assert.ok(view.headers.get('cache-control').includes('no-store'))
   assert.equal((await view.json()).reports[0].report_id,event.report_id)
 }
 console.log('PASS: simulated gateway contract only, two hostnames and one private database; no hosted sign-in tested')
}
db.close()

// Synthetic, report-local configuration without inference or editing the source.
const label='Model A · High（派活指定）'
const configReport={...q,status:'running',summary:'整理样例。派活配置：Model A / High（非实测）'}
ctx.cfg=configReport
run("raw=[cfg];view='office';reset();render()")
for(const region of deskRegions())assert.ok(region.includes(label)&&!region.includes('模型未核实'))
assert.ok(officePart().includes('aria-label="worker-1 · Example task-a · '+label))
assert.ok(infoCheck(configReport).includes(label))
assert.equal(configReport.model,null)
run("view='control';render()")
assert.ok(element('#results').innerHTML.includes(label))
run("showDetail('task-a')")
assert.ok(element('#detail').innerHTML.includes(label))
for(const summary of ['派活配置：Model A / High','派活配置：<b>test</b>（非实测）','默认 Model A / High','上次派活配置：Other（非实测）','派活配置：X（非实测）；派活配置：Y（非实测）','派活配置：未知（非实测）',null]){
  const missing=infoCheck({...configReport,agent:'new',summary},[configReport])
  assert.ok(missing.includes('未记录派活配置')&&!missing.includes(label))
}
assert.ok(infoCheck({...q,summary:'派活配置: Model Z / Extra High (非实测)。'}).includes('Model Z · Extra High（派活指定）'))
const verified=infoCheck({...configReport,model:'Verified sample'})
assert.ok(verified.includes('Verified sample（执行上报）')&&!verified.includes(label))
console.log('PASS: explicit dispatch labels on office, accessible names, roster, task list and details; precedence, no inference, no cross-report inheritance')

const noChinese=markup=>assert.equal(/[\u3400-\u9fff]/u.test(markup),false,markup.slice(0,120))
ctx.localStorage={getItem(key){return this[key]},setItem(key,value){this[key]=value}}
run("lang=applyLanguage(globalThis,'en',true);reset();demo=true;view='office';render()")
assert.equal(run('localePreference(globalThis)'),'en')
assert.match(element('#page').innerHTML,/At their desks/)
assert.match(element('#page').innerHTML,/Draw a coastal map/)
for(const slot of ['#page','#basis','#banner','#stamp'])noChinese(element(slot).innerHTML)
for(const v of ['control','history']){
  run("view='"+v+"';render()")
  for(const slot of ['#filters','#results','#page'])noChinese(element(slot).innerHTML)
}
for(const id of [1,2,3,4,5]){
  run("showDetail('ex-"+id+"')")
  noChinese(element('#detail').innerHTML)
}
run('help()')
noChinese(element('#detail').innerHTML)
run("reset();demo=false;view='office';loaded=false;raw=[];fault=true;render()")
for(const slot of ['#banner','#page','#stamp'])noChinese(element(slot).innerHTML)
assert.match(element('#banner').innerHTML,/Could not load reports/)
run("loaded=true;fault=false;raw=[];render()")
assert.match(element('#page').innerHTML,/No reports yet/)
run("view='control';raw=[{...fixture[2],agent:'Unknown owner',status:'unknown',title:'用户内容 <x>',model:null}];render()")
assert.match(element('#results').innerHTML,/用户内容 &lt;x&gt;/)
assert.match(element('#results').innerHTML,/No assignment recorded/)
assert.match(element('#results').innerHTML,/Unknown/)
run("lang=applyLanguage(globalThis,'zh-CN',true);render()")
assert.match(element('#results').innerHTML,/用户内容 &lt;x&gt;/)
assert.match(element('#results').innerHTML,/未记录派活配置/)
assert.equal(run('localePreference(globalThis)'),'zh-CN')
assert.ok(run("Object.values(I18N).every(row=>row.length===2 && row.every(Boolean))"))
console.log('PASS: both UI languages, all five demo details, office, task cards, history, empty/error, unknown, language preference and verbatim user content')

