import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseHTML} from 'linkedom'
import {setImmediate as tick} from 'node:timers/promises'
import boards from '../data/boards.json' with {type:'json'}
import {search,flatten} from '../src/core.js'
const jobs=flatten(boards),query=search(jobs,{q:'ATE'}).length?'ATE':'test';

const memory=new Map()
// DOM actions run synchronously in this harness. Playwright uses real Web Locks.
navigator.locks={request:(name,fn)=>fn({name})}
globalThis.localStorage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}
let small=false, calls=[]
globalThis.matchMedia=()=>({matches:small})
globalThis.fetch=async(url,opts)=>{
  calls.push(url)
  assert.equal(opts.method,'GET')
  throw Error('offline')
}
globalThis.FormData=class {
  constructor(node){this.node=node}
  *[Symbol.iterator](){for(const field of this.node.querySelectorAll('[name]'))yield [field.name,field.value]}
}
const $=s=>document.querySelector(s)
async function boot(zh=false){
  small=zh
  globalThis.document=parseHTML(readFileSync(zh?'dist/zh/index.html':'dist/index.html','utf8')).document
  for(const d of document.querySelectorAll('dialog')){
    d.close=()=>{d.open=false};d.showModal=()=>{d.open=true}
  }
  await import('../dist/app.js?test='+Math.random())
}
function input(node,value){
  node.value=value
  node.dispatchEvent(new document.defaultView.Event('input'))
}
async function submit(fields){
  for(const [k,v] of Object.entries(fields))input($('[name="'+k+'"]'),v)
  $('form').dispatchEvent(new document.defaultView.Event('submit',{cancelable:true}))
  await tick()
}
test('built site entry, real data, failure, local reload, filters, manual form, export and Chinese drawer',async()=>{
  await boot()
  assert.equal($('.listhead .count').textContent,String(boards.flatMap(b=>b.jobs).length))
  assert.equal($('nav .count').textContent,'0')
  assert.equal(calls.length,0)
  input($('#query'),query)
  assert.ok(+$('.listhead .count').textContent>0)
  assert.equal($('.detailtop .primary').getAttribute('href'),$('.current .choose')&&search(jobs,{q:query})[0].url)
  $('.verify').click()
  await tick()
  assert.match($('#pane').textContent,/unavailable/)
  assert.equal(calls.length,1)
  $('.bookmark').click()
  assert.equal($('nav .count').textContent,'1')
  $('.review input').click()
  await boot()
  assert.equal($('#query').value,query)
  assert.equal($('nav .count').textContent,'1')
  $('.chips button:nth-child(3)').click()
  assert.equal($('.listhead .count').textContent,String(search(jobs,{q:query,place:'shenzhen'}).length))
  $('.chips .bare').click()
  $('.intro button').click()
  await submit({url:'https://example.org/jobs/123',title:'Fixture analyst',company:'Example',location:'Test city',body:'Python. <img src=x> <script>bad()</script>'})
  assert.equal($('nav .count').textContent,'2')
  assert.match($('.detailtop').textContent,/Fixture analyst/)
  $('.intro button:last-child').click()
  const data=JSON.parse($('#modal textarea').textContent)
  assert.equal(data.length,2)
  assert.ok(!JSON.stringify(data).includes('bad()'))
  assert.equal(calls.length,1)
})

