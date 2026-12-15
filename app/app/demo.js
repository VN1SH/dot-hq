// Keep fictional examples isolated from real reports. Never run this on user data.
function localDemo(language){
  const reports=[]
  const text=(zh,en)=>language==='en'?en:zh
  const coast=text('小岚','Lan'),cover=text('阿橙','Cora'),oldTown=text('小满','Mina'),park=text('星仔','Sky')
  const names=['Dot',coast,cover,oldTown,park]
  const titles=[text('整理城市散步手册','Plan a city walking guide'),text('绘制海边地图','Draw a coastal map'),text('敲定封面配色','Choose cover colors'),text('校对老城路线','Check the old town route'),text('整理公园照片','Curate park photos')]
  function add(id,time,status,progress,step,fields={}){
    reports.push({report_id:'ex-'+id+'-'+time,task_id:'ex-'+id,agent:names[id-1],title:titles[id-1],status,progress,step,occurred_at:'2026-06-08T'+time+':00+08:00',parent:id===1?null:'Dot',parent_task_id:id===1?null:id===5?'ex-2':'ex-1',...fields})
  }
  add(1,'18:34','running',68,text('合并三条街区路线与插画','Combine the three routes and illustrations'),{
    model:text('示例模型 A','Example model A'),category:text('项目统筹','Planning'),priority:text('高','High'),created_at:'2026-06-08T16:20:00+08:00',started_at:'2026-06-08T16:21:00+08:00',elapsed_seconds:7980,
    summary:text('海边、老城和公园三段已齐，封面还要确认。','The coast, old town and park sections are ready. The cover needs review.'),
    done:[text('确定路线与版式','Pick routes and layout'),text('收集各段插画','Gather illustrations')],next:[text('确认封面配色','Approve the cover palette'),text('导出最终手册','Export the final guide')],
    tokens:{input:8500,output:1800,reasoning:420,cached:3400,total:10300},tools:[{name:text('示例文档','Demo editor'),count:3}],files:[{name:text('城市散步手册（示例）.pdf','City walk (example).pdf')}]})
  add(2,'18:32','running',80,text('补充海岸步道标记','Add coastal trail markers'),{model:text('示例模型 B','Example model B'),tokens:{input:5200,output:1020},category:text('插画','Illustration'),done:[text('标出沿途观景台','Mark viewpoints')],next:[text('统一地图图例','Unify map legends')]})
  add(3,'18:30','waiting',50,text('两版草图已完成；等待更新后导出','Drafts complete; export after the update'),{wait_reason:'schedule',resume_at:'2026-06-09T06:45:00Z',summary:text('本阶段已结束，执行者暂停工作。','This stage is complete. The worker is paused.'),next:[text('更新后导出封面','Export the cover after the update')],files:[{name:text('封面配色对照.png','Cover comparison.png')}]})
  add(4,'18:27','completed',100,text('已复核 12 处地名','Checked 12 place names'),{model:text('示例模型 C','Example model C'),files:[{name:text('老城校对表.xlsx','Old town checklist.xlsx')}],finished_at:'2026-06-08T18:27:00+08:00',elapsed_seconds:2400})
  add(5,'18:25','blocked',null,text('缺少喷泉广场的照片授权','Awaiting permission for the fountain square photo'),{parent:coast,next:[text('等授权确认后再排版','Place the photo after permission is confirmed')]})
  add(2,'18:10','running',45,text('完成路线轮廓','Finished the route outlines'))
  add(4,'17:47','running',15,text('核对第一批地名','Check the first batch of place names'))
  add(1,'16:21','running',5,text('分配插画和校对任务','Assign illustration and review work'))
  add(1,'16:20','queued',0,text('等待分配','Awaiting assignment'))
  return reports
}
