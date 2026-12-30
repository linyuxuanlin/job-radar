import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {flatten,search,brief,preset,places,evidence,aged} from '../src/core.js'
import {boardURL,postingURL,refreshMany,detail,reason} from '../src/sources.js'
const file=new URL('../data/boards.json',import.meta.url)
let boards=JSON.parse(readFileSync(file))
const str={type:'string',maxLength:500}
const slug={...str,description:'Exact bundled board slug from search or boards'}
const tools={
  boards:['Snapshot counts, times and changes',{}],
  search:['Search offline. Pass slug and id from the same result to brief.',{q:str,company:str,role:str,location:str,place:{enum:places},keywords:{...str,description:'Ordered comma-separated terms. Empty clears priority.'},sort:{enum:['priority','recent','company']},slug,limit:{type:'integer',minimum:1,maximum:100}}],
  brief:['Use slug and id from one search result. Offline by default. Set live only on explicit request to contact its source.',{slug,id:str,live:{type:'boolean'},skills:str},['slug','id']],
  refresh:['Explicitly refresh one or all bundled boards. MCP updates session memory only.',{slug,confirm:{type:'boolean'}},['confirm']]
}
export const definitions=Object.entries(tools).map(([name,[description,properties,required=[]]])=>({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}))
// Only these fixed messages are safe to return to clients.
export class ToolError extends Error {}
export function validate(name,args){
  const schema=definitions.find(x=>x.name===name)?.inputSchema
  if(!schema||!args||typeof args!=='object'||Array.isArray(args)||schema.required.some(k=>!Object.hasOwn(args,k)))throw Error('Invalid arguments')
  for(const [k,v] of Object.entries(args)){
    if(!Object.hasOwn(schema.properties,k))throw Error('Unknown argument')
    const spec=schema.properties[k]
    if(spec.enum?!spec.enum.includes(v):spec.type==='integer'?(!Number.isInteger(v)||v<1||v>100):typeof v!==spec.type||v.length>500)throw Error('Invalid argument')
  }
}
function selectBoards(slug){
  const bySlug=new Map()
  for(const b of boards){
    let source
    try{source=boardURL(b.url)}catch{throw new ToolError('Invalid board source')}
    if(source.slug!==b.slug||source.url!==b.url||source.provider!==b.provider)throw new ToolError('Inconsistent board source')
    if(bySlug.has(b.slug))throw new ToolError('Ambiguous board slug')
    bySlug.set(b.slug,b)
  }
  if(slug===undefined)return boards
  if(!bySlug.has(slug))throw new ToolError('Unknown board slug')
  return [bySlug.get(slug)]
}
// Keep the parent board identity through flattening and ranking. IDs are board-local.
function publicBoard(board){
  const ids=new Set()
  const jobs=board.jobs.map(({id,title,company,location,url,published,updated,salary})=>{
    try{
      if(typeof id!=='string'||postingURL(board,id,url)!==url)throw Error()
    }catch{throw new ToolError('Invalid posting ID or source URL for this board')}
    if(ids.has(id))throw new ToolError('Ambiguous posting ID on board')
    ids.add(id)
    return {slug:board.slug,id,title,company,location,url,published,updated,salary}
  })
  return {...board,jobs}
}
function summary({company,slug,provider,jobs,checked,error,attempted,changes}){
  return {company,slug,provider,count:jobs.length,checked,error,attempted,stale:!!error||aged(checked),changes:changes&&Object.fromEntries(Object.entries(changes).map(([k,a])=>[k,a.length]))}
}
export async function run(name,args={},write=false){
  validate(name,args)
  const selected=selectBoards(args.slug)
  if(name==='boards')return selected.map(summary)
  if(name==='refresh'){
    if(!args.confirm)throw new ToolError('Refresh requires explicit confirmation')
    const updated=await refreshMany(selected)
    boards=boards.map(b=>updated.find(x=>x.url===b.url)||b)
    if(write){
      const tmp=new URL('boards.'+process.pid+'.tmp',file)
      writeFileSync(tmp,JSON.stringify(boards,null,2)+'\n',{flag:'wx'})
      renameSync(tmp,file)
    }
    return updated.map(summary)
  }
  const jobs=flatten(selected.map(publicBoard))
  if(name==='search'){
    const results=search(jobs,{keywords:preset,...args})
    return {total:results.length,results:results.slice(0,args.limit||20)}
  }
  let job=jobs.find(j=>j.id===args.id)
  if(!job)throw new ToolError('Unknown posting on this board. Use slug and id from the same search result.')
  if(args.live){
    try{
      const {job:next,checked,body}=await detail(selected[0],job.id)
      job={...job,...next,status:'verified',checked,evidence:evidence(next,body,args.skills)}
    }catch(e){return {...brief({...job,status:'unknown'}),error:reason(e)}}
  }
  return brief(job)
}