const saved=url=>JSON.parse(memory.get('job-radar:v1')).saved[url]
function changeCheck(node,checked){
  node.checked=checked
  node.dispatchEvent(new document.defaultView.Event('change'))
}
function review(index,checked=true){
  changeCheck(document.querySelectorAll('.review input')[index],checked)
}
const navigate=index=>$('nav button:nth-child('+index+')').click()
test('built app resolves verified evidence before filtering, review, reloading and exporting',async t=>{
  memory.clear()
  const sample=search(jobs)[0]
  assert.equal(sample.provider,'Greenhouse')
  const board=boards.find(b=>b.url===sample.board)
  const start=Date.parse(board.checked)+3600000
  t.mock.timers.enable({apis:['Date'],now:start})
  const salary='Annual base salary is USD 110,000.'
  const visa='No visa sponsorship is available.'
  const changed={id:Number(sample.id),internal_job_id:123,title:sample.title,company_name:sample.company,
    absolute_url:sample.url,location:{name:'Fixture City'},first_published:sample.published,updated_at:sample.updated,
    content:'Annual learning allowance of $2,000. '+salary+' '+visa+' Python.'}
  let response=changed
  const originalFetch=globalThis.fetch
  t.after(()=>{globalThis.fetch=originalFetch})
  globalThis.fetch=async(url,opts)=>{
    assert.equal(opts.method,'GET')
    assert.equal(opts.credentials,'omit')
    assert.ok(url.startsWith('https://boards-api.greenhouse.io/v1/boards/'+board.slug+'/jobs'))
    if(!response)throw Error('offline')
    return Response.json(response)
  }
  await boot()
  assert.match($('#coverage').textContent,new RegExp(search(jobs).filter(j=>j.hits.length).length+' match title priorities'))
  assert.match($('#pane').textContent,/Not checked/)
  review(0);review(2);review(3)
  assert.deepEqual(saved(sample.url).checks,['role','pay','visa'])
  $('.verify').click()
  await tick()
  const verified=saved(sample.url)
  assert.deepEqual(verified.checks,[])
  assert.equal(verified.job.status,'verified')
  assert.equal(verified.job.location,'Fixture City')
  assert.equal(verified.job.checked,new Date(start).toISOString())
  assert.equal(verified.job.evidence.salary,salary)
  assert.equal(verified.job.evidence.visaExcerpt,visa)
  assert.match($('#pane').textContent,/Not established/)
  await boot()
  assert.match($('.current').textContent,/Fixture City/)
  assert.match($('#pane').textContent,/110,000/)
  assert.equal($('.status').textContent,'Found at check')
  review(1)
  input($('#query'),'Fixture City')
  assert.equal($('.listhead .count').textContent,'1')
  navigate(2)
  review(2)
  navigate(1)
  review(1,false)
  assert.deepEqual(saved(sample.url).checks,['pay'])
  assert.deepEqual(saved(sample.url).job,verified.job)
  navigate(2)
  $('.intro button:last-child').click()
  const [out]=JSON.parse($('#modal textarea').textContent)
  assert.equal(out.evidence.salary,salary)
  assert.equal(out.evidence.visaExcerpt,visa)
  assert.equal(out.evidenceAt,verified.job.checked)
  assert.doesNotMatch(JSON.stringify(out),/allowance/)
  assert.equal($('#modal').getAttribute('aria-labelledby'),$('#modal h2').id)
  $('#modal').close()
  async function refreshWith(raw){
    response=raw
    t.mock.timers.tick(1000)
    navigate(3)
    $('.board button').click()
    await tick()
    navigate(2)
  }
  await refreshWith(null)
  assert.equal(saved(sample.url).job.status,'stale')
  assert.deepEqual(saved(sample.url).checks,[])
  assert.match($('#pane').textContent,/Check unavailable/)
  assert.match($('.prior').textContent,/110,000/)
  assert.equal($('.prior time').getAttribute('datetime'),verified.job.checked)
  await boot()
  assert.equal($('.status').textContent,'Refresh failed · availability unknown')
  review(0)
  await refreshWith({jobs:[],meta:{total:0}})
  assert.equal(saved(sample.url).job.status,'missing')
  assert.deepEqual(saved(sample.url).checks,[])
  assert.equal(saved(sample.url).job.checked,verified.job.checked)
  assert.equal(saved(sample.url).job.absentAt,new Date(start+2000).toISOString())
  await boot()
  assert.equal($('.listhead .count').textContent,'0')
  navigate(2)
  assert.match($('.prior').textContent,/No visa sponsorship/)
  await refreshWith({jobs:[{...changed,location:{name:'Updated City'}}],meta:{total:1}})
  assert.equal($('.status').textContent,'Listed in snapshot')
  assert.match($('.detailtop').textContent,/Updated City/)
  assert.equal($('.prior time').getAttribute('datetime'),verified.job.checked)
  assert.match($('.prior').textContent,/110,000/)
  assert.equal(saved(sample.url).job.checked,new Date(start+3000).toISOString())
  await boot()
  navigate(2)
  assert.match($('.prior').textContent,/No visa sponsorship/)
  assert.match($('#pane').textContent,/Not checked/)
  response=changed
  t.mock.timers.tick(1000)
  $('.verify').click()
  await tick()
  review(2)
  response=null
  t.mock.timers.tick(1000)
  $('.verify').click()
  await tick()
  await boot()
  assert.match($('.status').textContent,/Availability unknown/)
  assert.deepEqual(saved(sample.url).checks,[])
  assert.equal($('.prior time').getAttribute('datetime'),new Date(start+4000).toISOString())
  assert.match($('.prior').textContent,/110,000/)
  navigate(2)
  $('.intro button:last-child').click()
  const [previous]=JSON.parse($('#modal textarea').textContent)
  assert.equal(previous.evidenceIsHistorical,true)
  assert.equal(previous.failedAt,new Date(start+5000).toISOString())
  assert.equal(previous.evidenceAt,new Date(start+4000).toISOString())
})
test('disabled boards, empty location searches and shortlist stages have functional recovery',async()=>{
  memory.clear()
  await boot()
  input($('#query'),'ATE')
  $('.chips button:nth-child(3)').click()
  assert.equal($('#pane').hidden,true)
  assert.equal($('.empty button').textContent,'Search all locations')
  $('.empty button').click()
  assert.ok($('.choose'))
  assert.equal($('#query').value,'ATE')
  input($('#query'),'no such fixture')
  $('.empty button').click()
  assert.equal($('#query').value,'')
  $('.bookmark').click()
  navigate(2)
  $('.chips button:nth-child(3)').click()
  assert.equal($('.empty button').textContent,'View all saved jobs')
  $('.empty button').click()
  assert.ok($('.choose'))
  navigate(3)
  for(let i=0;i<boards.length;i++)changeCheck(document.querySelectorAll('.board input')[i],false)
  navigate(1)
  assert.equal($('.empty button').textContent,'Manage sources')
  $('.empty button').click()
  assert.ok($('.board'))
  changeCheck($('.board input'),true)
  navigate(1)
  assert.equal($('.listhead .count').textContent,String(boards[0].jobs.length))
})

