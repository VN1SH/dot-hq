import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const engine=readFileSync(new URL('../app/i18n.js',import.meta.url),'utf8')
const checks=String.raw`

const check=(ok,desc)=>{if(!ok)throw Error(desc)}
for(const tag of ['zh','ZH','zh-Hant-TW','zh_CN','zh-HK','zh-Hans'])check(detectLanguage(tag)==='zh-CN',tag)
for(const tag of ['es','en-GB','fr-FR','ar','ja-JP','zhabc','',undefined])check(detectLanguage(tag)==='en',tag)
const bag=new Map(),host={navigator:{language:'zh-HK'},document:{documentElement:{}},localStorage:{getItem:k=>bag.get(k),setItem:(k,v)=>bag.set(k,v)}}
check(localePreference(host)==='zh-CN','detected')
applyLanguage(host,'en',true)
check(localePreference(host)==='en'&&host.document.documentElement.lang==='en'&&bag.size===1,'remembered')
applyLanguage(host,'zh-CN',true)
check(localePreference(host)==='zh-CN','switched back')
bag.set(LANGUAGE_KEY,'malformed')
check(localePreference(host)==='zh-CN','invalid choice')
const broken={navigator:{language:'ja-JP'},get localStorage(){throw Error('blocked')}}
check(localePreference(broken)==='en'&&applyLanguage(broken,'zh-CN',true)==='zh-CN','blocked storage')
check(uiDuration(0,'en')==='0s'&&uiDuration(null,'en')==='Not reported'&&uiDuration(3605,'en')==='1h 0m 5s','duration')
check(uiMetric(null,'en')==='Not provided'&&uiMetric(0,'en')==='0','zero vs missing')
const cfg={summary:'目标。派活配置：Example Model / High（非实测）',title:'原有内容'}
const old=JSON.stringify(cfg)
check(uiModel(cfg,'en')==='Example Model · High (assigned)'&&uiModel(cfg,'zh-CN')==='Example Model · High（派活指定）','model')
check(uiModel({summary:'Dispatch configuration: Alpha / Low (not measured).'},'en')==='Alpha · Low (assigned)','English assignment')
check(uiModel({summary:'A reminder to check Alpha'},'en')==='No assignment recorded','unknown')
check(uiModel({...cfg,model:'Beta'},'en')==='Beta (reported execution)','verified model precedence')
check(JSON.stringify(cfg)===old,'immutable')
check(uiDate('2026-12-15T18:01:00Z','clock','en')==='02:01','day rollover')
check(uiDate('n/a','day','en')==='Unknown date','invalid date')
;[uiDate('2026-12-15T18:01:00Z','dateTime','en'),uiDate('2026-12-15T18:01:00Z','dateTime','zh-CN')]

`
console.log('PASS: language defaults, preference storage, dates, zero values and reported configuration',runInNewContext(engine+'\n'+checks,{}))
