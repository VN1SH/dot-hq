import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import worker from '../dist/server/index.js'
const manifest=JSON.parse(await readFile(new URL('../dist/.openai/hosting.json',import.meta.url),'utf8'))
assert.equal(manifest.d1,'DB')
assert.ok(manifest.project_id && manifest.capabilities.includes('mcp'))
assert.equal(typeof worker.fetch,'function')
const home=await worker.fetch(new Request('https://preview.invalid/'),{})
assert.equal(home.status,200)
assert.ok((await home.text()).includes('id="language"'))
console.log('PASS: ESM Worker, DB and MCP bindings and bilingual entry')