const storageKey='job-radar:v1'
const useTab=doc=>{globalThis.document=doc}
function storageEvent(){
  const win=document.defaultView
  win.dispatchEvent(Object.assign(new win.Event('storage'),{key:storageKey}))
}
function setStage(value){
  const select=$('.review select')
  select.querySelector('[value="'+value+'"]').selected=true
  select.dispatchEvent(new document.defaultView.Event('change'))
}
test('shared v1, delayed storage events: stale ATE filter, review, stage, source, delete and reload',async t=>{
  memory.clear()
  const sample=search(jobs)[0],url=sample.url
  t.mock.timers.enable({apis:['Date'],now:Date.parse(sample.checked)+3600000})
  const salary='Annual base salary is USD 110,000.'
  let content=salary
  t.mock.method(globalThis,'fetch',async()=>Response.json({
    id:Number(sample.id),internal_job_id:123,title:sample.title,company_name:sample.company,
    absolute_url:url,location:{name:sample.location},content
  }))
  await boot()
  const a=document
  $('.bookmark').click()
  await boot()
  const b=document
  assert.equal($('.status').textContent,'Listed in snapshot')
  useTab(a)
  $('.verify').click()
  await tick()
  review(2)
  const verified=saved(url)
  assert.equal(verified.job.status,'verified')
  assert.equal(verified.job.evidence.salary,salary)
  assert.deepEqual(verified.checks,['pay'])
  const raw=memory.get(storageKey)
  useTab(b)
  input($('#query'),'ATE')
  assert.equal($('.status').textContent,'Listed in snapshot')
  assert.equal(memory.get(storageKey),raw)
  await boot()
  assert.equal($('#query').value,'ATE')
  assert.equal($('.status').textContent,'Found at check')
  assert.deepEqual(saved(url),verified)

  useTab(b)
  const stalePay=document.querySelectorAll('.review input')[2]
  setStage('reviewed')
  assert.equal(saved(url).state,'reviewed')
  assert.deepEqual(saved(url).job,verified.job)
  assert.deepEqual(saved(url).checks,['pay'])
  changeCheck(stalePay,true)
  assert.match($('#warning').textContent,/Reload and retry/)
  review(1)
  useTab(a)
  review(3)
  assert.deepEqual(saved(url).checks,['pay','skills','visa'])
  assert.equal(saved(url).state,'reviewed')
  assert.deepEqual(saved(url).job,verified.job)
  const other=search(jobs)[1].url
  document.querySelectorAll('.bookmark')[1].click()
  const unrelated=saved(other)
  assert.ok(unrelated)

  // B's confirmation predates A's new observation. It cannot remove that record.
  useTab(b)
  $('.bookmark').click()
  useTab(a)
  t.mock.timers.tick(1000)
  content='Base salary is SGD 6,500 per month'
  $('.verify').click()
  await tick()
  assert.deepEqual(saved(url).checks,['skills','visa'])
  useTab(b)
  $('#modal button.primary').click()
  assert.equal(saved(url).job.evidence.salary,content)
  assert.match($('#warning').textContent,/Reload and retry/)
  assert.deepEqual(saved(other),unrelated)
  review(2)
  useTab(a)
  storageEvent()
  assert.match($('#pane').textContent,/SGD 6,500/)
  assert.ok(document.querySelectorAll('.review input')[2].hasAttribute('checked'))
  $('.bookmark').click()
  $('#modal button.primary').click()
  assert.equal(saved(url),undefined)
  useTab(b)
  setStage('applied')
  assert.match($('#warning').textContent,/Reload and retry/)
  input($('#query'),'ATE')
  await boot()
  assert.equal(saved(url),undefined)
  assert.deepEqual(saved(other),unrelated)
  assert.equal($('nav .count').textContent,'1')
})

