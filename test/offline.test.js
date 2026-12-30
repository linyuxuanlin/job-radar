import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {flatten,search} from '../src/core.js'

const root=dirname(import.meta.dirname)
const read=file=>readFileSync(join(root,file),'utf8')
const snapshot=read('data/boards.json')
const boards=JSON.parse(snapshot)
const manifest=JSON.parse(read('dist/ai-tool.json'))
const {mcp}=manifest

// Start outside the checkout. Deny writes and dependency reads. Exit even if
// the tool catches a network exception and would otherwise return stale data.
const offline=`import net from 'node:net'
globalThis.fetch=net.Socket.prototype.connect=()=>process.exit(90)`
const options={cwd:dirname(root),encoding:'utf8',timeout:10000}
function command(dir,script){
  const inputs=['package.json','scripts','src','data']
  return ['--experimental-permission',...inputs.map(p=>'--allow-fs-read='+join(dir,p)),
    '--import=data:text/javascript,'+encodeURIComponent(offline),join(dir,'scripts',script)]
}
function cli(dir,...args){
  return spawnSync(process.execPath,[...command(dir,'cli.js'),...args],options)
}
function output(child){
  assert.equal(child.status,0,child.stderr)
  return JSON.parse(child.stdout)
}
function rejected(child,pattern){
  assert.equal(child.status,2)
  assert.equal(child.stdout,'')
  assert.match(child.stderr,pattern)
}
function sameSource(hit,brief){
  for(const key of ['id','board','url'])assert.equal(brief[key],hit[key])
}

test('absolute stdio launch, strict JSON-RPC, offline search to brief and CLI parity',async t=>{
  const child=spawn(process.execPath,command(root,'mcp.js'),options)
  t.after(()=>child.kill())
  const closed=once(child,'close')
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]()
  let stderr='',sequence=0
  child.stderr.on('data',chunk=>stderr+=chunk)
  const send=message=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n')
  async function rpc(method,params){
    const id=++sequence
    send({id,method,params})
    const line=await lines.next()
    assert.equal(line.done,false,stderr)
    const reply=JSON.parse(line.value)
    assert.deepEqual(reply,{jsonrpc:'2.0',id,result:reply.result})
    assert.ok(reply.result)
    return reply.result
  }
  async function call(params){
    const result=await rpc('tools/call',params)
    assert.ok(!result.isError,result.content[0].text)
    return JSON.parse(result.content[0].text)
  }
  const init=await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'offline-test',version:'1'}})
  assert.equal(init.protocolVersion,'2025-11-25')
  assert.deepEqual(init.serverInfo,mcp.serverInfo)
  assert.deepEqual(init.capabilities.tools,{})
  send({method:'notifications/initialized'})
  const {tools}=await rpc('tools/list',{})
  assert.deepEqual(tools.map(x=>x.name).sort(),['boards','brief','refresh','search'])
  assert.deepEqual(tools.map(x=>x.name).sort(),manifest.tools.toSorted())
  assert.deepEqual(tools.find(x=>x.name==='brief').inputSchema.required,['slug','id'])

  const found=await call(mcp.firstCall)
  assert.deepEqual(output(cli(root,'search','--q','ATE','--limit','10')),found)
  const expected=search(flatten(boards),{q:'ATE'})
  assert.equal(found.total,expected.length)
  assert.equal(found.results.length,Math.min(10,expected.length))
  // A future snapshot may have no ATE matches.
  const hits=found.total?found.results:(await call({name:'search',arguments:{}})).results
  assert.ok(hits.length)
  for(const [i,hit] of hits.entries()){
    const {slug,id}=hit
    const parent=boards.find(b=>b.url===hit.board)
    assert.equal(slug,parent.slug)
    assert.equal(hit.url,parent.jobs.find(j=>j.id===id).url)
    if(found.total)assert.deepEqual(hit,{...expected[i],slug})
    const brief=await call({name:'brief',arguments:{slug,id}})
    sameSource(hit,brief)
    assert.deepEqual(output(cli(root,'brief','--slug',slug,'--id',id)),brief)
  }

  const {slug,id}=hits[0]
  const wrong=boards.find(b=>b.slug!==slug&&!b.jobs.some(j=>j.id===id))
  child.stdin.write('{\n')
  assert.deepEqual(JSON.parse((await lines.next()).value),{jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}})
  assert.equal((await rpc('tools/call',{name:'brief',arguments:{slug:'../unknown',id}})).isError,true)
  for(const args of [{id},{slug},{slug,id:42},{slug:wrong.slug,id},{slug,id,live:'true'},{slug,id,url:hits[0].url}]){
    const result=await rpc('tools/call',{name:'brief',arguments:args})
    assert.equal(result.isError,true)
    assert.match(result.content[0].text,/slug and id/)
  }
  for(const args of [{},{confirm:false},{confirm:'true'}]){
    assert.equal((await rpc('tools/call',{name:'refresh',arguments:args})).isError,true)
  }
  rejected(cli(root,'brief','--id',id),/--slug and --id/)
  rejected(cli(root,'brief','--slug',wrong.slug,'--id',id),/Unknown posting/)
  rejected(cli(root,'brief','--slug',wrong.slug,'--slug',slug,'--id',id),/only one --slug/)
  child.stdin.end()
  assert.deepEqual(await lines.next(),{done:true,value:undefined})
  assert.deepEqual(await closed,[0,null],stderr)
  assert.equal(read('data/boards.json'),snapshot)
})

