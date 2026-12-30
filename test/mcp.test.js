import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const board=slug=>'https://job-boards.greenhouse.io/'+slug
const api='https://boards-api.greenhouse.io/v1/boards/alpha/jobs'
const snapshot=JSON.stringify(['alpha','beta'].map((slug,i)=>{
  const url=board(slug),id=String(i+1)
  return {slug,url,company:'Fixture',provider:'Greenhouse',checked:'2026-01-01T00:00:00Z',
    jobs:[{id,title:'Offline',company:'Fixture',location:'',url:url+'/jobs/'+id}]}
}))

// Intercept fetch before loading the real entry point. Record every attempt,
// including ones caught by the source fallback. Deny sockets and file writes.
const intercept=`import net from 'node:net'
net.Socket.prototype.connect=()=>process.exit(90)
globalThis.fetch=async url=>{
  process.stderr.write(url+'\\n')
  const job={id:3,internal_job_id:3,title:'Updated',absolute_url:'${board('alpha')}/jobs/3',content:'Python'}
  if(url==='${api}')return Response.json({jobs:[job],meta:{total:1}})
  if(url==='${api}/3')return Response.json(job)
  process.exit(91)
}`

function stdio(t,frames,expectedCalls=[]){
  const dir=realpathSync(mkdtempSync(join(tmpdir(),'job-radar-')))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  for(const name of ['scripts','src','data'])mkdirSync(join(dir,name))
  for(const file of ['package.json','scripts/mcp.js','scripts/strict-json.js','scripts/tools.js','src/core.js','src/sources.js']){
    copyFileSync(join(import.meta.dirname,'..',file),join(dir,file))
  }
  const file=join(dir,'data/boards.json')
  writeFileSync(file,snapshot)
  const input=Buffer.concat(frames.map(x=>Buffer.from(x)))
  const child=spawnSync(process.execPath,[
    '--experimental-permission','--allow-fs-read='+dir,'--import=data:text/javascript,'+encodeURIComponent(intercept),
    'scripts/mcp.js'
  ],{cwd:dir,input,encoding:'utf8',timeout:10000})
  assert.ifError(child.error)
  assert.equal(child.status,0,child.stderr)
  assert.equal(child.stderr,expectedCalls.map(url=>url+'\n').join(''))
  assert.equal(readFileSync(file,'utf8'),snapshot)
  return child.stdout.trimEnd().split('\n').filter(Boolean).map(line=>JSON.parse(line))
}

const ping=id=>`{"jsonrpc":"2.0","id":${id},"method":"ping"}`
const call=(args,name='refresh')=>`{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"${name}","arguments":${args}}}`
const refresh=call('{"slug":"alpha","confirm":true}')
const live=call('{"slug":"alpha","id":"1","live":true}','brief')
const pong=id=>({jsonrpc:'2.0',id,result:{}})
const parseError={jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}}
const invalid={jsonrpc:'2.0',id:null,error:{code:-32600,message:'Invalid request'}}

function rejected(t,frames,error){
  const replies=stdio(t,[...frames.flatMap(frame=>[frame,'\n']),ping(42),'\n'])
  assert.deepEqual(replies,[...frames.map(()=>error),pong(42)])
}

test('stdio rejects duplicate decoded keys before dispatch, including inside arrays',t=>{
  const duplicate=(key,first)=>refresh.replace('"'+key+'":','"'+key+'":'+first+',"'+key+'":')
  rejected(t,[
    duplicate('jsonrpc','"1.0"'),duplicate('id','7'),duplicate('method','"ping"'),
    duplicate('params','{}'),duplicate('name','"boards"'),duplicate('arguments','{}'),
    duplicate('slug','"beta"'),duplicate('confirm','false'),duplicate('confirm','true'),
    live.replace('"live"','"live":false,"l\\u0069ve"'),
    live.replace('"id":"1"','"id":"2","id":"1"'),
    refresh.replace('"id"','"id":0,"\\u0069d"'),
    refresh.replace('"confirm"','"confirm":false,"c\\u006fnfirm" \t'),
    refresh.replace('"method"','"method":"ping","metho\\u0064"'),
    refresh.replace('"params"','"params":{},"par\\u0061ms"'),
    refresh.replace('"arguments"','"arguments":{},"arg\\u0075ments"'),
    refresh.replace('"name"',String.raw`"_meta":{"nested":[{"🚀":1,"\ud83d\ude80":2}]},"name"`),
    refresh.replace('"name"','"_meta":{"__proto__":1,"__proto__":2},"name"')
  ],parseError)
})

test('stdio accepts only string or canonical safe integer request IDs',t=>{
  const bad=['1.0000000000000001','1.0','1.5','-0','1E0','1e-999','9007199254740992','-9007199254740993','null','false','[]','{}']
  rejected(t,[ping(bad[0]),...bad.map(id=>refresh.replace('"id":7','"id":'+id)),
    refresh.replace('"id":7','"\\u0069d":1e0').replace('"name"','"_meta":{"id":1},"name"')
  ],invalid)
  const ids=[0,-1,Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,'','1.0000000000000001','9007199254740993','雪🚀','"id":7,{}\\']
  assert.deepEqual(stdio(t,ids.map(id=>ping(JSON.stringify(id))+'\r\n')),ids.map(pong))
})

test('search accepts exact integer limits without rounding fractions into range',t=>{
  const search=limit=>call('{"limit":'+limit+'}','search')
  rejected(t,['1.0000000000000001','0.99999999999999999','10000000000000001e-16'].map(search),parseError)
  const replies=stdio(t,['1','1.0','0.1e1','10e-1'].map(n=>search(n)+'\n'))
  assert.equal(replies.length,4)
  for(const reply of replies)assert.equal(JSON.parse(reply.result.content[0].text).results.length,1)
})

