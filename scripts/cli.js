import {run} from './tools.js'
import {parseArgs} from 'node:util'
try{
  const {positionals,values}=parseArgs({allowPositionals:true,options:Object.fromEntries(['q','company','role','location','place','sort','keywords','limit','slug','id','skills','live'].map(k=>[k,{type:k==='live'?'boolean':'string'}]))})
  const [name]=positionals
  if(positionals.length!==1)throw Error()
  if('limit' in values)values.limit=Number(values.limit)
  if(name==='refresh')values.confirm=true
  const result=await run(name,values,true)
  console.log(JSON.stringify(result,null,2))
  if((name==='refresh'&&result.some(b=>b.error))||result.error)process.exitCode=1
}catch{console.error('Check the command and board ID. See README for boards, search, brief and refresh.');process.exitCode=2}
