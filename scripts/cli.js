import {run,ToolError} from './tools.js'
import {parseArgs} from 'node:util'
try{
  const {positionals,values,tokens}=parseArgs({tokens:true,allowPositionals:true,options:Object.fromEntries(['q','company','role','location','place','sort','keywords','limit','slug','id','skills','live'].map(k=>[k,{type:k==='live'?'boolean':'string'}]))})
  for(const key of ['slug','id'])if(tokens.filter(t=>t.kind==='option'&&t.name===key).length>1)throw new ToolError('Supply only one --'+key)
  const [name]=positionals
  if(positionals.length!==1)throw Error()
  if('limit' in values)values.limit=Number(values.limit)
  if(name==='refresh')values.confirm=true
  const result=await run(name,values,true)
  console.log(JSON.stringify(result,null,2))
  if((name==='refresh'&&result.some(b=>b.error))||result.error)process.exitCode=1
}catch(e){
  console.error(e instanceof ToolError?e.message:'Check the command and arguments. For brief, use --slug and --id from the same search result.')
  process.exitCode=2
}
