/**
 * Optional producer-side adapter, not bundled in the Site.
 * supply callTool({name, arguments}) => Promise<{content, isError?}> from an
 * already authorized host. It must be scoped to the intended private instance.
 * Keep credentials, raw data and user identities out of this function.
 */
export async function pushUsage(callTool, approvedTaskId, summary) {
  const keys=['input','output','reasoning','cached','total']
  const allowed=['usage_id','task_id','authorization','source','as_of','tokens']
  const alias=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(s)&&!/[a-f0-9]{32,}/i.test(s)
  const valid=x=>x&&typeof x==='object'&&!Array.isArray(x)
  if(typeof callTool!=='function'||!valid(summary)||Object.keys(summary).some(k=>!allowed.includes(k))||
     !alias(approvedTaskId)||summary.task_id!==approvedTaskId||!alias(summary.usage_id)||
     summary.authorization!=='approved_task_summary'||!['external_record','external_estimate'].includes(summary.source)||
     typeof summary.as_of!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(summary.as_of)||
     !Number.isFinite(Date.parse(summary.as_of))||!valid(summary.tokens)||!keys.some(k=>summary.tokens[k]!=null)||
     !Object.entries(summary.tokens).every(([k,v])=>keys.includes(k)&&(v===null||Number.isSafeInteger(v)&&v>=0&&v<=1e12)))
    throw Error('Expected an approved, task-specific cumulative summary.')
  // Only send the declared fields. Never pass arbitrary source objects to a tool.
  const {usage_id,task_id,authorization,source,as_of}=summary
  const tokens=Object.fromEntries(Object.entries(summary.tokens))
  const invoke=async(name,args)=>{
    const result=await callTool({name,arguments:args})
    if(!result||result.isError||result.content?.[0]?.type!=='text')throw Error('Check the authorized instance, task, snapshot ID, counters and cutoff.')
    try{return JSON.parse(result.content[0].text)}catch{throw Error('Could not verify the tool response.')}
  }
  const receipt=await invoke('hq_usage',{usage_id,task_id,authorization,source,as_of,tokens})
  const cutoff=new Date(as_of).toISOString()
  if(receipt?.ok!==true||receipt.usage_id!==usage_id||receipt.task_id!==task_id||receipt.as_of!==cutoff)
    throw Error('Unexpected receipt; verify before retrying.')
  // Only run in a host authorized to verify the selected task. No task details
  // or other records are returned to the producer or logged by this adapter.
  const current=(await invoke('hq_status',{task_id}))?.external_usage
  if(current?.usage_id!==usage_id||current.task_id!==task_id||current.source!==source||
     current.as_of!==cutoff||!keys.every(k=>(current.tokens?.[k]??null)===(tokens[k]??null)))
    throw Error('Not the latest verified snapshot. Do not replay over a newer summary.')
  return {ok:true,duplicate:receipt.duplicate,usage_id,task_id,as_of:cutoff}
}
