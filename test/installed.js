import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import pkg from '../package.json' with {type:'json'}

// Run the actual npm bin links. Deny sockets, count even caught fetch attempts,
// and restrict disk writes to the disposable CLI refresh target.
const api='https://boards-api.greenhouse.io/v1/boards/asteralabs/jobs'
const preload=`import net from 'node:net'
net.Socket.prototype.connect=()=>process.exit(90)
if(process.env.OLD)Date.now=()=>Date.parse('2027-01-07T00:00:00Z')
globalThis.fetch=async (url,opts)=>{
  process.stderr.write(url+'\\n')
  if(!process.env.MOCK||opts.method!=='GET'||opts.redirect!=='error'||opts.credentials!=='omit')process.exit(91)
  const job={id:4743499005,internal_job_id:1,title:'Mock title',content:'Python',
    absolute_url:'https://job-boards.greenhouse.io/asteralabs/jobs/4743499005'}
  if(url==='${api}')return Response.json({jobs:[job],meta:{total:1}})
  if(url==='${api}/4743499005')return Response.json(job)
  process.exit(92)
}`
const call=(name,args={})=>({method:'tools/call',params:{name,arguments:args}})
const data=reply=>{
  assert.ok(!reply.error && !reply.result.isError)
  return JSON.parse(reply.result.content[0].text)
}
export function exercise({install,dir,cwd,env,boards}){
  const file=join(dir,'data/boards.json'),initial=readFileSync(file)
  function run(bin,args,{input,calls=[],write=false,old=false,status=0}={}){
    const options=['--experimental-permission','--allow-fs-read="'+install+'"',
      '--import=data:text/javascript,'+encodeURIComponent(preload)]
    if(write)options.push('--allow-fs-write="'+join(dir,'data')+'"')
    const child=spawnSync(join(install,'node_modules/.bin',bin),args,{
      cwd,input,encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024,
      env:{...env,NODE_OPTIONS:options.join(' '),MOCK:calls.length?'yes':'',OLD:old?'yes':''}
    })
    assert.ifError(child.error)
    assert.equal(child.status,status,child.stderr)
    if(status===0)assert.equal(child.stderr,calls.map(url=>url+'\n').join(''))
    else assert.equal(child.stdout,'')
    return child.stdout
  }
  const cli=(args,options)=>JSON.parse(run('job-radar',args,options))
  function mcp(requests,options){
    const input=requests.map((r,id)=>JSON.stringify({jsonrpc:'2.0',id,...r})+'\n').join('')
    const lines=run('job-radar-mcp',[],{input,...options}).trimEnd().split('\n')
    assert.equal(lines.length,requests.length)
    return lines.map((line,id)=>{
      const reply=JSON.parse(line)
      assert.equal(reply.jsonrpc,'2.0')
      assert.equal(reply.id,id)
      return reply
    })
  }
  assert.equal(run('job-radar',['--version']).trim(),pkg.version)
  assert.match(run('job-radar',['--help']),/shared install/)
  const jobs=boards.flatMap(b=>b.jobs.map(j=>({slug:b.slug,board:b.url,checked:b.checked,...j})))
  const [init,list,counts,hits,ate,...briefs]=mcp([
    {method:'initialize'},{method:'tools/list'},call('boards'),call('search'),call('search',{q:'ATE',limit:10}),
    ...jobs.map(({slug,id})=>call('brief',{slug,id}))
  ])
  assert.deepEqual(init.result.serverInfo,{name:'job-radar',version:pkg.version})
  assert.deepEqual(list.result.tools.map(t=>t.name).sort(),['boards','brief','refresh','search'])
  assert.deepEqual(cli(['boards']),data(counts))
  assert.deepEqual(data(counts).map(b=>[b.slug,b.checked,b.count]),boards.map(b=>[b.slug,b.checked,b.jobs.length]))
  assert.deepEqual(cli(['search']),data(hits))
  assert.equal(data(hits).total,736)
  assert.deepEqual(cli(['search','--q','ATE','--limit','10']),data(ate))
  assert.ok(data(ate).results.length)
  for(const hit of [...data(hits).results,...data(ate).results]){
    const original=jobs.find(j=>j.slug===hit.slug && j.id===hit.id)
    assert.equal(hit.url,original.url)
    assert.equal(hit.board,original.board)
  }
  console.log('Cold install verified. Checking CLI and MCP briefs for all 736 postings.')
  for(const [i,job] of jobs.entries()){
    const brief=data(briefs[i])
    for(const key of ['id','url','board','checked','title'])assert.equal(brief[key],job[key])
    assert.deepEqual(cli(['brief','--slug',job.slug,'--id',job.id]),brief)
  }
  const {slug,id}=jobs[0],args=['brief','--slug',slug,'--id',id]
  const aged=mcp([call('boards'),call('search'),call('brief',{slug,id})],{old:true}).map(data)
  assert.ok(aged[0].every(b=>b.stale))
  assert.ok(aged[1].results.every(j=>j.status==='aged'))
  assert.equal(aged[2].status,'aged')
  assert.equal(aged[2].evidenceIsHistorical,true)
  assert.deepEqual(cli(args,{old:true}),aged[2])

  const wrong=boards[1].slug
  const invalid=[
    ...[{}, {confirm:false},{confirm:'true'},{confirm:true,slug:'unknown'},{confirm:true,url:api}].map(a=>call('refresh',a)),
    ...[{slug,id,live:'true'},{slug:wrong,id,live:true},{id,live:true},{slug,id,live:true,url:api}].map(a=>call('brief',a))
  ]
  for(const r of mcp(invalid))assert.equal(r.result.isError,true)
  for(const bad of [[...args,'--live=false'],[...args,'--live','--live'],
    ['brief','--slug',wrong,'--id',id,'--live'],['refresh','--slug','unknown'],['refresh','--confirm','false']])
    run('job-radar',bad,{status:2})
  const live=call('brief',{slug,id,live:true}),refresh=call('refresh',{slug,confirm:true})
  const [detail,updated,session]=mcp([live,refresh,call('search',{slug})],{calls:[api+'/'+id,api]}).map(data)
  assert.equal(detail.status,'verified')
  assert.equal(detail.url,jobs[0].url)
  assert.equal(detail.title,'Mock title')
  assert.equal(updated[0].count,1)
  assert.equal(session.total,1)
  assert.equal(session.results[0].title,'Mock title')
  assert.equal(data(mcp([call('search')])[0]).total,736)
  const checked=cli([...args,'--live'],{calls:[api+'/'+id]})
  assert.equal(checked.status,'verified')
  assert.equal(checked.title,detail.title)
  assert.equal(checked.url,detail.url)
  assert.deepEqual(readFileSync(file),initial)
  const result=cli(['refresh','--slug',slug],{calls:[api],write:true})
  assert.equal(result[0].count,1)
  const saved=JSON.parse(readFileSync(file))
  assert.deepEqual(saved.slice(1),boards.slice(1))
  assert.equal(saved[0].jobs[0].title,detail.title)
  assert.ok(!JSON.stringify(saved[0]).includes('Python'))
  assert.equal(cli(['search','--slug',slug]).total,1)
  console.log('Offline parity, aged results, zero calls on invalid input and mock-only live/refresh passed.')
}
