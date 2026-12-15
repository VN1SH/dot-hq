// A standalone, local-only UI locale. Never transform labels reported by users.
const LANGUAGE_KEY='dot-hq.ui.language.v1'
const supported=value=>value==='zh-CN'||value==='en'
function detectLanguage(tag){
  return /^zh(?:[-_]|$)/i.test(String(tag||'').trim())?'zh-CN':'en'
}
function localePreference(host){
  let selected
  try {selected=host.localStorage.getItem(LANGUAGE_KEY)} catch {}
  if(supported(selected))return selected
  return detectLanguage(host.navigator?.languages?.[0]||host.navigator?.language)
}
function applyLanguage(host,selected,remember=false){
  const target=supported(selected)?selected:localePreference(host)
  if(remember)try{host.localStorage.setItem(LANGUAGE_KEY,target)}catch{}
  if(host.document?.documentElement)host.document.documentElement.lang=target
  return target
}
function uiDate(value,mode,lang){
  if(!value)return lang==='en'?'Not reported':'未上报'
  const d=new Date(value)
  if(!Number.isFinite(+d))return lang==='en'?'Unknown date':'日期未知'
  const withTime=mode!=='day'
  const withDate=mode!=='clock'
  // Preserve a single explicit time basis across user-selected languages.
  const options={timeZone:'Asia/Shanghai',...(withDate?{month:lang==='en'?'short':'2-digit',day:'2-digit',...(mode!=='short'?{year:'numeric'}:{})}:{}),...(withTime?{hourCycle:'h23',hour:'2-digit',minute:'2-digit',...(mode==='dateTime'?{second:'2-digit'}:{})}:{})}
  return new Intl.DateTimeFormat(lang==='en'?'en-GB':'zh-CN',options).format(d)
}
function uiDuration(seconds,lang){
  if(seconds==null||!Number.isFinite(seconds)||seconds<0)return lang==='en'?'Not reported':'未上报'
  const [h,m,s]=[Math.floor(seconds/3600),Math.floor(seconds%3600/60),Math.floor(seconds%60)]
  return lang==='en'?[h?h+'h':'',h||m?m+'m':'',s+'s'].filter(Boolean).join(' '):[h?h+' 小时':'',h||m?m+' 分':'',s+' 秒'].filter(Boolean).join(' ')
}
function configuration(t){
  const summary=t.summary||''
  if((summary.match(/派活配置|Dispatch configuration/ig)||[]).length!==1)return null
  // Parse a specific metadata field, never an arbitrary mention of a caveat.
  const m=/(^|[。！？；;，,\s])(?:派活配置|Dispatch configuration)\s*[：:]\s*([A-Za-z0-9](?:[A-Za-z0-9._+· /-]{0,69}[A-Za-z0-9+])?)(?:\s*[（(]\s*(?:非实测|not measured)\s*[）)](?=$|[\s。！；;，,.])|(?=\s*(?:$|[。！；;，,]|\.(?:\s|$))))/iu.exec(summary)
  if(!m)return null
  const name=m[2].trim().replace(/\s*[\/·]\s*/g,' ').replace(/\s+/g,' ')
  if(/^(?:unknown|null|none|n ?a)$/i.test(name))return null
  const head=summary.slice(0,m.index+m[1].length).trimEnd()
  const tail=summary.slice(m.index+m[0].length).replace(/^\s*[。！；;，,.]?\s*/u,'')
  return {name,text:(head+(head&&tail&&/[a-z0-9.]/i.test(head.at(-1))?' ':'')+tail).trim()}
}
function uiAssignment(t){return configuration(t)?.name||''}
function uiSummary(t){return configuration(t)?.text??t.summary??''}
function uiModel(t,lang){
  return t.model||uiAssignment(t)||(lang==='en'?'Model not recorded':'模型未记录')
}
function uiMetric(value,lang){
  return value==null?(lang==='en'?'Not provided':'未提供'):typeof value==='number'?value.toLocaleString(lang==='en'?'en-GB':'zh-CN'):String(value)
}
const I18N={
  rename: ["编辑名字", "Edit names"],
  nameIntro: ["保存后可直接告诉主 Dot：“让 名字 做任务”。名字指向固定编号，不会创建代理或更换执行者。", "Save a name, then tell Dot “Ask Name to do the task”. A name refers to a fixed slot. Renaming does not create or replace a worker."],
  nameRules: ["使用 1–16 个汉字、英文字母、数字、短横线或下划线，汉字或字母开头。名称不区分大小写。", "Use 1–16 Chinese characters, English letters, digits, hyphens or underscores. Start with a Chinese character or letter. Names are case-insensitive."],
  restoreName: ["恢复", "Reset"],
  saveNames: ["保存名字", "Save names"],
  nameSaving: ["正在保存…", "Saving…"],
  nameSaved: ["已保存。任务历史仍保留上报时的名称。", "Saved. Earlier reports keep their original names."],
  nameDuplicate: ["名字重复，请给每位执行者不同的名字。", "Use a different name for each worker."],
  nameReserved: ["名称已被占用或保留，请更换。", "That name is reserved or already in use."],
  nameInvalid: ["格式不符合要求，请检查每个名字。", "Check the format of each name."],
  nameConflict: ["另一页面已更改名字。请关闭并刷新后再编辑。", "Names changed elsewhere. Close and refresh before editing."],
  nameError: ["保存未确认，请刷新核对后再试。", "Save not confirmed. Refresh to verify before retrying."],
  slotRelated: ["同一编号的其他任务", "Other tasks for this slot"],
  nameOrigin: ["当前名称按编号显示，历史报告保留原名。", "Current names label slots. Past reports retain their original names."],
  office: ["办公室", "Office"],
  control: ["指挥中心", "Task board"],
  history: ["时间线", "Timeline"],
  nav: ["视图", "Views"],
  lang: ["界面语言", "Interface language"],
  switchEn: ["切换为英文", "Switch to English"],
  switchZh: ["切换为简体中文", "Switch to Simplified Chinese"],
  demo: ["查看演示", "Try demo"],
  exitDemo: ["退出演示", "Exit demo"],
  dataGuide: ["数据说明", "About the data"],
  refresh: ["重新读取报告", "Refresh reports"],
  retry: ["重试", "Retry"],
  pause: ["暂停动画", "Pause animation"],
  resume: ["播放动画", "Resume animation"],
  floor: ["换层", "Next floor"],
  role: ["角色", "Role"],
  supervisor: ["主管", "Lead"],
  worker: ["执行", "Worker"],
  parent: ["上级", "Supervisor"],
  children: ["下级", "Team"],
  otherTasks: ["同一成员的其他任务", "Other tasks by this member"],
  empty: ["暂无任务报告", "No task reports"],
  unknown: ["未知", "Unknown"],
  running: ["进行中", "In progress"],
  queued: ["排队中", "Queued"],
  waiting: ["待确认", "Waiting for confirmation"],
  scheduled: ["定时续办", "Scheduled follow-up"],
  stageDone: ["本阶段已完成", "Stage complete"],
  scheduledAt: ["计划续办时间", "Scheduled follow-up time"],
  scheduledStopped: ["执行者已暂停，无需你确认。后续任务实际开工后才恢复。","The worker is paused. No confirmation is needed; work resumes only after a confirmed start."],
  schedulePassed: ["计划时间已过，尚未确认后续任务开工。","The scheduled time has passed; the follow-up has not been confirmed to start."],
  scheduledStep: ["本阶段已完成，等待定时续办","Stage complete; waiting for the scheduled follow-up"],
  taskStillOpen: ["任务未结束","Task still open"],
  stageDuration: ["已上报的阶段用时","Reported stage duration"],
  blocked: ["受阻", "Blocked"],
  completed: ["已完成", "Completed"],
  failed: ["失败", "Failed"],
  cancelled: ["已取消", "Cancelled"],
  all: ["全部", "All"],
  filters: ["状态筛选", "Filter by status"],
  reported: ["已报任务", "Tasks reported"],
  lastUpdated: ["最近上报", "Last report"],
  reportedAt: ["上报于", "Reported"],
  noReport: ["未上报", "Not reported"],
  loading: ["读取中", "Loading"],
  loadingReports: ["正在读取报告…", "Loading reports…"],
  waitingFirst: ["等待首份任务报告", "Waiting for the first report"],
  emptyTitle: ["还没有任务报告", "No reports yet"],
  emptyHint: ["这里只显示 Dot 主动上报的任务。空工位不代表没有工作在进行。", "Only tasks reported by Dot appear here. An empty desk does not mean there is no work."],
  emptyReports: ["任务上报后将显示在这里。", "Reports will appear here when available."],
  emptyView: ["暂无报告", "No reports"],
  errorTitle: ["暂时无法读取报告", "Reports unavailable"],
  serviceRead: ["暂时无法从服务器读取报告。请稍后重试。","Reports are temporarily unavailable. Try again shortly."],
  serviceHint: ["读取失败不代表没有任务。服务器暂时没有返回报告。","A failed request does not mean there are no tasks. The server did not return reports."],
  errorHint: ["读取失败不代表没有任务。请刷新或检查站点登录状态。", "A failed request does not mean there are no tasks. Refresh or check your sign-in."],
  errorRead: ["无法读取报告，请检查登录状态后重试。", "Could not load reports. Check your sign-in and try again."],
  errorStale: ["未能同步，保留上次读取的快照。", "Refresh failed. Showing the previous snapshot."],
  partial: ["仅统计已读取的报告。", "Counts include loaded reports only."],
  older: ["读取更早记录", "Load older reports"],
  partialTask: ["目前只显示已读取的记录，可关闭后继续读取较早报告。", "Only loaded reports are shown. Close this panel to load earlier records."],
  showMore: ["显示更多", "Show more"],
  enterDemo: ["进入演示办公室", "Open demo office"],
  panorama: ["办公室全景", "Office overview"],
  desks: ["当前工位", "At their desks"],
  deskRule: ["仅显示主管与未结任务", "Lead and ongoing work"],
  showAll: ["查看全部任务", "View all tasks"],
  recent: ["最近动态", "Recent activity"],
  allReports: ["全部记录", "All reports"],
  search: ["搜索任务或成员", "Search tasks or members"],
  searchHint: ["搜索任务、成员或步骤", "Find tasks, people or steps"],
  noMatch: ["没有匹配的记录", "No matching records"],
  clearFilter: ["清除筛选", "Clear filters"],
  close: ["关闭详情", "Close details"],
  details: ["任务详情", "Task details"],
  taskSummary: ["任务摘要", "Summary"],
  taskInfo: ["任务信息", "Task information"],
  step: ["当前步骤", "Current step"],
  done: ["已完成", "Done"],
  next: ["接下来", "Next steps"],
  pending: ["等待开工", "Waiting to start"],
  unrecordedStep: ["未记录步骤", "No step recorded"],
  noStep: ["未上报当前步骤", "Current step not reported"],
  pendingStep: ["当前步骤待确认", "Current step pending confirmation"],
  progress: ["任务进度", "Progress"],
  noProgress: ["未回报进度", "Progress not reported"],
  taskId: ["任务别名", "Task ID"],
  agent: ["执行者", "Assigned to"],
  self: ["主管本人", "Team lead"],
  notSpecified: ["未指定", "Unspecified"],
  model: ["模型", "Model"],
  priority: ["优先级", "Priority"],
  category: ["分类", "Category"],
  uncategorized: ["未分类", "Uncategorized"],
  created: ["创建时间", "Created"],
  start: ["开始时间", "Started"],
  end: ["结束时间", "Finished"],
  noCreated: ["创建时间未记录", "Creation time not recorded"],
  toStart: ["待开工", "Not started"],
  pushedTitle: ["外部记录", "External record"],
  estimateTitle: ["外部估算", "External estimate"],
  reportedTitle: ["任务报告", "Task report"],
  cutoff: ["统计截至", "Through"],
  nonePushed: ["暂无外部用量。", "No external usage received."],
  pushedNote: ["Dot HQ 只提供接收和显示接口，不内置任何 Token 查询或采集项目。仅接收外部授权的汇总数据，不提供或发起非官方 Token 查询；不是官方计费。两种来源不相加。", "Dot HQ only receives and displays authorized external summaries. It includes no token collectors or queries and does not provide or initiate unofficial token lookups. These figures are not official billing. Sources are never added together."],
  startNotConfirmed: ["未记录", "Not recorded"],
  endNotConfirmed: ["结束时间未确认", "End time unconfirmed"],
  unfinished: ["尚未结束", "Not finished"],
  toConfirm: ["待核实", "Unconfirmed"],
  noClock: ["尚未开始计时", "Not started"],
  noStart: ["缺少开工时间", "Start time missing"],
  noEnd: ["缺少结束时间", "End time missing"],
  noDuration: ["暂无法计算", "Not yet available"],
  duration: ["经过时间", "Elapsed"],
  totalTime: ["总历时", "Total elapsed"],
  runningTime: ["当前已过", "Elapsed so far"],
  reportedTime: ["报告用时", "Reported duration"],
  clockSkew: ["时间顺序待核实", "Check timestamp order"],
  totalNote: ["从确认开工到结束的自然时长，包含等待，不等于实际计算用时。", "Wall time between confirmed start and finish, including waiting. Not compute time."],
  runningNote: ["从确认开工到打开详情时的自然时长，包含等待，不等于实际计算用时。", "From the confirmed start until these details were opened. Includes waiting, not just compute time."],
  carried: ["来自本任务此前明确记录：", "Previously recorded for this task:"],
  relations: ["任务层级", "Task hierarchy"],
  directLead: ["直接主管","Direct supervisor"],
  responsible: ["本任务负责人","Task lead"],
  handledBy: ["执行者","Executor"],
  parentProject: ["上级任务","Parent task"],
  delegatedTasks: ["直接分派的子任务","Direct subtasks"],
  noTaskLink: ["未关联上级任务","No parent task linked"],
  unavailableParent: ["上级任务未载入或关系待核对","Parent not loaded or link unverified"],
  hierarchyMore: ["这里只显示已载入的任务。可在任务列表加载更早记录。","Only loaded tasks appear here. Load earlier reports from the task list."],
  routeGuide: ["主 Dot 负责全局沟通与交付。直接主管按每项任务的实际分派显示，只链接已明确记录的上级任务。","Dot coordinates communication and delivery. Each task shows its direct supervisor. Only explicitly reported task links are shown."],
  tokens: ["Token 用量", "Token usage"],
  totalTokens: ["Token 总量", "Total tokens"],
  input: ["输入", "Input"],
  output: ["输出", "Output"],
  total: ["总量", "Total"],
  cached: ["缓存", "Cached"],
  reasoning: ["推理", "Reasoning"],
  missing: ["未提供", "Not provided"],
  noTokens: ["未提供用量，不能视为零。", "No usage reported. Missing data does not mean zero."],
  tools: ["已报工具调用", "Reported tool calls"],
  files: ["交付文件", "Deliverables"],
  noFiles: ["未附交付文件", "No files attached"],
  noLink: ["未附链接", "No link attached"],
  openFile: ["打开文件", "Open file"],
  reports: ["报告记录", "Reports"],
  stale: ["已超过 30 分钟未更新，状态可能已变化。", "No update for over 30 minutes. Status may have changed."],
  justNow: ["刚刚", "Just now"],
  demoTag: ["当前是虚构演示，所有任务、模型和用量均为示例，不会写入个人记录。", "Fictional demo. These tasks, models and usage are examples and will not be saved."],
  demoTitle: ["演示", "Demo"],
  demoFooter: ["独立演示 · 非真实运行状态", "Demo only · Not real activity"],
  footer: ["仅含主动上报 · 非实时状态 · 每分钟复查", "Reported snapshots only · Not live · Checks every minute"],
  zone: ["北京时间 · UTC+8", "Beijing time · UTC+8"],
  guideSource: ["这些数据从哪里来？", "Where does this data come from?"],
  guideSourceText: ["这里展示主动提交的任务摘要和可选的授权用量汇总。不读取后台会话、聊天记录或设备日志。", "The page shows volunteered task reports and optional authorized usage summaries. The dashboard does not read background sessions, chats or device logs."],
  guideTime: ["什么时候更新？", "When does it update?"],
  guideTimeText: ["打开时读取已有报告；页面可见且未查看详情时，约每分钟复查。上报时间不是刷新时间。", "The page loads reports when opened, then checks roughly once a minute while visible with details closed. Report time is not refresh time."],
  guideOffice: ["怎样看办公室？", "How do desks work?"],
  guideOfficeText: ["主管使用独立工位。每层另有六个执行工位，超过六名执行者时可换层。执行者有未结任务且未停工等待定时续办时才占工位，优先显示执行中的任务。结束后仍可在指挥中心和时间线查看。动画不代表真实在线状态。", "The lead has a dedicated desk. Each floor seats six more workers. Use Next floor for larger teams. Workers with outstanding tasks keep a desk unless they are paused for a scheduled follow-up. Running tasks are shown first. Finished tasks stay on the board and timeline. Animation does not indicate real activity."],
  guideUsage: ["如何理解用量？", "What does usage mean?"],
  guideUsageText: ["Dot HQ 只提供接收和显示接口，不内置任何 Token 查询或采集项目。仅接收外部授权的汇总数据，不提供或发起非官方 Token 查询；不是官方计费。两种来源不相加。 未知不等于零，时长包含等待。", "Dot HQ only receives and displays authorized external summaries. It includes no token collectors or queries and does not provide or initiate unofficial token lookups. These figures are not official billing. Sources are never added together. Missing is not zero. Elapsed time includes waiting."],
  guideDemo: ["演示模式", "Demo mode"],
  guideDemoText: ["示例只在当前页面展示，不会提交到服务器或与真实记录合并。", "Examples appear on this page only. They are never submitted or combined with real reports."],
  unknownState: ["状态未知", "Status unknown"],
  noState: ["无法读取状态", "Status unavailable"],
  loadingShort: ["正在读取…", "Loading…"],
  soon: ["稍后将显示最近收到的报告。", "Recent reports will appear here."],
  noRecent: ["收到第一份报告后，动态会出现在这里。", "New reports will appear here."],
  recentError: ["暂时无法读取任务报告。", "Reports unavailable."],
  demoData: ["查看演示数据", "Try demo"],
  partialFeed: ["部分报告详情暂不可用","Some report details are temporarily unavailable"],
  oldReports: ["读取更早的报告", "Load earlier reports"],
  demoStamp: ["演示快照", "Demo snapshot"],
  loadFailed: ["读取失败", "Load failed"],
  noUpdates: ["暂无上报", "No updates"],
  noPct: ["已完成，未填写百分比", "Completed without a percentage"],
  tokenNote: ["只显示明确提供的数值，不推算或合计。", "Only reported values are shown. Missing values are not estimated or summed."],
  noBoss: ["未指定上级", "No supervisor specified"],
  calls: [" 次", " calls"],
  stampDay: ["演示快照 · 06-08 18:36", "Demo · 08 Jun 18:36"],
  metaDesc: ["在私人像素办公室查看 Dot 与团队上报的任务、进度和交付。", "Review tasks, progress and deliverables reported by Dot and its team in your private pixel office."],
}

let lang=applyLanguage(globalThis)
function tr(key){
  if(!Object.hasOwn(I18N,key))throw Error('Missing UI string: '+key)
  return I18N[key][lang==='en'?1:0]
}
