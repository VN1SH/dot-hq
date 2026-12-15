'use strict'
const $=(q,root=document)=>root.querySelector(q)
const $$=(q,root=document)=>[...root.querySelectorAll(q)]
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const POS=[[240,115],[94,161],[385,161],[171,238],[309,238]]
const tones=['#83f4d6','#ffbb82','#aab2ff','#ffc0cd','#94dafa','#d3a7ed','#f5d980']
const tonesByStatus={running:'#73ecd2',queued:'#a6b9ff',waiting:'#ffce82',blocked:'#ff9d78',completed:'#88c4ff',failed:'#ff8f9a',cancelled:'#b6b7ca',unknown:'#b5bfd6'}
let STATUS
function refreshLabels(){STATUS=Object.fromEntries(Object.entries(tonesByStatus).map(([k,color])=>[k,[tr(k),color]]))}
// Small stepped glyphs drawn on a 24-unit grid for this office.
const paths={
 office:'M2 20h20M4 20V9h3V4h9v5h4v11M8 13h1M15 13h1M11 20v-4h2v4M11 8h2',
 control:'M3 4h18v16H3zM3 9h18M9 9v11M13 13h4M13 16h2',
 history:'M4 12V7h3V4h10v3h3v10h-3v3H8M1 9l3 3 3-3M12 8v5h4',
 refresh:'M3 10V7h3V4h11l3 3M15 7h5V2M21 14v3h-3v3H7l-3-3M9 17H4v5',
 help:'M3 8h2V5h3V3h8v2h3v3h2v8h-2v3h-3v2H8v-2H5v-3H3zM12 8v1M10 12h2v4h2',
 close:'M5 5h2v2h2v2l6 6h2v2h2v2M19 5h-2v2h-2v2l-6 6H7v2H5v2',
 search:'M3 7h2V5h2V3h6v2h2v2h2v6h-2v2h-2v2H7v-2H5v-2H3zM15 15l6 6M8 8h2',
 file:'M5 3h10v3h3v3h2v12H5zM13 6v5h4M9 14h5M9 17h7',
 pause:'M6 5h3v14H6zM15 5h3v14h-3z',play:'M6 4h3v2h3v2h3v2h4v4h-4v2h-3v2H9v2H6z',
 expand:'M3 9V4h6M15 4h6v5M3 15v5h6M15 20h6v-5M9 9h6v6H9z'
}
const icon=(name,size=18)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>'
const bot=tone=>'<span class="avatar" style="--tone:'+tone+'"><svg width="25" height="25" viewBox="0 0 24 24" aria-hidden="true" shape-rendering="crispEdges" fill="currentColor"><path d="M11 2h2v4h-2zM5 6h14v2h2v11h-2v2H5v-2H3V8h2zM1 10h2v6H1zm20 0h2v6h-2z"/><path fill="#1e2944" d="M6 10h12v7H6z"/><path fill="currentColor" d="M8 12h2v3H8zm6 0h2v3h-2z"/></svg></span>'

