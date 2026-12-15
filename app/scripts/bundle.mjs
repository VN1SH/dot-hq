import { mkdir, readFile, writeFile, copyFile, cp } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { Script } from 'node:vm'
const read=path=>readFile(path,'utf8')
const manifest=JSON.parse(await read('.openai/hosting.json'))
if(!manifest.project_id||manifest.d1!=='DB'||!manifest.capabilities?.includes('mcp'))throw Error('Missing Site identity, MCP or DB binding')
const js=['"use strict";',await read('app/office.js'),await read('app/i18n.js'),await read('app/demo.js'),await read('app/main.js')].join('\n;\n')
new Script(js)
if(js.toLowerCase().includes('</script'))throw Error('Unexpected script terminator')
const hash=createHash('sha256').update(js).digest('base64')
const csp="default-src 'none'; script-src 'sha256-"+hash+"'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"
const css=await read('app/main.css')
const html=(await read('app/index.html')).replace('_CSS_',()=>css).replace('_JS_',()=>js)
const source='const HTML='+JSON.stringify(html)+';\nconst CSP='+JSON.stringify(csp)+';\n'+await read('worker/index.js')
await mkdir('dist/server',{recursive:true})
await mkdir('dist/.openai',{recursive:true})
await copyFile('.openai/hosting.json','dist/.openai/hosting.json')
await cp('drizzle','dist/drizzle',{recursive:true})
await writeFile('dist/server/index.js',source)
console.log('Built Worker, manifest, schema-only migrations.')