test('source-only checkout keeps same-name, same-ID boards distinct and rejects ambiguous sources',t=>{
  const dir=mkdtempSync(join(root,'test','offline fixture '))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  for(const name of ['scripts','src','data'])mkdirSync(join(dir,name))
  for(const file of ['package.json','scripts/cli.js','scripts/tools.js','src/core.js','src/sources.js']){
    copyFileSync(join(root,file),join(dir,file))
  }
  const save=data=>writeFileSync(join(dir,'data/boards.json'),JSON.stringify(data))
  const make=slug=>{
    const url='https://job-boards.greenhouse.io/'+slug,company='Same employer'
    const job={id:'1',title:'ATE',company,location:'',url:url+'/jobs/1',published:null,updated:null,salary:null,notes:'private'}
    return {slug,url,company,provider:'Greenhouse',checked:'2026-01-01T00:00:00Z',jobs:[job]}
  }
  const a=make('alpha'),b=make('beta')
  save([a,b])
  const {results}=output(cli(dir,'search','--q','ATE'))
  assert.deepEqual(results.map(j=>j.slug),['alpha','beta'])
  for(const hit of results){
    assert.equal(hit.board,'https://job-boards.greenhouse.io/'+hit.slug)
    assert.ok(!('notes' in hit))
    sameSource(hit,output(cli(dir,'brief','--slug',hit.slug,'--id',hit.id)))
  }

  for(const [data,pattern] of [
    [[a,a],/Ambiguous board/],
    [[a,{...a,provider:'Ashby',url:'https://jobs.ashbyhq.com/alpha',jobs:[]}],/Ambiguous board/],
    [[a,{...b,slug:a.slug}],/Inconsistent board/],
    [[a,{...b,url:a.url}],/Inconsistent board/],
    [[{...a,jobs:[...a.jobs,...a.jobs]}],/Ambiguous posting/],
    [[{...a,jobs:b.jobs}],/Invalid/]
  ]){
    save(data)
    rejected(cli(dir,'search'),pattern)
    rejected(cli(dir,'brief','--slug','alpha','--id','1'),pattern)
  }
})

test('README, generated discovery and both guides agree on the offline contract',()=>{
  const pkg=JSON.parse(read('package.json'))
  const {offlinePackage}=manifest
  assert.equal(manifest.version,pkg.version)
  const version=cli(root,'--version')
  assert.equal(version.status,0,version.stderr)
  assert.equal(version.stdout.trim(),pkg.version)
  assert.equal(offlinePackage.archive,pkg.name+'-'+pkg.version+'.tgz')
  assert.equal(offlinePackage.checksum,offlinePackage.archive+'.sha256')
  assert.equal(offlinePackage.registry,false)
  assert.deepEqual(offlinePackage.snapshot,pkg.offlineSnapshot)
  assert.deepEqual(offlinePackage.mcp.args,[])
  assert.match(offlinePackage.install,/^npm install --offline .*--ignore-scripts/)
  assert.equal(manifest.hostedAPI,false)
  assert.equal(mcp.transport,'stdio')
  assert.equal(mcp.command,'node')
  assert.deepEqual(mcp.args,['/absolute/path/job-radar/scripts/mcp.js'])
  assert.deepEqual(mcp.serverInfo,{name:'job-radar',version:pkg.version})
  assert.deepEqual(mcp.firstCall,{name:'search',arguments:{q:'ATE',limit:10}})
  assert.deepEqual(mcp.nextCall,{name:'brief',arguments:{slug:'SLUG',id:'ID'}})
  assert.match(manifest.setup,/source checkout.*Node.js 22\+.*without npm ci/)
  assert.match(manifest.network,/No remote MCP server or hosted search API.*offline.*live: true.*confirm: true/)
  const config=JSON.parse(read('README.md').split('```json\n')[1].split('\n```')[0])
  assert.deepEqual(config.mcpServers['job-radar'],{command:mcp.command,args:mcp.args})
  assert.deepEqual(JSON.parse(read('dist/public-jobs.json')).boards,boards)
  for(const file of ['README.md','dist/llms.txt','dist/guide/index.html','dist/zh/guide/index.html']){
    const doc=read(file)
    for(const phrase of [offlinePackage.install,offlinePackage.checksum,offlinePackage.mcp.command,
      pkg.offlineSnapshot.date,String(pkg.offlineSnapshot.jobs),'job-radar','job-radar-mcp',
      manifest.repository,'Node.js 22+',manifest.cli.search,manifest.cli.brief,
      'node '+mcp.args[0],mcp.serverInfo.name,mcp.serverInfo.version,JSON.stringify(mcp.firstCall.arguments),
      JSON.stringify(mcp.nextCall.arguments),'live: true','confirm: true']){
      assert.ok(doc.includes(phrase),file+' missing '+phrase)
    }
    assert.doesNotMatch(doc,/npm run mcp|--id\s+["']?\d+/)
    assert.match(doc,/no remote MCP server or hosted search API|不提供远程 MCP 服务或在线搜索 API/i)
  }
})
