#!/usr/bin/env node
// Newline-delimited JSON-RPC over local stdio. No filesystem or URL parameters.
import pkg from '../package.json' with {type:'json'}
import {definitions,run,ToolError} from './tools.js'
import {decodeRequest} from './strict-json.js'
const send=(id,result,error)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result,error})+'\n')
const protocols=['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const only=(value,keys)=>Object.keys(value).every(k=>keys.includes(k))
async function handle(frame){
  let decoded
  try{decoded=decodeRequest(frame)}catch{return send(null,undefined,{code:-32700,message:'Parse error'})}
  if(!decoded)return
  const {request,validId}=decoded
  if(!object(request)||!validId||request.jsonrpc!=='2.0'||typeof request.method!=='string'||!request.method||
      !only(request,['jsonrpc','id','method','params'])){
    return send(null,undefined,{code:-32600,message:'Invalid request'})
  }
  const {id,method,params}=request
  if(id===undefined)return
  const invalidParams=()=>send(id,undefined,{code:-32602,message:'Invalid params'})
  if(params!==undefined&&(!object(params)||(params._meta!==undefined&&!object(params._meta))))return invalidParams()
  if(method==='initialize')return send(id,{protocolVersion:protocols.includes(params?.protocolVersion)?params.protocolVersion:protocols[0],capabilities:{tools:{}},serverInfo:{name:'job-radar',version:pkg.version}})
  if(method==='ping')return send(id,{})
  if(method==='tools/list')return send(id,{tools:definitions})
  if(method!=='tools/call')return send(id,undefined,{code:-32601,message:'Method not found'})
  if(!params||typeof params.name!=='string'||!params.name||!only(params,['name','arguments','_meta'])||
      (params.arguments!==undefined&&!object(params.arguments)))return invalidParams()
  try{
    const data=await run(params.name,params.arguments)
    send(id,{content:[{type:'text',text:JSON.stringify(data)}]})
  }catch(e){
    const text=e instanceof ToolError?e.message:'Invalid arguments or source. For brief, use slug and id from the same search result.'
    send(id,{isError:true,content:[{type:'text',text}]})
  }
}

// Count raw bytes before LF (including a possible CR). Never accumulate or
// decode an oversized line. Discard through LF before accepting another frame.
const frame=Buffer.alloc(16*1024)
let size=0,overflow=false
for await(const chunk of process.stdin){
  let start=0
  while(start<chunk.length){
    const lf=chunk.indexOf(10,start)
    const end=lf===-1?chunk.length:lf
    if(!overflow){
      if(end-start>frame.length-size)overflow=true
      else size+=chunk.copy(frame,size,start,end)
    }
    if(lf===-1)break
    if(overflow)send(null,undefined,{code:-32600,message:'Request too large'})
    else await handle(frame.subarray(0,size))
    size=0
    overflow=false
    start=lf+1
  }
}