test('legacy manual and prior compensation are scrubbed on load, including pay checks and export',async()=>{
  memory.clear()
  const url='https://example.org/jobs/44'
  const salary='Compensation is SGD 6,500 per month'
  const ev={salary,skills:[],sponsorship:null,visaExcerpt:null}
  const job={url,title:'ATE',location:'City',company:'Example',status:'manual',provider:'Manual',salary:null,
    evidence:ev,previous:{checked:jobs[0].checked,evidence:ev}}
  const entry={job,state:'saved',checks:['pay','role'],history:[{state:'saved',at:jobs[0].checked}]}
  memory.set(storageKey,JSON.stringify({filters:{q:'ATE'},saved:{[url]:entry},manual:[job],hidden:[],overrides:[]}))
  await boot()
  assert.equal($('#query').value,'ATE')
  assert.deepEqual(saved(url).checks,['role'])
  assert.equal(saved(url).job.previous.evidence.salary,null)
  assert.equal(saved(url).job.evidence.salary,null)
  assert.equal(JSON.parse(memory.get(storageKey)).manual[0].evidence.salary,null)
  navigate(2)
  $('.intro button:last-child').click()
  assert.doesNotMatch($('#modal textarea').textContent,/6,500/)
  $('#modal').close()
  $('.review button.bare').click()
  $('#modal button.primary').click()
  assert.equal(saved(url),undefined)
  assert.deepEqual(JSON.parse(memory.get(storageKey)).manual,[])
})

test('missing locks, ambiguous writes and malformed storage never report a successful save',async t=>{
  memory.clear()
  await boot()
  const locks=navigator.locks
  t.after(()=>{navigator.locks=locks})
  navigator.locks=undefined
  $('.bookmark').click()
  assert.equal(memory.has(storageKey),false)
  assert.match($('#warning').textContent,/Reload and retry/)
  assert.equal($('nav .count').textContent,'0')
  navigator.locks=locks
  const set=t.mock.method(localStorage,'setItem',()=>{})
  await boot()
  $('.bookmark').click()
  assert.match($('#notice').textContent,/Reload and retry/)
  assert.equal($('nav .count').textContent,'0')
  set.mock.restore()
  memory.set(storageKey,'{')
  $('.bookmark').click()
  assert.equal(memory.get(storageKey),'{')
  assert.equal($('nav .count').textContent,'0')
})

test('delayed detail cannot recreate a removed entry or overwrite a new save of the same URL',async t=>{
  memory.clear()
  const sample=search(jobs)[0],url=sample.url
  t.mock.timers.enable({apis:['Date'],now:Date.parse(sample.checked)+3600000})
  let finish
  t.mock.method(globalThis,'fetch',()=>new Promise(resolve=>{finish=resolve}))
  await boot()
  const beforeSave=document
  await boot()
  const a=document
  $('.bookmark').click()
  await boot()
  const b=document
  $('.verify').click()
  useTab(a)
  $('.bookmark').click()
  useTab(beforeSave)
  review(1)
  assert.equal(saved(url),undefined)
  assert.match($('#warning').textContent,/Reload and retry/)
  useTab(a)
  $('.bookmark').click()
  const newSave=saved(url)
  useTab(b)
  finish(Response.json({id:Number(sample.id),internal_job_id:123,title:sample.title,
    company_name:sample.company,absolute_url:url,location:{name:sample.location},content:'Salary: $95,000.'}))
  await tick()
  assert.deepEqual(saved(url),newSave)
  assert.match($('#warning').textContent,/Reload and retry/)
})

test('unpaid stipend detail stays unknown in the pane, saved job and JSON after reload',async t=>{
  memory.clear()
  const sample=search(jobs)[0]
  t.mock.timers.enable({apis:['Date'],now:Date.parse(sample.checked)+3600000})
  t.mock.method(globalThis,'fetch',async()=>Response.json({
    id:Number(sample.id),internal_job_id:123,title:sample.title,company_name:sample.company,
    absolute_url:sample.url,location:{name:sample.location},
    content:'This internship is unpaid. Compensation: $500 per month. This is a housing stipend only.'
  }))
  await boot()
  $('.verify').click()
  await tick()
  assert.equal($('.status').textContent,'Found at check')
  assert.doesNotMatch($('#pane').textContent,/500 per month/)
  $('.bookmark').click()
  await boot()
  assert.equal(saved(sample.url).job.evidence.salary,null)
  $('.review button.outline').click()
  const [record]=JSON.parse($('#modal textarea').textContent)
  assert.equal(record.evidence.salary,null)
})
