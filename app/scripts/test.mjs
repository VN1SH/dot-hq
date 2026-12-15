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
const usageSql=await readFile('dist/drizzle/0001_external_usage.sql','utf8')
assert.equal(usageSql,await readFile('drizzle/0001_external_usage.sql','utf8'))
db.exec(usageSql)
const rosterSql=await readFile('dist/drizzle/0002_roster.sql','utf8')
assert.equal(rosterSql,await readFile('drizzle/0002_roster.sql','utf8'))
db.exec(rosterSql)
const DB={
  prepare(src){
    const query=db.prepare(src)
    return {bind:(...args)=>({
      all(){return {results:query.all(...args)}},
      execute(){return (src.startsWith('INSERT')||src.startsWith('UPDATE'))?{meta:query.run(...args)}:this.all()}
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
assert.deepEqual((await rpc('tools/list')).result.tools.map(t=>t.name),['hq_status','hq_report','hq_usage'])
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
    getContext(){return {save(){},translate(){},restore(){},fillRect(...args){assert.ok(args.every(Number.isFinite));rects++}}}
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
assert.match(element('#detail').innerHTML,/模型未记录/)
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
  for(const value of ['Synthetic Extra High','Example task-a','模型未记录','主管'])assert.ok(region.includes(value),'missing '+value)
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
ctx.morePeople=['nova','iris','pico','lark','fern'].map((agent,i)=>snapshot('other'+i,agent,'2'+i,'waiting'))
run("view='office';raw=[...fixture,...concurrent,...morePeople];render()")
assert.equal(run('onDuty.length'),8)
assert.equal(run('POS.length'),7)
assert.equal(run('visible.length'),7)
assert.equal(run('floorCount()'),2)
assert.equal(new Set(seatedNames().split(',')).size,7)
const checkSeats=run('POS')
for(const [i,[x,y]] of checkSeats.entries()){
  assert.ok(x>=74 && x<=406 && y>=36 && y+61<=414)
  for(const [u,v] of checkSeats.slice(i+1)){
    assert.ok(Math.abs(x-u)>=150 || Math.abs(y-v)>=97,'no link, desk or label overlap')
  }
}
assert.equal(run("visible.slice(0,3).map(a=>a.agent).join(',')"),'Dot,worker-1,worker-2')
assert.ok(element('#page').innerHTML.includes('换层'))
run("floor=1;render()")
assert.equal(run('visible.length'),2)
assert.equal(run('visible[0].agent'),'Dot')
assert.equal(run('visible[1].status'),'waiting')
run("raw=[...fixture,...concurrent,...morePeople.slice(0,4)];render()")
assert.equal(run('floor'),0)
assert.equal(run('floorCount()'),1)
assert.equal(run('visible.length'),7)
assert.equal(new Set(seatedNames().split(',')).size,7)
assert.equal(run('visible[2].task_id'),'open')
assert.ok(!element('#page').innerHTML.includes('id="floor"'))
assert.equal((element('#page').innerHTML.match(/class="actor seat-/g)||[]).length,7)
for(const count of [0,1,4,5,6,7,12,13,19]){
  ctx.crowd=Array.from({length:count},(_,i)=>snapshot('job'+i,'alias'+i,'35',['waiting','queued','blocked','running'][i%4]))
  run("raw=crowd;floor=0;render()")
  const seen=new Set()
  assert.equal(run('floorCount()'),Math.max(1,Math.ceil(count/6)))
  for(let p=0;p<run('floorCount()');p++){
    ctx.pageNumber=p
    run('floor=pageNumber;render()')
    const [lead,...present]=seatedNames().split(',')
    assert.equal(lead,'Dot')
    assert.equal(present.length,Math.min(count-6*p,6))
    for(const a of present){assert.ok(!seen.has(a));seen.add(a)}
  }
  assert.equal(seen.size,count)
}
console.log('PASS: dedicated lead, 0–19 arbitrary workers, six per floor, mixed states and non-overlapping signboards')
run("raw=[fixture[0]];render()")
assert.equal(run('floor'),0)
assert.equal(run('members.length'),1)
assert.ok(!element('#page').innerHTML.includes('worker-2'))
run("raw=[{...fixture[2],model:'<img src=x>',title:'<b>task</b>'}];render()")
assert.ok(!element('#page').innerHTML.includes('<img'))
assert.ok(element('#page').innerHTML.includes('&lt;b&gt;task&lt;/b&gt;'))
assert.ok(html.includes('@container (max-width:31rem)'))
assert.ok(html.includes('@media(max-width:670px)'))
console.log('PASS: active desks, fixed supervisor and named seat positions, alias retention, terminal/unknown removal, parallel running precedence, pending states, historical details, responsive labels, overflow floors and escaping')
const infoCheck=(record,prior=[])=>{ctx.checkRecord=record;ctx.checkPrior=prior;return run("taskInfo(checkRecord,checkPrior)")}
const q={...ctx.fixture[2],status:'queued',model:null,created_at:'2026-06-01T05:00:00Z'}
for(const phrase of ['待开工','尚未结束','尚未开始计时','模型未记录','未指定','未分类'])assert.ok(infoCheck(q).includes(phrase))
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
   if(operation==='roster')return worker.fetch(new Request(origin+'/api/roster',{method:'POST',headers,body:'{}'}),{DB})
   if(operation==='state')return worker.fetch(new Request(origin+'/api/state',{headers}),{DB})
   const params={name:operation,arguments:operation==='hq_report'?event:{task_id:event.task_id}}
   const body=JSON.stringify({jsonrpc:'2.0',id:92,method:'tools/call',params})
   return worker.fetch(new Request(origin+'/mcp',{method:'POST',headers,body}),{DB})
 }
 for(const origin of origins){
   for(const op of ['state','roster','hq_status','hq_report']){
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
{
  const owner='fixture-timing'
  const event=(n,status,opts={})=>({agent:'Sample',title:'Test',report_id:'r'+n,task_id:'walk',status,occurred_at:'2026-01-01T00:'+String(n).padStart(2,'0')+':00Z',...opts})
  const submit=(...args)=>call('hq_report',event(...args),owner)
  const read=async()=>(await call('hq_status',{task_id:'walk'},owner)).reports[0]
  const state=async()=>await (await http('/api/state','GET',undefined,owner)).json()
  assert.ok((await submit(0,'queued',{start_event:'started'})).error)
  assert.ok((await submit(1,'queued')).ok)
  assert.ok((await submit(2,'running')).ok)
  assert.equal((await read()).started_at,undefined)
  assert.ok((await submit(3,'running',{phase:'a',start_event:'started'})).ok)
  assert.ok((await submit(3,'running',{phase:'a',start_event:'started'})).duplicate)
  for(let n=4;n<=10;n++)assert.ok((await submit(n,n===10?'blocked':'running',{phase:'a'})).ok)
  assert.equal((await read()).started_at,'2026-01-01T00:03:00.000Z')
  assert.equal((await state()).reports[0].started_at,(await read()).started_at)
  assert.equal((await state()).reports.at(-1).started_at,undefined)
  assert.ok((await submit(11,'completed',{phase:'a'})).ok)
  assert.equal((await read()).started_at,'2026-01-01T00:03:00.000Z')
  assert.ok((await submit(12,'running',{phase:'a'})).ok)
  assert.equal((await read()).started_at,undefined)
  assert.ok((await submit(13,'running',{phase:'a',start_event:'started'})).ok)
  assert.ok((await submit(14,'running',{phase:'b'})).ok)
  assert.equal((await read()).started_at,undefined)
  assert.ok((await submit(15,'running',{phase:'b',start_event:'started'})).ok)
  assert.ok((await submit(16,'running',{phase:'b',agent:'Other'})).ok)
  assert.equal((await read()).started_at,undefined)
  assert.ok((await submit(17,'running',{phase:'b',started_at:'2026-01-02T00:00:00Z'})).error)
  assert.ok((await submit(18,'queued',{phase:'b'})).ok)
  assert.ok((await submit(19,'running',{phase:'b'})).ok)
  assert.equal((await read()).started_at,undefined)
  console.log('PASS: confirmed execution start, stable phase beyond four rows, no inferred start across restart, queue or reassignment')
  const u={task_id:'walk',usage_id:'u1',authorization:'approved_task_summary',source:'external_estimate',as_of:'2026-01-01T01:00:00Z',tokens:{input:12,cached:0,total:null}}
  const push=(changes={},who=owner)=>call('hq_usage',{...u,...changes},who)
  const uRead=async()=>(await call('hq_status',{task_id:'walk'},owner)).external_usage
  for(const who of [null,'stranger'])assert.ok((await push({},who)).error)
  for(const wrong of [{task_id:'no-task'},{as_of:'2099-01-01T01:00:00Z'},{authorization:'none'},{tokens:{}},{tokens:{total:null}},{source:'official'},{raw:'denied'},{tokens:{cached:-1}},{tokens:{reasoning:1.5}},{tokens:{input:1e16}},{tokens:{output:'1'}},{tokens:{total:5,other:4}}])assert.ok((await push(wrong)).error)
  const startState=await state()
  assert.equal(await uRead(),null)
  assert.equal((await push()).duplicate,false)
  assert.equal((await push()).duplicate,true)
  assert.equal((await uRead()).tokens.total,null)
  assert.equal((await uRead()).tokens.cached,0)
  assert.notEqual((await state()).revision,startState.revision)
  const newer={usage_id:'u2',as_of:'2026-01-01T02:00:00Z',tokens:{input:10,output:0,reasoning:null,cached:0,total:10}}
  assert.ok((await push(newer)).error)
  assert.equal((await push({...newer,source:'external_record'})).duplicate,false)
  assert.ok((await push({usage_id:'stale'})).error)
  assert.ok((await push({...newer,source:'external_record',tokens:{total:5}})).error)
  assert.ok((await push({usage_id:'u3',as_of:'2026-01-01T03:00:00Z'})).error)
  assert.equal((await push()).duplicate,true)
  assert.equal((await uRead()).usage_id,'u2')
  assert.equal((await state()).external_usage.length,1)
  assert.deepEqual((await state()).reports,startState.reports)
  assert.equal((await call('hq_status',{task_id:'walk'},'stranger')).external_usage,null)
  assert.equal((await (await http('/api/state','GET',undefined,'stranger')).json()).external_usage.length,0)
  ctx.usageFixture=await uRead()
  console.log('PASS: authorized cumulative import, no cross-owner access or task mutation, unknown vs zero, duplicate/stale/conflict controls')
}

{
  const {pushUsage}=await import('../examples/push-usage.mjs')
  const owner='producer-owner'
  const example={
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "hq_usage",
    "arguments": {
      "usage_id": "map-totals-01",
      "task_id": "map-study",
      "authorization": "approved_task_summary",
      "source": "external_record",
      "as_of": "2026-01-01T01:00:00Z",
      "tokens": {
        "input": 250,
        "output": 102,
        "reasoning": null,
        "cached": 0,
        "total": 352
      }
    }
  }
}
  const input=example.params.arguments
  const approved='map-study'
  const seen=[]
  const client=async params=>{seen.push(params.name);return (await rpc('tools/call',params,owner)).result}
  await assert.rejects(pushUsage(client,'unapproved',input))
  await assert.rejects(pushUsage(client,approved,{...input,raw:'prohibited'}))
  await assert.rejects(pushUsage(client,approved,{...input,tokens:{notSupported:0}}))
  assert.equal(seen.length,0)
  await assert.rejects(pushUsage(client,approved,input))
  assert.equal((await call('hq_report',{agent:'Ivy',task_id:approved,title:'Sketch',status:'running',
    report_id:'map-start',occurred_at:'2026-01-01T00:00:00Z',start_event:'started'},owner)).ok,true)
  seen.length=0
  const receipt=await pushUsage(client,approved,input)
  assert.deepEqual(receipt,{ok:true,duplicate:false,usage_id:input.usage_id,task_id:approved,as_of:'2026-01-01T01:00:00.000Z'})
  assert.deepEqual(seen,['hq_usage','hq_status'])
  assert.equal((await pushUsage(client,approved,input)).duplicate,true)
  const view=await(await http('/api/state','GET',undefined,owner)).json()
  assert.equal(view.external_usage.length,1)
  assert.equal(view.reports.length,1)
  assert.equal(view.external_usage[0].tokens.total,352)
  assert.equal(view.external_usage[0].tokens.cached,0)
  assert.equal(view.external_usage[0].tokens.reasoning,null)
  const update={...input,usage_id:'map-totals-02',as_of:'2026-01-01T01:03:00Z',tokens:{...input.tokens,total:372,output:122}}
  assert.equal((await pushUsage(client,approved,update)).duplicate,false)
  await assert.rejects(pushUsage(client,approved,input),/Not the latest/)
  assert.equal((await(await http('/api/state','GET',undefined,owner)).json()).external_usage[0].tokens.total,372)
  console.log('PASS: producer adapter -> MCP -> persistent store -> read-back -> webpage state, synthetic authorization only')
}
{
  const owner='names-fixture',reserved='dot-hq-roster',headers={'origin':endpoint,'sec-fetch-site':'same-origin','x-dot-hq-action':'save-roster'}
  const get=async(who=owner)=>call('hq_status',{task_id:reserved},who)
  const page=async()=>(await http('/api/state','GET',undefined,owner)).json()
  const post=(data,who=owner,h={})=>http('/api/roster','POST',JSON.stringify(data),who,{...headers,...h})
  const read=await get()
  assert.deepEqual(Object.keys(read),['task_id','roster'])
  const initial=read.roster
  const stable=Array.from({length:6},(_,i)=>'dots'+(i+1))
  assert.deepEqual(initial,{revision:0,entries:stable.map(slot=>({slot,name:slot}))})
  assert.ok((await get(null)).error)
  assert.ok((await call('hq_report',{...report,task_id:reserved},owner)).error)
  assert.equal((await post(initial,null)).status,401)
  for(const bad of [{'origin':'https://other.invalid'},{'sec-fetch-site':'cross-site'},{'x-dot-hq-action':'wrong'}])
    assert.equal((await post(initial,owner,bad)).status,403)
  assert.equal((await post(initial,owner,{'Content-Type':'text/plain'})).status,415)
  assert.equal((await http('/api/roster','GET',undefined,owner)).status,405)
  const rename=(name,i=1,data=initial)=>({...data,entries:data.entries.map((e,k)=>k===i?{...e,name}:e)})
  const incoming={...report,agent:'Mango'}
  assert.ok((await call('hq_report',incoming,owner)).ok)
  for(const name of ['DOT','主Dot','主管','ROOT','dots7','dots1','ＤｏＴｓ６','worker-1','system','Boss','-invalid','0123','a\u200bb','x\n','x y','X'.repeat(17),'<b>','mango',true,null])
    assert.equal((await post(rename(name))).status,400,'blocked reserved/unsafe')
  const edits=rename('　ｍｉｙａ　')
  for(const bad of [rename('MIYA',0,edits),{...edits,owner:'other'},{...edits,entries:edits.entries.slice(1)},
    {...edits,entries:edits.entries.map((e,i)=>i?e:{slot:'dots7',name:'First'})},
    {...edits,entries:edits.entries.map((e,i)=>i?e:{...e,thread:'invalid'})}])
    assert.equal((await post(bad)).status,400)
  const before=await page()
  assert.deepEqual(before.roster,initial)
  const response=await post(edits)
  assert.equal(response.status,200)
  const edited=(await response.json()).roster
  assert.deepEqual(edited,{...rename('miya'),revision:1})
  assert.deepEqual((await get()).roster,edited)
  assert.deepEqual((await get('another')).roster,initial)
  assert.equal((await post(edits)).status,409)
  const after=await page()
  assert.deepEqual(after.roster,edited)
  assert.deepEqual(after.reports,before.reports)
  assert.notEqual(after.revision,before.revision)
  assert.equal((await call('hq_status',{},owner)).roster,undefined)
  assert.equal((await call('hq_status',{task_id:incoming.task_id},owner)).roster,undefined)
  const reset=await post(rename('',1,edited))
  assert.equal(reset.status,200)
  assert.deepEqual((await get()).roster,{...initial,revision:2})
  const simultaneous=await Promise.all([post({...rename('星仔'),revision:2}),post({...rename('Moon'),revision:2})])
  assert.deepEqual(simultaneous.map(v=>v.status).sort(),[200,409])
  ctx.testRoster=edited
  console.log('PASS: owner roster, isolated hq_status, scoped POST/CSRF, six stable keys, reserved/duplicate/legacy names, revision and reset')
}
{
  const uiOwner='editor-fixture',id='dot-hq-roster'
  ctx.beforeNames=(await call('hq_status',{task_id:id},uiOwner)).roster
  ctx.fetch=async (path,options)=>{
    assert.equal(path,'/api/roster')
    assert.equal(options.credentials,'same-origin')
    assert.equal(options.redirect,'error')
    return http(path,options.method,options.body,uiOwner,{...options.headers,origin:endpoint,'sec-fetch-site':'same-origin'})
  }
  run("view='office';demo=false;loaded=true;fault=false;roster=beforeNames;raw=[{...fixture[2],agent:'dots2'}];render();editNames()")
  ctx.beforeNames.entries.forEach(({name},i)=>{element('#alias-'+i).value=name})
  element('#alias-1').value='miya'
  await run('saveNames()')
  const verified=(await call('hq_status',{task_id:id},uiOwner)).roster
  assert.equal(verified.entries[1].name,'miya')
  assert.equal(run('roster.revision'),1)
  assert.ok(officePart().includes('miya'))
  assert.ok(element('#detail').innerHTML.includes('已保存'))
  const screen=await(await http('/api/state','GET',undefined,uiOwner)).json()
  assert.deepEqual(screen.roster,verified)
  assert.deepEqual(screen.reports,[])
  element('#alias-1').value='Dot'
  await run('saveNames()')
  assert.ok(element('#rosterResult').textContent.includes('保留'))
  assert.equal(run('roster.revision'),1)
  element('#alias-1').value='dots2'
  await run('saveNames()')
  assert.equal((await call('hq_status',{task_id:id},uiOwner)).roster.entries[1].name,'dots2')
  // Synthetic representation of the lead's decision rules only. No dispatcher.
  const decide=(source,name,roster,privateSlots)=>{
    if(source!=='owner'||!name||!roster||!privateSlots)return 'clarify'
    const norm=s=>s.normalize('NFKC').trim().toLowerCase()
    const matches=roster.entries.filter(e=>norm(e.name)===norm(name)||e.slot===norm(name))
    if(matches.length!==1)return 'clarify'
    const slot=matches[0].slot,worker=privateSlots.get(slot)
    return worker?.available&&worker?.rightModel&&!worker?.busy?slot:'clarify'
  }
  const eligible=new Map([['dots2',{available:true,rightModel:true,busy:false}]])
  assert.equal(decide('owner','Miya',verified,eligible),'dots2')
  for(const invalid of ['mi','miya2','let miya','Dot','dots7'])assert.equal(decide('owner',invalid,verified,eligible),'clarify')
  assert.equal(decide('report','miya',verified,eligible),'clarify')
  assert.equal(decide('owner','miya',ctx.beforeNames,eligible),'clarify')
  for(const mismatch of [{busy:true},{rightModel:false},{available:false}]){
    const candidates=new Map([['dots2',{...eligible.get('dots2'),...mismatch}]])
    assert.equal(decide('owner','miya',verified,candidates),'clarify')
  }
  console.log('PASS: synthetic browser save -> Worker -> D1-compatible DB -> owner-only roster read -> reset; dispatch rules simulated, no live dispatch')
}
{
 const owner='project-fixture'
 const record=fields=>call('hq_report',fields,owner)
 const get=task_id=>call('hq_status',{task_id},owner)
 const root={...snapshot('walk','dots1','10','running'),title:'Walk guide'}
 const peer={...snapshot('map','dots1','11','running'),title:'Road map'}
 const sub={...snapshot('shore','dots2','12','running'),parent:'dots1',parent_task_id:'walk'}
 const deep={...snapshot('labels','dots3','13','blocked'),parent:'dots2',parent_task_id:'shore'}
 const before=await rpc('tools/list')
 const schema=before.result.tools.find(t=>t.name==='hq_report').inputSchema
 assert.ok(schema.properties.parent_task_id&&!schema.required.includes('parent_task_id'))
 assert.ok((await record(sub)).error)
 assert.ok((await record(root)).ok)
 assert.ok((await record(peer)).ok)
 assert.ok((await call('hq_report',sub,'other-owner')).error)
 assert.ok((await call('hq_report',sub,null)).error)
 const old={...snapshot('legacy-1','dots6','11','waiting'),parent:'dots1'}
 assert.ok((await record(old)).ok)
 assert.equal((await get('legacy-1')).reports[0].parent_task_id,undefined)
 for(const bad of [{parent:'dots2'},{parent:'ＤＯＴＳ２'},{parent:null},{parent:'unrelated'},
   {parent_task_id:'dot-hq-roster'},{parent_task_id:'shore'},{agent:'Dot'},
   {agent:'thread_1234567890abcdef'},{parent_task_id:'../escape'},
   {occurred_at:'2026-06-01T05:09:00Z'}])assert.ok((await record({...sub,...bad})).error)
 assert.equal((await get('shore')).reports.length,0)
 assert.ok((await record(sub)).ok)
 assert.equal((await record(sub)).duplicate,true)
 assert.ok((await record(deep)).ok)
 assert.equal((await get('shore')).reports[0].parent_task_id,'walk')
 assert.equal((await get('labels')).reports[0].parent,'dots2')
 assert.equal((await call('hq_status',{},owner)).tasks.find(t=>t.task_id==='labels').parent_task_id,'shore')
 assert.ok((await record({...sub,report_id:'moved',parent_task_id:'map'})).error)
 assert.ok((await record({...root,report_id:'cycle',parent:'dots3',parent_task_id:'labels',occurred_at:'2026-06-01T05:15:00Z'})).error)
 const prior=(await get('shore')).reports
 assert.equal(prior.length,1)
 const listed=await(await http('/api/state','GET',undefined,owner)).json()
 assert.equal(listed.reports.length,5)
 assert.equal(listed.reports.find(r=>r.task_id==='shore').parent_task_id,'walk')
 assert.equal((await call('hq_status',{task_id:'labels'},'other-owner')).reports.length,0)
 ctx.hierarchy=listed.reports
 assert.ok((await record({...root,report_id:'reassign',agent:'dots5',occurred_at:'2026-06-01T05:14:00Z'})).ok)
 assert.equal((await record(sub)).duplicate,true)
 assert.ok((await record({...sub,report_id:'after-handover',occurred_at:'2026-06-01T05:16:00Z'})).error)
 assert.deepEqual((await get('shore')).reports,prior)
 console.log('PASS: MCP and SQLite three-level hierarchy, alias scope, DAG, reparent, missing parent, chronology, retries, owner isolation and legacy reads')
}
{
 const owner='scheduled-fixture'
 const record=r=>call('hq_report',r,owner)
 const read=async task_id=>(await call('hq_status',{task_id},owner)).reports[0]
 const r={...snapshot('atlas','dots3','04','running'),phase:'draft',start_event:'started'}
 const pause={...snapshot('atlas','dots3','12','waiting'),phase:'draft',wait_reason:'schedule',resume_at:'2026-06-01T06:00:00Z'}
 assert.ok((await record(r)).ok)
 assert.ok((await record(pause)).ok)
 assert.equal((await record(pause)).duplicate,true)
 assert.equal((await read('atlas')).wait_reason,'schedule')
 assert.equal((await read('atlas')).resume_at,'2026-06-01T06:00:00.000Z')
 assert.ok((await read('atlas')).started_at)
 assert.equal((await call('hq_status',{},owner)).tasks[0].resume_at,'2026-06-01T06:00:00.000Z')
 assert.equal((await call('hq_status',{task_id:'atlas'},'other')).reports.length,0)
 for(const bad of [{status:'running'},{finished_at:pause.occurred_at},{resume_at:r.occurred_at},{wait_reason:null},{resume_at:'2026-99-99T01:00:00Z'}])
   assert.ok((await record({...pause,report_id:'bad-plan',...bad})).error)
 const retest={...snapshot('atlas','dots3','20','running'),phase:'recheck',occurred_at:'2026-06-01T06:00:00Z'}
 for(const edit of [{phase:'draft',start_event:'started'},{},{started_at:'2026-06-01T05:55:00Z'},{occurred_at:'2026-06-01T05:55:00Z',start_event:'started'}])
   assert.ok((await record({...retest,...edit})).error)
 assert.equal((await read('atlas')).status,'waiting')
 assert.ok((await record({...retest,start_event:'started'})).ok)
 const next={...retest,report_id:'real-recheck-progress',occurred_at:'2026-06-01T06:06:00Z'}
 assert.ok((await record(next)).ok)
 assert.equal((await read('atlas')).started_at,'2026-06-01T06:00:00.000Z')
 assert.ok(!(await read('atlas')).resume_at)
 assert.ok((await record(pause)).duplicate)
 const compat={...snapshot('older-atlas','dots7','13','waiting'),phase:'render',step:'本阶段完成，等待 07/02 14:45 定时复测；无需用户确认'}
 assert.ok((await record(compat)).ok)
 assert.equal((await read('older-atlas')).wait_reason,'schedule')
 assert.equal((await read('older-atlas')).resume_at,undefined)
 for(const [n,step] of ['本阶段已完成，等待定时续办','Stage complete; awaiting scheduled follow-up','本阶段完成，等待定时复测','Stage complete; awaiting scheduled recheck'].entries()){
   const task_id='follow-up-'+n
   const marker={...compat,task_id,report_id:task_id,step,next:['Export the updated diagrams']}
   assert.ok((await record(marker)).ok)
   assert.equal((await read(task_id)).wait_reason,'schedule')
   assert.equal((await read(task_id)).next[0],'Export the updated diagrams')
   assert.ok((await record({...marker,report_id:task_id+'-premature',status:'running',phase:'export',step:'Export',occurred_at:'2026-06-01T05:16:00Z'})).error)
 }
 assert.ok((await record({...compat,report_id:'legacy-normal',task_id:'ordinary',step:'Waiting for a decision about a scheduled recheck'})).ok)
 assert.equal((await read('ordinary')).wait_reason,undefined)
 assert.ok((await record({...compat,report_id:'bad-resume',status:'running',phase:'recheck',occurred_at:'2026-06-01T05:16:00Z'})).error)
 const page=await(await http('/api/state','GET',undefined,owner)).json()
 assert.equal(page.reports.find(t=>t.report_id===compat.report_id).wait_reason,'schedule')
 assert.ok(page.reports.some(t=>t.report_id===pause.report_id&&t.resume_at))
 console.log('PASS: scheduled pause schema, owner isolation, exact legacy marker, no early or unconfirmed restart, fresh phase and timing, replay and history retention')
}
{
 const owner='volume-fixture',other='volume-other'
 const digest=name=>createHash('sha256').update(name).digest('hex')
 const put=db.prepare('INSERT INTO hq_reports(owner_key,report_id,task_id,occurred_at,payload) VALUES (?,?,?,?,?)')
 const total=4800
 const first=Date.parse('2026-06-01T00:00:00Z')
 const date=n=>new Date(first+n*1000).toISOString()
 db.exec('BEGIN')
 for(let n=0;n<total;n++){
   const at=date(n),r={title:'Synthetic volume task',agent:'dots1',status:'running',phase:'measure',task_id:'large-feed',report_id:'bulk-'+n,occurred_at:at,...(n===0?{started_at:at}:{})}
   put.run(digest(owner),r.report_id,r.task_id,at,JSON.stringify(r))
 }
 const another={title:'Unrelated owner',agent:'dots2',status:'completed',task_id:'separate',report_id:'unrelated',occurred_at:date(total)}
 put.run(digest(other),another.report_id,another.task_id,another.occurred_at,JSON.stringify(another))
 const usage={task_id:'large-feed',usage_id:'fixture-usage',as_of:date(total),source:'external_record',tokens:{input:93}}
 db.prepare('INSERT INTO hq_external_usage(owner_key,task_id,usage_id,as_of,payload) VALUES (?,?,?,?,?)').run(digest(owner),usage.task_id,usage.usage_id,usage.as_of,JSON.stringify(usage))
 db.exec('COMMIT')
 const read=async(offset=0,who=owner)=>{
   const response=await http('/api/state?offset='+offset,'GET',undefined,who)
   assert.equal(response.status,200)
   return response.json()
 }
 const [fresh,older,last,empty]=await Promise.all([read(),read(80),read(total-2),read(total)])
 assert.ok(fresh.more&&older.more&&!last.more&&!empty.more)
 assert.equal(fresh.reports.length,80)
 assert.equal(fresh.reports[0].report_id,'bulk-'+(total-1))
 assert.equal(older.reports[0].report_id,'bulk-'+(total-81))
 assert.equal(last.reports.length,2)
 for(const page of [fresh,older,last]){
   assert.equal(page.revision,fresh.revision)
   assert.ok(page.reports.every(t=>t.started_at===date(0)))
   assert.deepEqual(page.external_usage,[usage])
 }
 assert.equal(empty.reports.length,0)
 assert.equal(empty.revision,fresh.revision)
 const isolated=await read(0,other)
 assert.equal(isolated.reports[0].report_id,'unrelated');assert.equal(isolated.external_usage.length,0)
 const degraded={prepare(src){
   if(src.includes('SELECT task_id,payload FROM ('))return {bind:()=>({all(){throw Error('simulated D1 enrichment failure')}})}
   return DB.prepare(src)
 },batch(){throw Error('simulated D1 start lookup failure')}}
 let partialResult, blocked
 const errLog=console.error
 try{
   console.error=()=>{}
   partialResult=await worker.fetch(new Request(endpoint+'/api/state',{headers:{'oai-authenticated-user-id':owner}}),{DB:degraded})
   blocked=await worker.fetch(new Request(endpoint+'/api/state'),{DB:degraded})
 } finally {console.error=errLog}
 assert.equal(blocked.status,401)
 assert.equal(partialResult.status,200)
 const partial=await partialResult.json()
 assert.equal(partial.partial,true)
 assert.deepEqual(partial.reports.map(r=>r.report_id),fresh.reports.map(r=>r.report_id))
 assert.equal(partial.external_usage.length,0)
 assert.equal(partial.reports[0].started_at,undefined)
 console.log('PASS: bounded state reads over 4,800 synthetic snapshots, correct pages/revisions/early start and usage, scoped owner and empty results')
}
db.close()

// Synthetic, report-local configuration without inference or editing the source.
const label='Model A High'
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
for(const summary of ['派活配置：<b>test</b>（非实测）','默认 Model A / High','上次派活配置：Other（非实测）','派活配置：X（非实测）；派活配置：Y（非实测）','派活配置：未知（非实测）',null]){
  const missing=infoCheck({...configReport,agent:'new',summary},[configReport])
  assert.ok(missing.includes('模型未记录')&&!missing.includes(label))
}
assert.ok(infoCheck({...q,summary:'派活配置: Model Z / Extra High (非实测)。'}).includes('Model Z Extra High'))
const verified=infoCheck({...configReport,model:'Verified sample'})
assert.ok(verified.includes('Verified sample')&&!verified.includes(label))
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
assert.match(element('#banner').innerHTML,/Reports are temporarily unavailable/)
run('loginFault=true;render()')
assert.match(element('#banner').innerHTML,/Could not load reports/)
run('loginFault=false')
run("loaded=true;fault=false;raw=[];render()")
assert.match(element('#page').innerHTML,/No reports yet/)
run("view='control';raw=[{...fixture[2],agent:'Unknown owner',status:'unknown',title:'用户内容 <x>',model:null}];render()")
assert.match(element('#results').innerHTML,/用户内容 &lt;x&gt;/)
assert.match(element('#results').innerHTML,/Model not recorded/)
assert.match(element('#results').innerHTML,/Unknown/)
run("lang=applyLanguage(globalThis,'zh-CN',true);render()")
assert.match(element('#results').innerHTML,/用户内容 &lt;x&gt;/)
assert.match(element('#results').innerHTML,/模型未记录/)
assert.equal(run('localePreference(globalThis)'),'zh-CN')
assert.ok(run("Object.values(I18N).every(row=>row.length===2 && row.every(Boolean))"))
console.log('PASS: both UI languages, all five demo details, office, task cards, history, empty/error, unknown, language preference and verbatim user content')


for(const status of ['running','waiting','blocked','completed','unknown']){
  assert.match(infoCheck({...q,status}),/开始时间<\/dt><dd>未记录/)
  assert.doesNotMatch(infoCheck({...q,status}),/待开工/)
}
run("demo=false;externalUsage.set(usageFixture.task_id,usageFixture)")
assert.match(run("tokenInfo({task_id:'walk',tokens:{total:8}})"),/任务报告.*<dd>8.*外部记录.*<dd>10.*不是官方计费/)
assert.doesNotMatch(run("tokenInfo({task_id:'walk',tokens:{total:8}})"),/<dd>18/)
assert.match(run("tokenInfo({task_id:'else'})"),/暂无外部用量/)
assert.doesNotMatch(run("demo=true;tokenInfo({task_id:'walk'})"),/外部记录/)
assert.match(run("demo=false;usageFixture.source='external_estimate';tokenInfo({task_id:'walk'})"),/外部估算/)

assert.match(run("lang='en';tokenInfo({task_id:'walk'})"),/External estimate.*not official billing/)
run("lang='zh-CN'")
console.log('PASS: independent external figures, no double count, demo isolation, no fake pending state')

{
  const six=Array.from({length:6},(_,i)=>snapshot('seat-'+(i+1),'dots'+(i+1),'2'+i,'running'))
  ctx.slotRows=[...six,snapshot('archive','dots2','00','completed'),snapshot('legacy','dots7','01','completed')]
  run("roster=testRoster;demo=false;view='office';reset();raw=slotRows;render()")
  assert.equal(seatedNames(),'Dot,dots1,dots2,dots3,dots4,dots5,dots6')
  for(const region of deskRegions()){
    assert.ok(region.includes('miya')&&!region.includes('dots7'))
    assert.ok(region.includes('dots6')&&!region.includes('1 desk'))
  }
  assert.ok(officePart().includes('aria-label="miya · Example seat-2'))
  assert.match(element('#page').innerHTML,/编辑名字/)
  run('editNames()')
  assert.match(element('#detail').innerHTML,/value="miya"/)
  assert.equal((element('#detail').innerHTML.match(/data-restore=/g)||[]).length,6)
  run("lang='en';editNames()")
  assert.match(element('#detail').innerHTML,/Save names/)
  run("raw=[slotRows[5],slotRows[1]];render()")
  assert.equal(run('visible[6].agent'),'dots6')
  assert.equal(run('visible[1]'),undefined)
  assert.equal(run('visible[2].agent'),'dots2')
  run("raw=slotRows;view='control';query='miya';render()")
  assert.match(element('#results').innerHTML,/Example seat-2/)
  assert.doesNotMatch(element('#results').innerHTML,/Example archive/)
  run("showDetail('seat-2')")
  assert.match(element('#detail').innerHTML,/miya · dots2/)
  run("showDetail('archive')")
  assert.doesNotMatch(element('#detail').innerHTML,/miya/)
  run("view='history';reset();render()")
  assert.doesNotMatch(element('#results').innerHTML,/miya/)
  assert.match(element('#results').innerHTML,/dots7/)
  run("view='office';demo=true;render()")
  assert.doesNotMatch(element('#page').innerHTML,/miya|Edit names/)
  run("demo=false;roster=null;raw=[];lang='zh-CN';render()")
  assert.equal(seatedNames(),'Dot')
  console.log('PASS: active labels by exact slot, current-task search and accessibility; original history and demos untouched')
}
for(const summary of ['派活配置：Model A / High（非实测）','派活配置：Model A / High','Dispatch configuration: Model A / High (not measured).','Dispatch configuration: Model A / High']){
  ctx.mark={...ctx.cfg,summary:'目标。'+summary}
  for(const ui of ['zh-CN','en']){
    ctx.locale=ui
    run("lang=locale;view='office';raw=[mark];reset();render()")
    assert.ok(officePart().includes('Model A High'))
    assert.equal(run('uiSummary(mark)'),'目标。')
    run("view='control';render();showDetail('task-a')")
    for(const part of [element('#detail').innerHTML,element('#results').innerHTML]){
      assert.match(part,/Model A High/)
      assert.doesNotMatch(part,/非实测|not measured|派活指定|执行上报|assigned model|runtime model|reported execution|\(assigned\)|派活配置|Dispatch configuration/i)
    }
    assert.equal(run("modelLabel({...mark,model:'Runtime A'})"),'Runtime A')
    assert.equal(ctx.mark.summary,'目标。'+summary)
  }
}
for(const phrase of ['本段讲解非实测数据。','not measured in this study','以前派活配置：Model A（非实测）','目标为非实测，待核实']){
  ctx.plain={summary:phrase}
  assert.equal(run('uiSummary(plain)'),phrase)
}
console.log('PASS: legacy, untagged and runtime models, missing values and ordinary summary text without model badges')

ctx.frontDesk=Array.from({length:6},(_,i)=>({...snapshot('label-'+(i+1),'dots'+(i+1),'2'+i,i===1?'waiting':'running'),summary:'派活配置：Example-6.3 / High（非实测）',title:'Sample title '+(i+1)}))
for(const locale of ['zh-CN','en']){
  ctx.locale=locale
  run("lang=locale;raw=frontDesk;demo=false;view='office';roster=testRoster;reset();render()")
  const [labels,cards]=deskRegions()
  for(const content of [labels,cards]){
    for(let i=1;i<=6;i++){
      const name=i===2?'miya':'dots'+i
      const entry=content.split('data-person="dots'+i+'"')[1].split('</button>')[0]
      assert.match(entry,/title=".*Example-6.3 High.*"/)
      assert.match(entry,/aria-label=".*Sample title/)
      const face=entry.slice(entry.indexOf('>')+1)
      assert.ok(face.includes('>'+name+'</strong> <span class="model cut">Example-6.3 High</span></span>'))
      assert.ok(face.includes('class="job cut">Sample title '+i+'</span>'))
      assert.ok(face.indexOf('Example-6.3 High')<face.indexOf('Sample title'))
      assert.doesNotMatch(face,/任务：|派活指定|非实测|not measured|1 desk|1 个工位|模型：/)
    }
  }
}
console.log('PASS: six bilingual two-line desk signs and worker cards: name + model, then task; full accessible names')

for(const locale of ['zh-CN','en']){
 ctx.langChoice=locale
 run("lang=langChoice;demo=false;hasMore=false;raw=hierarchy;roster=testRoster;reset();view='control';render()")
 const en=locale==='en'
 assert.ok(element('#results').innerHTML.includes(en?'Direct supervisor · dots1':'直接主管 · dots1'))
 assert.ok(element('#results').innerHTML.includes(en?'Task lead':'本任务负责人'))
 run("showDetail('walk')")
 assert.match(element('#detail').innerHTML,/projectLink.*data-task="shore"/)
 assert.doesNotMatch(element('#detail').innerHTML,/data-task="legacy-1"/)
 run("showDetail('map')")
 assert.doesNotMatch(element('#detail').innerHTML,/projectLink/)
 run("showDetail('shore')")
 const mid=element('#detail').innerHTML
 assert.ok(mid.includes(en?'Direct subtasks':'直接分派的子任务'))
 assert.ok(mid.includes(en?'Parent task':'上级任务'))
 assert.match(mid,/data-task="walk"/);assert.match(mid,/data-task="labels"/)
 assert.doesNotMatch(mid,/data-task="map"/)
 run("showDetail('labels')")
 assert.ok(element('#detail').innerHTML.includes(en?'Direct supervisor':'直接主管'))
 assert.match(element('#detail').innerHTML,/miya · dots2/)
 run("showDetail('legacy-1')")
 assert.doesNotMatch(element('#detail').innerHTML,/projectLink/)
 assert.ok(element('#detail').innerHTML.includes(en?'No parent task linked':'未关联上级任务'))
 run("view='office';render()")
 assert.equal(run('onDuty.filter(t=>t.agent==="dots1").length'),1)
 assert.equal(run('onDuty.length'),5)
 run("raw=hierarchy.filter(t=>t.task_id!=='walk');hasMore=true;render();showDetail('shore')")
 assert.ok(element('#detail').innerHTML.includes(en?'Parent not loaded':'上级任务未载入'))
 assert.doesNotMatch(element('#detail').innerHTML,/data-task="map"/)
 run("raw=hierarchy.map(t=>t.task_id==='walk'?{...t,agent:'dots4'}:t);render();showDetail('shore')")
 assert.doesNotMatch(element('#detail').innerHTML,/data-task="walk"/)
 run("raw=hierarchy.map(t=>t.task_id==='walk'?{...t,parent:'dots3',parent_task_id:'labels'}:t);render()")
 assert.equal(run('upward.size'),0)
 run("raw=hierarchy.map(t=>t.task_id==='walk'?{...t,parent:'dots1',parent_task_id:'walk'}:t);render()")
 assert.equal(run('upward.size'),0)
}
console.log('PASS: two languages, three levels, both navigation directions, no same-worker project inference, partial history, cycles, one seat per alias and custom names')

ctx.pauseData=[
 {...snapshot('atlas','dots3','28','waiting'),wait_reason:'schedule',resume_at:'2040-07-02T06:45:00Z',phase:'draft',elapsed_seconds:600,title:'Atlas recheck'},
 {...snapshot('planning','dots2','25','waiting'),title:'Pick a template'},
 {...snapshot('manual','dots4','26','blocked'),title:'Missing approval'},
 {...snapshot('visit','dots7','04','waiting'),wait_reason:'schedule',resume_at:'2026-07-02T06:45:00Z',phase:'draft',title:'Scheduled inventory export',next:['Export updated inventory']},
 {...snapshot('atlas','dots3','21','running'),phase:'draft'}
]
for(const locale of ['zh-CN','en']){
 const en=locale==='en';ctx.langChoice=locale
 run("lang=langChoice;demo=false;hasMore=false;raw=pauseData;roster=testRoster;reset();view='office';render()")
 const joined=run('onDuty.map(t=>t.agent).join("/")')
 assert.doesNotMatch(joined,/dots3|dots7/)
 assert.match(joined,/Dot/);assert.match(joined,/dots2/);assert.match(joined,/dots4/)
 run("view='control';render()")
 const results=element('#results').innerHTML
 assert.ok(results.includes(en?'Scheduled follow-up':'定时续办'))
 assert.ok(results.includes(en?'Waiting for confirmation':'待确认'))
 assert.ok(results.includes(en?'Blocked':'受阻'))
 assert.match(element('#filters').innerHTML,/data-filter="scheduled"/)
 run("filter='scheduled';showResults()")
 assert.match(element('#results').innerHTML,/Atlas recheck/)
 assert.doesNotMatch(element('#results').innerHTML,/Pick a template/)
 run("showDetail('atlas')")
 let modal=element('#detail').innerHTML
 assert.ok(modal.includes(en?'Stage complete; waiting for the scheduled follow-up':'本阶段已完成，等待定时续办'))
 assert.ok(modal.includes(en?'Scheduled follow-up time':'计划续办时间'))
 assert.ok(modal.includes(en?'Task still open':'任务未结束'))
 assert.ok(modal.includes(en?'Reported stage duration':'已上报的阶段用时'))
 assert.match(modal,/2040/)
 assert.doesNotMatch(modal,/计划时间已过|scheduled time has passed/)
 run("showDetail('visit')")
 assert.ok(element('#detail').innerHTML.includes(en?'The scheduled time has passed':'计划时间已过'))
 assert.match(element('#detail').innerHTML,/Export updated inventory/)
 assert.doesNotMatch(element('#detail').innerHTML,/recheck|复测/i)
 run("raw=[...pauseData,{...pauseData[4],task_id:'unrelated',report_id:'u-x'}];view='office';render()")
 assert.match(run('onDuty.map(t=>t.agent+":"+t.task_id).join("/")'),/dots3:unrelated/)
 run("raw=[...pauseData,{...pauseData[4],report_id:'real-recheck',phase:'recheck',occurred_at:'2040-07-02T06:47:00Z'}];render()")
 assert.match(run('onDuty.map(t=>t.agent+":"+t.task_id).join("/")'),/dots3:atlas/)
 run("view='history';filter='scheduled';render()")
 assert.match(element('#results').innerHTML,/Atlas recheck/)
}
console.log('PASS: bilingual scheduled filter, list, details, history, due-without-start, retained independent work, vacant desks and confirmed return')
