import {readFileSync,writeFileSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {normalize} from '../src/sources.js'
const sources=[
  ...['asteralabs','tenstorrent','graphcore','ambiqmicroinc','efficientcomputer','sesai'].map(slug=>[slug+'-meta.json','job-boards.greenhouse.io/'+slug]),
  ['mythic.json','jobs.lever.co/mythic-ai.com','Mythic'],
  ['lumilens-compressed.json','jobs.ashbyhq.com/lumilens','Lumilens']
]
const boards=sources.map(([name,host,company])=>{
  const path=join(process.argv[2],name),stat=statSync(path)
  if(!stat.isFile()||stat.size>12582912)throw Error('Invalid input')
  const raw=JSON.parse(readFileSync(path,'utf8'))
  const b=normalize({url:'https://'+host,company},raw,raw.fetchedAt??raw.fetched_at??raw.meta?.fetchedAt??raw.meta?.fetched_at??stat.mtime.toISOString())
  console.log(b.company,b.jobs.length,b.checked)
  return b
})
writeFileSync('data/boards.json',JSON.stringify(boards,null,2)+'\n')
