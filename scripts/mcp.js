// Newline-delimited JSON-RPC over local stdio. No filesystem or URL parameters.
import {definitions,run,ToolError} from './tools.js'
const send=(id,result,error)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result,error})+'\n')
const protocols=['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
async function handle(line){
  let request
  try{request=JSON.parse(line)}catch{return send(null,undefined,{code:-32700,message:'Parse error'})}
  if(request?.jsonrpc!=='2.0'||typeof request.method!=='string')return send(null,undefined,{code:-32600,message:'Invalid request'})
  const {id,method,params}=request
  if(id===undefined)return
  if(method==='initialize')return send(id,{protocolVersion:protocols.includes(params?.protocolVersion)?params.protocolVersion:protocols[0],capabilities:{tools:{}},serverInfo:{name:'job-radar',version:'1.0.0'}})
  if(method==='ping')return send(id,{})
  if(method==='tools/list')return send(id,{tools:definitions})
  if(method!=='tools/call')return send(id,undefined,{code:-32601,message:'Method not found'})
  try{
    const data=await run(params.name,params.arguments)
    send(id,{content:[{type:'text',text:JSON.stringify(data)}]})
  }catch(e){
    const text=e instanceof ToolError?e.message:'Invalid arguments or source. For brief, use slug and id from the same search result.'
    send(id,{isError:true,content:[{type:'text',text}]})
  }
}
let line='',overflow=false
process.stdin.setEncoding('utf8')
for await(const chunk of process.stdin){
  const parts=chunk.split('\n')
  for(let i=0;i<parts.length;i++){
    if(!overflow)line+=parts[i]
    if(line.length>16384)overflow=true
    if(i<parts.length-1){
      if(overflow)send(null,undefined,{code:-32600,message:'Request too large'})
      else if(line.trim())await handle(line)
      line='';overflow=false
    }
  }
}
