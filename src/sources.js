// All network destinations are assembled here, never taken from a response.
const hosts = {
  'job-boards.greenhouse.io':'Greenhouse', 'boards.greenhouse.io':'Greenhouse',
  'jobs.lever.co':'Lever', 'jobs.eu.lever.co':'Lever EU', 'jobs.ashbyhq.com':'Ashby'
}
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const requireValid = (ok, msg='invalid') => { if (!ok) throw Error(msg) }
export const now = () => new Date().toISOString()
export function clean(s,max=240) {
  requireValid(typeof s==='string' && s.trim() && s.length<=max && !/[<>\x00-\x1f\u202a-\u202e\u2066-\u2069]|\S+@\S+\.\S+/.test(s))
  return s.trim()
}
export function boardURL(url) {
  const m = /^https:\/\/([a-z.-]+)\/([a-zA-Z0-9][a-zA-Z0-9_.-]{0,79})\/?$/.exec(clean(url))
  requireValid(m && Object.hasOwn(hosts,m[1]) && !m[2].includes('..') && !m[2].endsWith('.'))
  const provider=hosts[m[1]], slug=m[2]
  const host=provider==='Greenhouse'?'job-boards.greenhouse.io':m[1]
  return {provider,slug,url:'https://'+host+'/'+slug}
}
function validID(provider,id) {
  requireValid(provider==='Greenhouse'?/^[1-9]\d{0,15}$/.test(id):uuid.test(id))
}
export function endpoint(board,id) {
  const {provider,slug}=boardURL(board.url)
  if(id!==undefined){ requireValid(provider==='Greenhouse' && typeof id==='string'); validID(provider,id) }
  if(provider==='Greenhouse')return 'https://boards-api.greenhouse.io/v1/boards/'+slug+'/jobs'+(id?'/'+id:'')
  if(provider==='Ashby')return 'https://api.ashbyhq.com/posting-api/job-board/'+slug+'?includeCompensation=true'
  return 'https://api.'+(provider==='Lever EU'?'eu.':'')+'lever.co/v0/postings/'+slug+'?mode=json'
}
export function postingURL(board,id,raw) {
  validID(board.provider,id)
  const gh=board.provider==='Greenhouse'
  const expected=board.url+(gh?'/jobs/':'/')+id
  const link=clean(raw,500)
  const normalized=gh?link.replace('https://boards.greenhouse.io/','https://job-boards.greenhouse.io/'):link
  requireValid(normalized===expected || (gh && normalized===expected+'?gh_jid='+id))
  return link
}
export function manualURL(input) {
  const raw=clean(input,1200)
  requireValid(/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}\/[^^\s\\]+$/i.test(raw))
  const u=new URL(raw)
  requireValid(!/(^|\.)(localhost|internal|local|lan|home|test|invalid|arpa|onion|nip\.io|sslip\.io)$/i.test(u.hostname) && !/(@|%40|token=|password=|signature=|api_key=)/i.test(raw))
  u.hash=''
  for(const k of [...u.searchParams.keys()])if(/^(utm_|ref$|source$|tracking|gh_src)/i.test(k))u.searchParams.delete(k)
  requireValid(u.pathname.length>1 || u.search)
  return u.href
}
function date(value) {
  if(value==null)return null
  requireValid(typeof value==='string' && /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value)))
  return new Date(value).toISOString()
}
const currencies=new Set(Intl.supportedValuesOf('currency'))
const amount=String.raw`(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?([kK万]?)`
const currency=String.raw`([A-Z]{3}|US\$|CA\$|AU\$|S\$|[$£€¥]|人民币)`
const interval=String.raw`(?:per[ -]?(?:year|month|week|day|hour)|/(?:\s*(?:per-)?(?:year|month|week|day|hour|yr|hr|年|月|小时))|annually|yearly|monthly|hourly|a year)`
const money=new RegExp('^'+currency+'\\s*'+amount+'(?:\\s*(?:-|–|to|and|至)\\s*'+currency+'?\\s*'+amount+')?\\s*(?:'+interval+')?[.。]?$', 'i')
const positive=n=>Number.isFinite(n)&&n>0
export function validSalary(value){
  if(typeof value!=='string'||value.length>240)return false
  const match=money.exec(value.trim())
  if(!match)return false
  const [,code,low,cents,unit,other,high,fraction,scale]=match
  if(/^[a-z]{3}$/i.test(code)&&!currencies.has(code.toUpperCase()))return false
  const number=(n,d,u)=>Number(n.replaceAll(',','')+'.'+(d||'0'))*(u==='万'?10000:u?1000:1)
  const min=number(low,cents,unit),max=high?number(high,fraction,scale):min
  return positive(min)&&positive(max)&&max>=min&&(!high||unit===scale)&&(!other||other===code)
}
function pay(range) {
  if(!range)return null
  const {min,max,currency,interval}=range
  if(![min,max].every(positive)||max<min||!currencies.has(currency)||!/^(hour|year|month|week|day|per-year|per-hour|per-month)$/i.test(interval))return null
  const text=currency+' '+min+' to '+max+' / '+interval
  return validSalary(text)?text:null
}
export function normalize(board,raw,checked=now()) {
  const b=boardURL(board.url), gh=b.provider==='Greenhouse', lever=b.provider.startsWith('Lever')
  const rows=lever?raw:raw?.jobs
  requireValid(Array.isArray(rows) && rows.length<=4000 && (!gh || raw.meta?.total===rows.length),'incomplete')
  const jobs=new Map()
  for(const r of rows){
    requireValid(r && typeof r==='object')
    if(gh && r.internal_job_id===null)continue
    if(gh)requireValid(Number.isSafeInteger(r.internal_job_id))
    if(b.provider==='Ashby' && r.isListed!==true) {
      requireValid(r.isListed===false,'incomplete')
      continue
    }
    const title=clean(lever?r.text:r.title)
    if(/\b(open application|general application|talent (pool|network|community))\b/i.test(title))continue
    const id=String(r.id)
    const url=postingURL(b,id,gh?r.absolute_url:lever?r.hostedUrl:r.jobUrl)
    const locations=gh?[r.location?.name]:lever?[r.categories?.location,...(r.categories?.allLocations||[])]:[r.location,...(r.secondaryLocations||[]).map(x=>x.location)]
    const location=[...new Set(locations.filter(Boolean).map(s=>clean(s,1000)))].join('; ')
    const company=clean(gh?r.company_name||board.company||b.slug:board.company||b.slug,100)
    const summary=b.provider==='Ashby'&&r.shouldDisplayCompensationOnJobPostings!==false?r.compensation?.scrapeableCompensationSalarySummary:null
    const job={id,title,company,location,url,published:date(gh?r.first_published:lever?null:r.publishedAt),updated:date(gh?r.updated_at:null),salary:lever?pay(r.salaryRange):validSalary(summary)?summary.trim():null}
    if(jobs.has(id))requireValid(JSON.stringify(jobs.get(id))===JSON.stringify(job),'incomplete')
    jobs.set(id,job)
  }
  return {...b,company:clean(board.company||jobs.values().next().value?.company||b.slug,100),checked:date(checked),jobs:[...jobs.values()]}
}
export const fingerprint=j=>JSON.stringify([j.title,j.location,j.salary])
export function diff(before,after) {
  const old=new Map(before.jobs.map(j=>[j.id,fingerprint(j)])),added=[],changed=[]
  for(const j of after.jobs){
    if(!old.has(j.id))added.push(j.id)
    else if(old.get(j.id)!==fingerprint(j))changed.push(j.id)
    old.delete(j.id)
  }
  return {added,changed,missing:[...old.keys()]}
}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const cooldown=new Map()
let active=0
const waiting=[]
async function request(url,fetcher) {
  if(active>=3)await new Promise(resolve=>waiting.push(resolve))
  active++
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),15000)
  try {
    const origin=new URL(url).origin
    if(cooldown.get(origin)>Date.now())throw Error('limited')
    for(let tries=0;tries<2;tries++){
      const res=await fetcher(url,{method:'GET',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal:controller.signal})
      if(res.status===429){
        const retry=res.headers.get('retry-after')
        cooldown.set(origin,Math.max(Date.now()+60000,Date.now()+(Number(retry)||0)*1000,Date.parse(retry)||0))
        throw Error('limited')
      }
      if(res.status>=500&&!tries){await res.body?.cancel();await pause(900);continue}
      requireValid(res.ok && res.status===200 && res.body && !res.headers.has('content-range'),'unavailable')
      const max=12*1024*1024
      requireValid(Number(res.headers.get('content-length'))<=max,'large')
      const reader=res.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true})
      let data='',bytes=0
      while(true){
        const {value,done}=await reader.read()
        if(done)break
        bytes+=value.length
        requireValid(bytes<=max,'large')
        data+=decoder.decode(value,{stream:true})
      }
      return JSON.parse(data+decoder.decode())
    }
  }finally{
    clearTimeout(timer);controller.abort();active--;waiting.shift()?.()
  }
}
export function reason(e){
  return ['limited','large','invalid','incomplete','missing'].includes(e.message)?e.message:'unavailable'
}
export async function refresh(board,fetcher=fetch) {
  try{
    const next=normalize(board,await request(endpoint(board),fetcher))
    if(board.jobs)next.changes=diff(board,next)
    return next
  }catch(e){return {...board,error:reason(e),attempted:now()}}
}
export async function refreshMany(boards,fetcher=fetch) {
  return Promise.all(boards.map(b=>refresh(b,fetcher)))
}
export async function detail(board,id,fetcher=fetch){
  requireValid(board.jobs.some(j=>j.id===id))
  const gh=boardURL(board.url).provider==='Greenhouse'
  const raw=await request(endpoint(board,gh?id:undefined),fetcher)
  const normalized=normalize(board,gh?{jobs:[raw],meta:{total:1}}:raw)
  const job=normalized.jobs.find(j=>j.id===id)
  requireValid(job,'missing')
  const row=gh?raw:(Array.isArray(raw)?raw:raw.jobs).find(j=>j.id===id && (normalized.provider!=='Ashby'||j.isListed===true))
  const body=gh?row.content:normalized.provider==='Ashby'?row.descriptionPlain:
    [row.descriptionPlain,...(row.lists||[]).map(l=>l.content),row.additionalPlain].join('\n')
  requireValid(typeof body==='string'&&body.trim()&&body.length<500000)
  return {job,checked:normalized.checked,body}
}
