#!/usr/bin/env node
import {run,ToolError} from './tools.js'
import {parseArgs} from 'node:util'
import pkg from '../package.json' with {type:'json'}

const args=process.argv.slice(2)
if(args.length===1 && args[0]==='--version'){
  console.log(pkg.version)
  process.exit(0)
}
if(args.length===1 && args[0]==='--help'){
  console.log(`Job Radar ${pkg.version}   Offline by default
  job-radar boards [--slug SLUG]
  job-radar search [--q ATE] [--limit 10] [--slug SLUG]
  job-radar brief --slug SLUG --id ID [--live]
  job-radar refresh [--slug SLUG]

Use the exact slug and id from one result. Check "checked" for the UTC observation.
"aged" means at least 7 days old. "stale" means the last refresh failed.
Only request --live or refresh explicitly. Both contact public employer APIs.
Refresh overwrites this copy's data/boards.json. Never refresh a shared install.
No automatic refresh or saved applicant data. Local MCP stdio: job-radar-mcp`)
  process.exit(0)
}
try{
  const {positionals,values,tokens}=parseArgs({tokens:true,allowPositionals:true,options:Object.fromEntries(['q','company','role','location','place','sort','keywords','limit','slug','id','skills','live'].map(k=>[k,{type:k==='live'?'boolean':'string'}]))})
  for(const key of ['slug','id','live'])if(tokens.filter(t=>t.kind==='option'&&t.name===key).length>1)throw new ToolError('Supply only one --'+key)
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