test('stdio rejects malformed envelopes and parameters and ignores notifications',t=>{
  rejected(t,['null','[]','true','"raw-secret"', '{}','['+refresh+']',
    refresh.replace('"2.0"','2'),refresh.replace('"tools/call"','[]'),
    refresh.replace('"params"','"arguments":{},"params"')],invalid)
  const params=value=>`{"jsonrpc":"2.0","id":7,"method":"tools/call","params":${value}}`
  rejected(t,[...['null','false','[]','{}','{"name":true}','{"name":"refresh","arguments":null}'].map(params),
    refresh.replace('"name"','"confirm":false,"name"'),refresh.replace('"name"','"_meta":[],"name"'),
    call('[]'),call('"raw-secret"'),ping(7).replace('}',',"params":false}')],
    {jsonrpc:'2.0',id:7,error:{code:-32602,message:'Invalid params'}})
  const notifications=[refresh,live,ping(7)].map(frame=>frame.replace('"id":7,','')+'\n')
  assert.deepEqual(stdio(t,[...notifications,ping(8),'\n']),[pong(8)])
})

test('invalid or mismatched tool arguments cannot contact sources or expose raw fields',t=>{
  const frames=[
    call('{}'),call('{"slug":"alpha","confirm":false}'),call('{"confirm":1}'),call('{"confirm":"true"}'),
    call('{"slug":"raw-secret","confirm":true}'),call('{"slug":"alpha","confirm":true,"extra":"raw-secret"}'),
    call('{"slug":"alpha","id":"2","live":true}','brief'),call('{"id":"1","live":true}','brief'),
    call('{"slug":"alpha","id":1,"live":true}','brief'),live.replace('true','"true"'),
    live.replace('true','1'),live.replace('"brief"','"refresh"'),refresh.replace('"refresh"','"brief"')
  ]
  const replies=stdio(t,frames.map(frame=>frame+'\n'))
  assert.equal(replies.length,frames.length)
  for(const reply of replies){
    assert.equal(reply.result.isError,true)
    assert.doesNotMatch(JSON.stringify(reply),/raw-secret/)
  }
})

test('fatal UTF-8, malformed JSON, excessive depth and stray CR fail closed and recover at LF',t=>{
  const [before,after]=live.replace('"live":true','"live":true,"skills":"raw-secret|"').split('|')
  const corrupt=bytes=>Buffer.concat([Buffer.from(before),Buffer.from(bytes),Buffer.from(after)])
  assert.equal(JSON.parse(corrupt([0xff]).toString()).params.arguments.live,true)
  rejected(t,[corrupt([0xff]),corrupt([0xc0,0xaf]),corrupt([0xed,0xa0,0x80]),corrupt([0xe2,0x82]),
    '\ufeff'+refresh,'{"raw-secret":',refresh+' raw-secret',refresh+refresh,
    live.replace('"live":true','"live":true,"skills":"\\ud800"'),
    refresh.replace('"name"','"_meta":{"x":'+'['.repeat(130)+'0'+']'.repeat(130)+'},"name"'),
    '\r'+refresh,refresh.replace(',"params"',',\r"params"'),refresh+'\r\r',refresh+'\r'+live],parseError)
  assert.deepEqual(stdio(t,[ping(0),'\r\n',refresh,'\r']),[pong(0)])
  assert.deepEqual(stdio(t,[refresh]),[])
})

test('16 KiB counts wire bytes including escapes and CR, discards oversized input through LF',t=>{
  const max=16384
  const sized=(s,n)=>s+' '.repeat(n-Buffer.byteLength(s))
  const padded=value=>refresh.replace('"name"','"_meta":{"pad":"'+value+'"},"name"')
  rejected(t,[sized(refresh,max+1),sized(refresh,max)+'\r',padded('🚀'.repeat(4100)),
    padded('\\u0061'.repeat(2800)),' '.repeat(4*1024*1024)+refresh],
    {jsonrpc:'2.0',id:null,error:{code:-32600,message:'Request too large'}})
  assert.deepEqual(stdio(t,[sized(ping('"雪"'),max),'\n',sized(ping(1),max-1),'\r\n']),[pong('雪'),pong(1)])
})

test('only explicit refresh and live brief fetch, offline tools see session changes',t=>{
  const frames=[
    call('{}','boards'),call('{"limit":1,"slug":"alpha"}','search'),live.replace('true','false'),
    refresh.replace('"name"',String.raw`"_meta":{"tags":[{"key":1},{"key":2}],"text":"\"confirm\":false"},"name"`),
    call('{"slug":"alpha"}','search'),call('{"slug":"alpha","id":"3"}','brief'),
    live.replace('"id":"1"','"id":"3"')
  ]
  const data=stdio(t,frames.map((frame,i)=>frame+(i%2?'\r\n':'\n')),[api,api+'/3']).map(reply=>{
    assert.ok(!reply.result.isError)
    return JSON.parse(reply.result.content[0].text)
  })
  const [boards,first,offline,updated,second,brief,checked]=data
  assert.equal(boards.length,2)
  assert.equal(first.results[0].title,'Offline')
  assert.deepEqual(updated[0].changes,{added:1,changed:0,missing:1})
  assert.equal(second.results[0].title,'Updated')
  assert.equal(checked.status,'verified')
  for(const [search,result] of [[first,offline],[second,brief],[second,checked]]){
    for(const key of ['id','board','url'])assert.equal(result[key],search.results[0][key])
  }
})