$('#help').innerHTML=icon('help',20)
let view='office',demo=false,raw=[],tasks=[],events=[],members=[],onDuty=[],visible=[],colorMap=new Map(),floor=0,stopDraw=()=>{}
let paused=matchMedia('(prefers-reduced-motion:reduce)').matches, focusTask=null, busy=false, fault=false, loaded=false,hasMore=false,offset=0,revision=0
let filter='all',query='',limit=35,redrawOnClose=false
const now=()=>demo?Date.parse('2026-06-08T10:36:00Z'):Date.now()
function fmt(value,mode='dateTime'){return uiDate(value,mode,lang)}
function age(value){
  if(!value)return tr('noReport')
  const mins=Math.floor((now()-Date.parse(value))/60000)
  if(mins<0||mins>=1440)return fmt(value,'short')
  if(!mins)return tr('justNow')
  return new Intl.RelativeTimeFormat(lang).format(-Math.floor(mins<60?mins:mins/60),mins<60?'minute':'hour')
}
function stale(t){return ['running','waiting','queued','blocked'].includes(t.status)&&now()-Date.parse(t.occurred_at)>1800000}
function status(t){
  const [title,tone]=STATUS[t.status]||STATUS.unknown
  return '<span class="status" style="--tone:'+tone+'"><i class="light"></i>'+(t.placeholder?(fault&&!demo?tr('unknown'):!loaded&&!demo?tr('loading'):tr('noReport')):title)+'</span>'
}
const toneOf=who=>colorMap.get(who)||tones[0]
const agentName=who=>'<span class="agent">'+bot(toneOf(who))+'<span class="cut">'+esc(who)+'</span></span>'
function mbar(t){
  return '<div class="meter"><div class="summary"><span>'+tr('progress')+'</span><span>'+progressLabel(t)+'</span></div>'+(t.progress==null?'':'<div class="track"><i style="width:'+Number(t.progress)+'%;--tone:'+STATUS[t.status][1]+'"></i></div>')+'</div>'
}
function elapsed(s){return uiDuration(s,lang)}
function metric(v){return esc(uiMetric(v,lang))}
// Keep the history hierarchy separate from the people represented by desks.
// An unknown or terminal snapshot is not evidence that someone is at work.
const seated=t=>['running','queued','waiting','blocked'].includes(t.status)
function projectDesks(){
  const current=new Map()
  // tasks is already newest-first, one latest snapshot per task. Prefer
  // actual execution to any newer pending item for the same agent.
  for(const t of tasks){
    if(!seated(t))continue
    const selected=current.get(t.agent)
    if(!selected||(selected.status!=='running'&&t.status==='running'))current.set(t.agent,t)
  }
  onDuty=members.filter(m=>m.agent==='Dot'||current.has(m.agent))
    .map(m=>({...(current.get(m.agent)||m),level:m.level}))
  const floors=Math.max(1,Math.ceil((onDuty.length-1)/4))
  floor=Math.max(0,Math.min(floor,floors-1))
  const team=onDuty.slice(floor*4+1,floor*4+5)
  // Keep worker-2 at the right-hand desk even when worker-1 finishes. Sparse
  // entries draw empty furniture without a placeholder character or button.
  visible=[onDuty[0]]
  for(const t of team){
    if(t.agent==='worker-1')visible[1]=t
    if(t.agent==='worker-2')visible[2]=t
  }
  for(const t of team){
    if(t.agent==='worker-1'||t.agent==='worker-2')continue
    let index=1
    while(visible[index])index++
    visible[index]=t
  }
  visible=visible.map(t=>({...t,color:STATUS[t.status][1],tone:toneOf(t.agent)}))
}
function syncData(){
  const indexed=new Map()
  events=(demo?localDemo(lang):raw).slice().sort((a,b)=>Date.parse(b.occurred_at)-Date.parse(a.occurred_at))
  for(const t of events)if(!indexed.has(t.task_id))indexed.set(t.task_id,t)
  tasks=[...indexed.values()]
  const byAgent=new Map()
  for(const t of tasks)if(!byAgent.has(t.agent))byAgent.set(t.agent,t)
  const dot=byAgent.get('Dot')||{agent:'Dot',status:'unknown',placeholder:true}
  byAgent.set('Dot',dot)
  const visited=new Set()
  members=[]
  function add(t,lvl){
    if(visited.has(t.agent))return
    visited.add(t.agent)
    members.push({...t,level:lvl})
    for(const a of byAgent.values())if(a.parent===t.agent)add(a,lvl+1)
  }
  add(dot,0)
  for(const t of byAgent.values())if(!byAgent.has(t.parent))add(t,0)
  for(const t of byAgent.values())add(t,0)
  // Keep named desks stable across refreshes. Only represented task aliases
  // get a seat; previous aliases remain in their historical events.
  const order=new Map([['Dot',0],['worker-1',1],['worker-2',2]])
  members.sort((a,b)=>(order.get(a.agent)??3)-(order.get(b.agent)??3))
  colorMap=new Map(members.map((t,i)=>[t.agent,i?tones[1+(i-1)%(tones.length-1)]:tones[0]]))
  projectDesks()
}
const dataAttr=t=>t.placeholder?'data-help':'data-task="'+esc(t.task_id)+'"'
const roleFor=t=>t.agent==='Dot'?tr('supervisor'):tr('worker')
// Only an explicit marker in THIS snapshot conveys dispatch intent. It is
// never telemetry and never copied across assignments or hand-offs.
const assignment=uiAssignment
const modelLabel=t=>uiModel(t,lang,demo)
const modelFor=t=>esc(modelLabel(t))
function workerLabel(t,i){
  const [x,y]=POS[i]
  const plainName=t.agent==='Dot'?'Dot · '+tr('supervisor'):t.agent+(t.status==='running'?'':' · '+STATUS[t.status][0])
  const description=[t.agent==='Dot'?plainName:t.agent,t.title||tr('empty'),t.placeholder?'':modelLabel(t),STATUS[t.status][0]].join(' · ')
  const callout=t.placeholder?'':'<span class="callout"><span class="who"><i class="light"></i><strong class="cut">'+esc(plainName)+'</strong><span class="job cut">'+esc(t.title)+'</span></span><span class="model cut'+(t.model||assignment(t)?'':' missing')+'">'+modelFor(t)+'</span></span>'
  return '<button class="actor seat-'+i+(t.placeholder?'':' reported')+'" '+dataAttr(t)+' data-person="'+esc(t.agent)+'" title="'+esc(description)+'" aria-label="'+esc(description)+'" style="left:'+x/4.8+'%;top:'+y/2.94+'%;--tone:'+t.color+';--actor:'+t.tone+'"><span class="tag"><i class="light"></i><span class="cut">'+esc(plainName)+'</span></span>'+callout+'</button>'
}
function memberCard(t){
  const extra=tasks.filter(v=>v.agent===t.agent&&seated(v)&&v.task_id!==t.task_id).length
  const context=t.parent&&t.parent!=='Dot'?'<span class="caption leader">'+tr('parent')+' · '+esc(t.parent)+'</span>':''
  const actor='<span class="identity">'+agentName(t.agent)+'<span class="role">'+roleFor(t)+'</span>'+(extra>0?'<span class="more">+'+extra+'</span>':'')+'</span>'
  const title=t.placeholder?tr('empty'):esc(t.title)
  const model=t.placeholder?'':'<span class="caption model'+(t.model||assignment(t)?'':' missing')+'">'+modelFor(t)+'</span>'
  const last=stale(t)?'<span class="caption caution">'+tr('reportedAt')+' '+fmt(t.occurred_at,'short')+'</span>':''
  return '<button class="member '+(t.level?'childAgent':'')+'" style="--actor:'+toneOf(t.agent)+'" '+dataAttr(t)+' data-person="'+esc(t.agent)+'"><span class="line">'+actor+status(t)+'</span>'+context+'<strong class="caption title-text">'+title+'</strong>'+model+last+'</button>'
}
function showRoom(){
  const numFloors=Math.max(1,Math.ceil((onDuty.length-1)/4))
  const n=tasks.length
  const emptyTitle=fault&&!demo?tr('errorTitle'):!loaded&&!demo?tr('loadingReports'):tr('emptyTitle')
  const emptyCaption=fault&&!demo?tr('errorHint'):!loaded&&!demo?tr('soon'):tr('emptyHint')
  const toolbar=(n?'<span class="counter">'+tr('reported')+' <b>'+n+'</b></span><span class="split"></span><span class="counter">'+tr('running')+' <b>'+tasks.filter(t=>t.status==='running').length+'</b></span>':'<span>'+(fault&&!demo?tr('noState'):!loaded&&!demo?tr('loadingShort'):tr('waitingFirst'))+'</span>')
  return '<div class="grid"><section class="panel room" aria-label="'+tr('panorama')+'"><div class="floor"><canvas width="480" height="294" aria-hidden="true"></canvas>'+visible.map(workerLabel).join('')+'</div><div class="desk-controls">'+toolbar+'<span class="spacer"></span>'+(numFloors>1?'<button id="floor" class="mini">'+tr('floor')+' '+(floor+1)+' / '+numFloors+'</button>':'')+'<button id="pause" class="mini" aria-label="'+(paused?tr('resume'):tr('pause'))+'" title="'+(paused?tr('resume'):tr('pause'))+'">'+icon(paused?'play':'pause')+'</button></div></section>'+
  '<section class="panel roster"><div class="head"><h2>'+tr('desks')+'</h2><span>'+(n?tr('deskRule'):fault&&!demo?tr('unknownState'):!loaded&&!demo?tr('loading'):tr('emptyView'))+'</span></div><div class="members"><div class="list">'+onDuty.map(memberCard).join('')+(!n?'<div class="empty"><strong>'+emptyTitle+'</strong><p>'+emptyCaption+'</p><button class="link" data-demo>'+tr('enterDemo')+'</button></div>':'')+'</div></div><div class="bottom"><button class="link" data-view="control">'+tr('showAll')+'</button></div></section></div>'+
  '<section class="panel recent"><div class="head"><h2>'+tr('recent')+'</h2><button class="link" data-view="history">'+tr('allReports')+'</button></div>'+(events.length?'<div class="events">'+events.slice(0,4).map(t=>eventLine(t,true)).join('')+'</div>':'<div class="empty"><p>'+(fault?tr('recentError'):loaded?tr('noRecent'):tr('loadingReports'))+'</p></div>')+'</section>'
}
function eventLine(t,recent=false){
  return '<button class="event" '+dataAttr(t)+'><time datetime="'+esc(t.occurred_at)+'">'+fmt(t.occurred_at,recent?'short':'clock')+'</time>'+agentName(t.agent)+'<div class="what"><span class="cut">'+esc(t.title)+'</span>'+(t.step||t.summary?'<small class="cut">'+esc(t.step||t.summary)+'</small>':'')+'</div>'+status(t)+'</button>'
}
function controls(){
  return '<div class="headingFilters"><div class="filter" id="filters"></div><label class="search">'+icon('search')+'<input type="search" id="search" maxlength="110" value="'+esc(query)+'" aria-label="'+tr('search')+'" placeholder="'+tr('searchHint')+'"></label></div><div id="results"></div>'
}
function showResults(){
  const history=view==='history',source=history?events:tasks
  const items=source.filter(t=>!query.trim()||[t.title,t.agent,t.parent,t.step,t.category,t.model,modelLabel(t),t.summary,t.task_id].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const keys=['all',...Object.keys(STATUS).filter(k=>items.some(t=>t.status===k)||k===filter)]
  $('#filters').innerHTML=keys.map(k=>'<button class="chip" data-filter="'+k+'" aria-pressed="'+(k===filter)+'">'+(k==='all'?tr('all'):STATUS[k][0])+'<b>'+(k==='all'?items.length:items.filter(t=>t.status===k).length)+'</b></button>').join('')
  const found=items.filter(t=>filter==='all'||t.status===filter)
  let html=''
  if(!found.length)html='<section class="panel empty"><strong>'+(query||filter!=='all'?tr('noMatch'):fault&&!demo?tr('errorTitle'):!loaded&&!demo?tr('loadingReports'):tr('emptyTitle'))+'</strong>'+(query||filter!=='all'?'<button class="link" data-reset>'+tr('clearFilter')+'</button>':'<button class="link" data-demo>'+tr('demoData')+'</button>')+'</section>'
  else if(history){
    const grouped=new Map()
    for(let t of found.slice(0,limit)){const k=fmt(t.occurred_at,'day');if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(t)}
    html=[...grouped.entries()].map(([k,list])=>'<section class="panel history"><h2 class="historyDay">'+k+'</h2>'+list.map(t=>eventLine(t)).join('')+'</section>').join('')
  }else{
    html='<div class="cards">'+found.slice(0,limit).map(t=>'<button class="panel task" '+dataAttr(t)+'><div class="cardHead">'+agentName(t.agent)+status(t)+'</div><strong>'+esc(t.title)+'</strong><span class="task-model">'+modelFor(t)+'</span><p>'+esc(t.step||t.summary||tr('noStep'))+'</p>'+mbar(t)+'<div class="tray"><span>'+tr('totalTokens')+' · '+(t.tokens?.total==null?tr('missing'):metric(t.tokens.total))+'</span><span class="'+(stale(t)?'caution':'')+'">'+fmt(t.occurred_at,'short')+'</span></div></button>').join('')+'</div>'
  }
  if(found.length>limit)html+='<button class="outline load" data-more>'+tr('showMore')+'</button>'
  else if(!demo&&hasMore)html+='<button class="outline load" data-older>'+tr('oldReports')+'</button>'
  $('#results').innerHTML=html
}
function stamp(){
  const t=events[0]
  return (demo?'<span class="caution">'+tr('stampDay')+'</span>':(t?'<span title="'+fmt(t.occurred_at)+'">'+tr('lastUpdated')+' '+fmt(t.occurred_at,'short')+'</span>':'<span>'+(fault?tr('loadFailed'):loaded?tr('noUpdates'):tr('loadingShort'))+'</span>')+'<button class="icon" title="'+tr('refresh')+'" aria-label="'+tr('refresh')+'" id="refresh" '+(busy?'disabled':'')+'>'+icon('refresh')+'</button>')
}
function render(){
  stopDraw()
  refreshLabels()
  syncData()
  $$('nav button').forEach(b=>{b.innerHTML=icon(b.dataset.view)+tr(b.dataset.view)})
  $('nav').setAttribute('aria-label',tr('nav'))
  $('#language').textContent=lang==='en'?'简中':'EN'
  $('#language').setAttribute('lang',lang==='en'?'zh-CN':'en')
  $('#language').setAttribute('aria-label',tr(lang==='en'?'switchZh':'switchEn'))
  $('#language').title=tr(lang==='en'?'switchZh':'switchEn')
  $('#help').title=tr('dataGuide')
  $('#help').setAttribute('aria-label',tr('dataGuide'))
  $('#zone').textContent=tr('zone')
  $('meta[name=description]').setAttribute('content',tr('metaDesc'))
  document.title='Dot HQ · '+tr(view)
  $$('nav button').forEach(b=>b.dataset.view===view?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'))
  $('#demo').setAttribute('aria-pressed',demo)
  $('#demo').textContent=demo?tr('exitDemo'):tr('demo')
  $('#banner').hidden=!(demo||fault||(!demo&&hasMore))
  $('#banner').innerHTML=demo?'<div class="demo-tag">'+icon('help')+tr('demoTag')+'</div>':(fault?'<div class="problem"><span>'+(loaded?tr('errorStale'):tr('errorRead'))+'</span><button class="link" id="retry">'+tr('retry')+'</button></div>':'')+(hasMore?'<div class="demo-tag">'+tr('partial')+'<button class="link" data-older>'+tr('older')+'</button></div>':'')
  $('#heading').textContent=tr(view)
  $('#stamp').innerHTML=stamp()
  $('#page').innerHTML=view==='office'?showRoom():controls()
  $('#basis').innerHTML=demo?tr('demoFooter'):tr('footer')
  if(view==='office'){
    stopDraw=office($('canvas'),visible,paused)
    const membersUI=$$('[data-person]')
    for(const b of membersUI)for(const e of ['pointerenter','pointerleave','focus','blur'])b.addEventListener(e,()=>membersUI.forEach(a=>{if(a.dataset.person===b.dataset.person)a.classList.toggle('lit',e==='pointerenter'||e==='focus')}))
  }else{
    showResults()
    $('#search').addEventListener('input',e=>{query=e.target.value;limit=35;showResults()})
  }
}
function dl(pairs){return '<dl>'+pairs.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+v+'</dd>').join('')+'</dl>'}
function section(title,body){return '<div class="section">'+(title?'<h3>'+esc(title)+'</h3>':'')+body+'</div>'}
function showSheet(title,body){
  const sheet=$('#sheet')
  $('#detail').innerHTML='<div class="top"><h2 id="detailTitle">'+esc(title)+'</h2>'+(demo?'<span class="caution">'+tr('demoTitle')+'</span>':'')+'<button id="close" class="icon" aria-label="'+tr('close')+'">'+icon('close')+'</button></div>'+body
  if(!sheet.open)sheet.showModal()
  sheet.scrollTop=0
  $('#close').focus({preventScroll:true})
}
function help(){
  focusTask=null
  const sections=['guideSource','guideTime','guideOffice','guideModel','guideUsage','guideDemo']
  showSheet(tr('dataGuide'),sections.map(k=>section(tr(k),'<p>'+tr(k+'Text')+'</p>')).join(''))
}
function taskInfo(t,history){
  const carried=[]
  // Only published task-level metadata is eligible. Never merge model, agent,
  // instructions, progress, dates of execution or usage from another snapshot.
  function stable(key,label){
    if(Object.hasOwn(t,key))return t[key]
    const prior=history.find(e=>e.task_id===t.task_id&&Object.hasOwn(e,key))
    if(prior?.[key]!=null)carried.push(label)
    return prior?.[key]
  }
  const created=stable('created_at',tr('created'))
  const priority=stable('priority',tr('priority')),category=stable('category',tr('category'))
  const queued=t.status==='queued'
  const terminal=['completed','cancelled','failed'].includes(t.status)
  const start=t.started_at?fmt(t.started_at):queued?tr('toStart'):tr('startNotConfirmed')
  const finish=t.finished_at?fmt(t.finished_at):terminal?tr('endNotConfirmed'):seated(t)?tr('unfinished'):tr('toConfirm')
  let duration=queued?tr('noClock'):!t.started_at?tr('noStart'):terminal?tr('noEnd'):tr('noDuration')
  let label=tr('duration'),note=''
  if(t.started_at&&!queued){
    const end=t.finished_at?Date.parse(t.finished_at):t.status==='running'?now():NaN
    const seconds=Math.floor((end-Date.parse(t.started_at))/1000)
    if(Number.isFinite(seconds)&&seconds>=0){
      duration=elapsed(seconds)
      label=t.finished_at?tr('totalTime'):tr('runningTime')
      note=t.finished_at?tr('totalNote'):tr('runningNote')
    }else if(Number.isFinite(seconds))duration=tr('clockSkew')
    else if(['waiting','blocked'].includes(t.status))duration=tr('unfinished')
  }
  const rows=[[tr('taskId'),esc(t.task_id)],[tr('agent'),esc(t.agent)],[tr('supervisor'),esc(t.parent||(t.agent==='Dot'?tr('self'):tr('notSpecified')))],[tr('model'),modelFor(t)],[tr('priority'),priority?esc(priority):tr('notSpecified')],[tr('category'),category?esc(category):tr('uncategorized')],[tr('created'),created?fmt(created):tr('noCreated')],[tr('start'),start],[tr('end'),finish],[label,duration]]
  if(t.elapsed_seconds!=null)rows.push([tr('reportedTime'),elapsed(t.elapsed_seconds)])
  return dl(rows)+(note?'<p class="small">'+note+'</p>':'')+(carried.length?'<p class="small">'+tr('carried')+carried.join(lang==='en'?', ':'、')+(lang==='en'?'.':'。')+'</p>':'')
}
function tokenInfo(t){
  if(!t.tokens||!Object.values(t.tokens).some(v=>v!=null))return '<p>'+tr('noTokens')+'</p>'
  const rows=[[tr('input'),'input'],[tr('output'),'output'],[tr('cached'),'cached'],[tr('reasoning'),'reasoning'],[tr('total'),'total']]
  return dl(rows.map(([label,key])=>[label,t.tokens[key]==null?tr('missing'):metric(t.tokens[key])]))+'<p class="small">'+tr('tokenNote')+'</p>'
}
function progressLabel(t){
  return t.progress!=null?esc(t.progress)+'%':t.status==='queued'?tr('toStart'):t.status==='completed'?tr('noPct'):tr('noProgress')
}
function showDetail(id){
  const t=tasks.find(v=>v.task_id===id)
  if(!t)return
  focusTask=id
  const others=tasks.filter(i=>i.agent===t.agent&&i.task_id!==id)
  const up=members.find(a=>a.agent===t.parent)
  const children=members.filter(a=>a.parent===t.agent&&a.agent!==t.agent)
  const related=events.filter(e=>e.task_id===id)
  function personLink(item){return '<button class="child" '+dataAttr(item)+'>'+agentName(item.agent)+status(item)+'</button>'}
  let html=section('','<div class="cardHead">'+agentName(t.agent)+status(t)+'</div><h3 class="hero">'+esc(t.title)+'</h3>'+
    '<small class="'+(stale(t)?'caution':'')+'">'+tr('reportedAt')+' '+fmt(t.occurred_at)+'</small>'+(stale(t)?'<p><span class="caution">'+tr('stale')+'</span></p>':'')+
    mbar(t)+(t.summary?'<p><strong>'+tr('taskSummary')+'</strong> · '+esc(t.summary)+'</p>':''))
  const steps=(key,items)=>items?.length?'<h3 class="subtitle">'+key+'</h3><ul>'+items.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul>':''
  html+=section(tr('step'),'<p>'+(t.step?esc(t.step):t.status==='queued'?tr('pending'):seated(t)?tr('pendingStep'):tr('unrecordedStep'))+'</p>'+steps(tr('done'),t.done)+steps(tr('next'),t.next))
  html+=section(tr('taskInfo'),taskInfo(t,related))
  html+=section(tr('relations'),(t.parent?'<div class="small">'+tr('parent')+'</div>'+(up?personLink(up):'<p>'+esc(t.parent)+' · '+tr('emptyView')+'</p>'):'<p>'+(t.agent==='Dot'?tr('self'):tr('noBoss'))+'</p>')+(children.length?'<div class="small">'+tr('children')+'</div>'+children.map(personLink).join(''):'')+(others.length?'<h3 class="subtitle">'+tr('otherTasks')+'</h3>'+others.map(a=>'<button class="child" '+dataAttr(a)+'><span>'+esc(a.title)+'</span>'+status(a)+'</button>').join(''):''))
  html+=section(tr('tokens'),tokenInfo(t))
  if(t.tools?.length)html+=section(tr('tools'),dl(t.tools.map(v=>[v.name,metric(v.count)+(lang==='en'&&v.count===1?' call':tr('calls'))])))
  html+=section(tr('files'),t.files?.length?t.files.map(f=>'<div class="file">'+icon('file')+(f.url?'<a href="'+esc(f.url)+'" rel="noreferrer noopener" target="_blank">'+esc(f.name)+'</a>':'<span>'+esc(f.name)+'</span><span class="small">'+tr('noLink')+'</span>')+'</div>').join(''):'<p>'+tr('noFiles')+'</p>')
  html+=section(tr('reports'),related.map(e=>'<div class="ev" style="--tone:'+STATUS[e.status][1]+'"><div class="summary"><span>'+STATUS[e.status][0]+'</span><span>'+progressLabel(e)+'</span></div><time>'+fmt(e.occurred_at)+'</time>'+(e.step?'<p>'+esc(e.step)+'</p>':'')+(e.summary&&e.summary!==e.step?'<p>'+esc(e.summary)+'</p>':'')+'</div>').join('')+(!demo&&hasMore?'<p class="small">'+tr('partialTask')+'</p>':''))
  showSheet(tr('details'),html)
}
$('#sheet').addEventListener('click',e=>{if(e.target===$('#sheet')&&e.clientX<$('#sheet').getBoundingClientRect().left)$('#sheet').close()})
$('#sheet').addEventListener('close',()=>{focusTask=null;if(redrawOnClose){redrawOnClose=false;render()}})
function reset(){query='';filter='all';limit=35;floor=0}
document.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b)return
  const d=b.dataset
  if(b.id==='language'){lang=applyLanguage(globalThis,lang==='en'?'zh-CN':'en',true);render();$('#language').focus({preventScroll:true})}
  else if(d.view){view=d.view;reset();render()}
  else if(d.task)showDetail(d.task)
  else if(b.id==='help'||'help'in d)help()
  else if(b.id==='close')$('#sheet').close()
  else if(b.id==='demo'||'demo'in d){
    demo=!demo;reset();render()
    if(!demo)refresh()
  }
  else if(b.id==='floor'){floor=(floor+1)%Math.ceil((onDuty.length-1)/4);render()}
  else if(b.id==='pause'){paused=!paused;render();$('#pause')?.focus({preventScroll:true})}
  else if(['refresh','retry'].includes(b.id))refresh()
  else if(d.filter){filter=d.filter;limit=35;showResults()}
  else if('reset'in d){reset();render()}
  else if('more'in d){limit+=35;showResults()}
  else if('older'in d)refresh(true)
})
async function refresh(older=false){
  if(busy||demo)return
  busy=true
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000)
  const btn=$('#refresh')
  if(btn)btn.disabled=true
  try{
    const r=await fetch('/api/state'+(older?'?offset='+offset:''),{cache:'no-store',credentials:'same-origin',redirect:'error',signal:controller.signal})
    if(!r.ok)throw Error()
    const result=await r.json()
    if(!Array.isArray(result.reports)||typeof result.more!=='boolean')throw Error()
    const wasFault=fault
    const same=loaded&&!older&&revision===result.revision&&!wasFault
    loaded=true;fault=false
    if(!same){
      const rows=older?[...raw,...result.reports]:result.reports
      raw=[...new Map(rows.map(t=>[t.report_id,t])).values()]
      offset=(older?offset:0)+result.reports.length
      hasMore=result.more
      if(!older)revision=result.revision
      if(!demo){if($('#sheet').open)redrawOnClose=true;else {render();openAnchor()}}
    }else if(!demo&&btn){btn.disabled=false;if($('#sheet').open)redrawOnClose=true;else if(!document.activeElement?.closest?.('input,button')&&window.scrollY<30)render()}
  }catch{
    fault=true
    if(!demo){if($('#sheet').open)redrawOnClose=true;else render()}
  }finally{
    clearTimeout(timeout)
    busy=false
    if(!demo){const b=$('#refresh');if(b)b.disabled=false}
  }
}
let anchorConsumed=false
function openAnchor(){
  const target=/^#task=([a-zA-Z0-9][a-zA-Z0-9_-]{0,63})$/.exec(location.hash)
  if(!anchorConsumed&&target&&tasks.some(t=>t.task_id===target[1])){anchorConsumed=true;showDetail(target[1])}
}
render()
refresh()
setInterval(()=>{if(!demo&&!document.hidden&&!$('#sheet').open&&!$('#search')?.matches(':focus')&&!document.activeElement?.closest?.('button:focus-visible'))refresh()},60000)

