import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import boards from '../data/boards.json' with {type:'json'}
import {search,flatten,reconcile,transition,manual,evidence,brief,plain,inPlace,latestBoards,observe,unavailable,aged} from '../src/core.js'
import {endpoint,boardURL,manualURL,normalize,diff,refreshMany,refresh,detail} from '../src/sources.js'
import {run} from '../scripts/tools.js'
const board={url:'https://job-boards.greenhouse.io/example'}
const one={id:1,internal_job_id:123,title:'ATE test engineer',location:{name:'Singapore'},absolute_url:board.url+'/jobs/1',updated_at:'2025-01-01T01:00:00Z'}
const raw=(...jobs)=>({jobs,meta:{total:jobs.length}})
const old=normalize(board,raw(one),'2026-01-01T01:00:00Z')
const job=flatten([old])[0]
const json=value=>async()=>Response.json(value)
const real=flatten(boards)
test('real metadata is unique, bounded and has only approved fields',()=>{
  assert.ok(real.length>20)
  assert.equal(new Set(real.map(j=>j.url)).size,real.length)
  for(const b of boards)for(const j of b.jobs){
    assert.deepEqual(Object.keys(j).sort(),['company','id','location','published','salary','title','updated','url'])
    assert.ok(j.url.endsWith(j.id))
    assert.equal(manualURL(j.url),j.url)
    assert.ok(Number.isFinite(Date.parse(b.checked)))
    assert.doesNotMatch(JSON.stringify(j),/@|<script/i)
  }
})
test('explicitly supplied public inputs match each snapshot ID, role and location',{skip:!process.env.RADAR_INPUT},()=>{
  let n=0
  for(const b of boards){
    const filename=b.provider==='Greenhouse'?b.slug+'-meta.json':b.provider==='Lever'?'mythic.json':'lumilens-compressed.json'
    const data=JSON.parse(readFileSync(process.env.RADAR_INPUT+'/'+filename))
    const records=data.jobs||data
    for(const j of b.jobs){
      const r=records.find(x=>String(x.id)===j.id)
      assert.equal(j.title,(r.title||r.text).trim())
      assert.equal(j.url,r.jobUrl||r.absolute_url||r.hostedUrl)
      assert.equal(j.location.split('; ')[0],(r.location?.name||r.location||r.categories.location).split('; ')[0].trim())
      if(b.provider==='Ashby')assert.equal(r.isListed,true)
      if(b.provider==='Greenhouse')assert.ok(r.internal_job_id)
      n++
    }
  }
  assert.ok(n>=20)
})
test('URLs are canonical; encoded host, userinfo, redirects, special links and private URLs rejected',()=>{
  for(const u of ['http://jobs.lever.co/a','https://localhost/a','https://127.0.0.1/a','https://[::1]/a','https://jobs.lever.co@localhost/a','https://jobs.lever.co:443/a','https://jobs.lever.co.x.org/a','https://jobs.lever.co./a','https://jobs%2elever.co/a','https://jobs.lever.co/a%2fb','https://jobs.lever.co/../a','https://jobs.lever.co/a?token=1','https://jobs.lever.co/a#x','https://jobs.lever.co/a/b','https://jobs.lever.co/..','https://jobs.lever.co/a\\b','https://jobs.lever.co/a%00','https://jobs.lever.co//a','https://jobs.lever.co/a\nfoo','javascript:alert(1)'])assert.throws(()=>endpoint({url:u}))
  assert.equal(endpoint({url:'https://jobs.eu.lever.co/demo'}),'https://api.eu.lever.co/v0/postings/demo?mode=json')
  assert.equal(boardURL('https://boards.greenhouse.io/example/').url,board.url)
  assert.throws(()=>endpoint(board,'../1'))
  assert.throws(()=>normalize(board,raw({...one,absolute_url:'https://other.org/jobs/1'})))
  for(const u of ['https://10.0.0.3/a','https://example.local/a','javascript:foo','https://user:pass@evil.com/job','https://127.1/a','file:///tmp/test','https://2130706433/x','https://example.org/a?token=x'])assert.throws(()=>manualURL(u))
})
test('prospect, general application, unlisted, malformed and duplicate data',()=>{
  assert.equal(normalize(board,raw(one,one,{internal_job_id:null},{...one,title:'General application'})).jobs.length,1)
  assert.throws(()=>normalize(board,raw({...one,title:'<img>'})))
  assert.throws(()=>normalize(board,raw(one,{...one,title:'Other'})))
  assert.throws(()=>normalize(board,{jobs:[one],meta:{total:2}}))
  const ash={url:'https://jobs.ashbyhq.com/example'}
  assert.deepEqual(normalize(ash,{jobs:[{isListed:false}]}).jobs,[])
  assert.throws(()=>normalize(ash,{jobs:[{}]}))
  assert.equal(job.published,null)
  assert.ok(job.updated)
})
test('deterministic priority, term boundaries, all industries, company & location filters',()=>{
  const others=[{...job,title:'Late shift',url:'b'},{...job,title:'Other',url:'c',location:'Shanghai'}]
  const a=search([...others,job])
  assert.deepEqual(search([job,...others.reverse()]),a)
  assert.equal(a[0].title,one.title)
  assert.equal(search(a,{q:'ATE'}).length,1)
  assert.equal(search(a,{place:'shanghai',role:'other',company:'example',location:'hai'}).length,1)
  assert.equal(search(a,{keywords:''}).length,a.length)
  assert.equal(search(a,{keywords:'other'})[0].title,'Other')
  assert.ok(inPlace('Beijing, China','other'))
  assert.ok(!inPlace('Shanghai, China','other'))
  assert.ok(!inPlace('Worldwide','shenzhen'))
})
test('fingerprints ignore timestamps; absent only after successful response; manual stage history',()=>{
  const later=normalize(board,raw({...one,updated_at:'2026-01-02T12:34:00Z'}))
  assert.deepEqual(diff(old,later),{added:[],changed:[],missing:[]})
  for(const prop of ['title','location','salary'])assert.equal(diff(old,{jobs:[{...job,[prop]:'changed'}]}).changed.length,1)
  const saved=transition(null,job,'saved')
  const applied=transition(saved,job,'applied',['role'])
  assert.equal(applied.history.length,2)
  assert.equal(transition(applied,job,'applied').history.length,2)
  assert.throws(()=>transition(saved,job,'auto'))
  const state={[job.url]:saved}
  assert.deepEqual(reconcile({},boards),{})
  assert.equal(reconcile(state,[{...old,error:'failed'}])[job.url].job.status,'stale')
  assert.equal(reconcile(state,[normalize(board,raw())])[job.url].job.status,'missing')
  assert.equal(reconcile(state,[])[job.url].job.status,'unknown')
})
test('manual import discards description, exports observable fields only',()=>{
  const body='&lt;script&gt;bad()&lt;/script&gt;\n&lt;img src="https://example.org/b"&gt;Python\nVisa sponsorship may be possible.\nContact a@example.org\nHourly wage: USD 100 per hour'
  const j=manual({title:'Example',company:'Example',url:'https://example.org/jobs/1?utm_source=demo',location:'Shanghai',body})
  assert.doesNotMatch(plain(body),/<script|bad\(|<img/)
  assert.equal(j.url,'https://example.org/jobs/1')
  assert.equal(j.evidence.sponsorship,null)
  assert.deepEqual(j.evidence.skills,['Python'])
  assert.equal(j.evidence.salary,'Hourly wage: USD 100 per hour')
  assert.match(j.evidence.visaExcerpt,/may be/)
  assert.doesNotMatch(JSON.stringify(brief(j)),/bad\(|a@|utm_|description/)
  assert.throws(()=>manual({...j,body:'a'.repeat(40001)}))
  assert.equal(evidence(job,'competitive salary').salary,null)
  assert.equal(evidence(job,'competitive salary').visaExcerpt,null)
})
test('detail GET is bounded to known postings and verifies identity',async()=>{
  let calls=0
  const d=await detail(old,'1',async(url,opts)=>{
    assert.equal(url,endpoint(board,'1'));assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit')
    assert.ok(opts.signal);calls++
    return Response.json({...one,content:'&lt;p&gt;Python&lt;/p&gt;'})
  })
  assert.deepEqual(evidence(job,d.body).skills,['Python'])
  await assert.rejects(detail(old,'0',()=>{calls++}))
  assert.equal(calls,1)
  await assert.rejects(detail(old,'1',json({...one,internal_job_id:null})))
})
test('multi-board refresh preserves stale jobs, rejects oversized and partial responses, limits concurrency',async()=>{
  let active=0,max=0
  const a=await refreshMany(Array(7).fill(old),async()=>{
    max=Math.max(max,++active)
    await new Promise(r=>setTimeout(r,8));active--
    return Response.json(raw(one))
  })
  assert.ok(max<=3&&a.every(b=>!b.error))
  const mixed=await refreshMany([old,boards.at(-1)],async url=>url.includes('greenhouse')?Response.json(raw(one)):new Response('',{status:404}))
  assert.equal(mixed[0].error,undefined)
  assert.ok(mixed[1].error)
  for(const get of [json({jobs:[]}),async()=>new Response('x',{headers:{'content-length':'90000000'}}),async()=>new Response('x',{status:206}),async()=>{throw Error('network')} ]){
    const stale=await refresh(old,get)
    assert.ok(stale.error);assert.equal(stale.checked,old.checked);assert.deepEqual(stale.jobs,old.jobs)
  }
})
test('both board formats filter selected detail including unlisted Ashby data',async()=>{
  for(const b of boards.slice(-2)){
    const j=b.jobs[0],ash=b.provider==='Ashby'
    const records=[ash?{...j,isListed:true,jobUrl:j.url,descriptionPlain:'Python'}:{id:j.id,text:j.title,hostedUrl:j.url,categories:{location:j.location},descriptionPlain:'Python'}]
    assert.equal((await detail(b,j.id,json(ash?{jobs:records}:records))).body.trim(),'Python')
    if(ash)await assert.rejects(detail(b,j.id,json({jobs:[{...records[0],isListed:false}]})))
  }
})
test('CLI and local MCP stdio agree, reject arbitrary network and file arguments',async()=>{
  await assert.rejects(run('refresh',{url:'https://example.org',confirm:true}))
  await assert.rejects(run('refresh',{}))
  await assert.rejects(run('search',{path:'file'}))
  const cli=spawnSync(process.execPath,['scripts/cli.js','search','--q','ATE','--limit','1'],{encoding:'utf8'})
  const params={name:'search',arguments:{q:'ATE',limit:1}}
  const input=['initialize','tools/list','tools/call'].map((method,id)=>JSON.stringify({jsonrpc:'2.0',id,method,params})).join('\n')+'\n'
  const m=spawnSync(process.execPath,['scripts/mcp.js'],{encoding:'utf8',input})
  const replies=m.stdout.trim().split('\n').map(x=>JSON.parse(x).result)
  assert.equal(replies[1].tools.length,4)
  assert.deepEqual(JSON.parse(cli.stdout),JSON.parse(replies[2].content[0].text))
})

test('salary requires an explicit, unambiguous monetary pay statement',()=>{
  const salary=text=>evidence(job,text).salary
  const actual='Annual base salary is USD 110,000.'
  for(const other of [
    'Annual learning allowance of $2,000.', '$100 per month wellness stipend.',
    'Benefits worth USD 20,000 annually.', 'Sign-on bonus: $25,000.',
    'Monthly expenses reimbursed up to $340.', 'Annual compensation allowance: $200.',
    'You pay $30 per month.', 'Price: $300 per year.', 'Salary review. Equipment budget: $250.',
    'Travel reimbursement pay: $2,000 annually.', '每月补贴人民币 500。'
  ]){
    assert.equal(salary(other),null,other)
    assert.equal(salary(other+' '+actual),actual,other)
    assert.equal(salary(actual+' '+other),actual,other)
  }
  for(const text of [
    'This internship is unpaid. Compensation: $500 per month. This is a housing stipend only.',
    'Meal compensation: $15 per day.', 'Interview compensation: $150.',
    'Compensation is SGD 6,500 per month', 'Compensation: $90,000.', 'Pay: $500.',
    'Unpaid internship. Salary: $500 per month.', 'Salary: $500. There is no salary.',
    'Salary: $500 per month. This is a housing stipend only.',
    'Benefits and allowances:<p>Base pay: $500.</p>', 'Salary: $500. This amount covers benefits.',
    'Salary: $500 per month. Housing allowance for 3 months.',
    'Base salary: $500. Housing allowance: $500.', 'Meal allowance. Hourly wage: $15.',
    'USD 100 per hour', 'Annual salary: 100,000', 'Base pay: $0', 'Base pay: USD -90,000',
    'Salary: USD 80,000 to EUR 85,000', 'Salary: $90,000 to $80,000', 'Salary: $12,34',
    'Salary $90,000 or $140,000', 'Compensation: $90k including bonus',
    'Salary: $75,000. Base salary: $55,000.', 'We pay $50 per hour for parking.'
  ])assert.equal(salary(text),null,text)
  for(const text of ['Hourly wage: $28.50/hour','Annual pay range: $88,000 to $99,000','Base salary is SGD 6,500 per month','年薪为人民币 50万。'])
    assert.equal(salary(text),text)
  assert.equal(evidence({...job,salary:'Allowance $70'},actual).salary,actual)
  const legacy=transition(null,{...job,evidence:{...evidence(job),salary:'Annual allowance of $2,000.'}},'reviewed',['role','pay'])
  const cleaned=reconcile({[job.url]:legacy},[old])[job.url]
  assert.equal(brief(cleaned.job).evidence.salary,null)
  assert.deepEqual(cleaned.checks,['role'])
})
test('structured pay is validated and preferred, authorization remains source wording only',()=>{
  const b=boards.find(b=>b.provider==='Lever'), {id,url}=b.jobs[0]
  const range={min:90000,max:120000,interval:'per-year',currency:'USD'}
  const normalized=overrides=>normalize(b,[{id,text:'Engineer',hostedUrl:url,salaryRange:{...range,...overrides}}]).jobs[0]
  assert.equal(evidence(normalized({}),'Annual salary: $100,000.').salary,'USD 90000 to 120000 / per-year')
  assert.equal(evidence(normalized({}),'This internship is unpaid.').salary,null)
  for(const invalid of [{min:0},{max:1},{currency:'XYZ'},{interval:'award'},{max:Infinity}])assert.equal(normalized(invalid).salary,null)
  for(const text of ['Based in Singapore, remote in China.', 'We sponsor a conference.', 'Visa sponsorship available. No visa sponsorship.', 'Visa card benefits.']){
    const ev=evidence(job,text)
    assert.equal(ev.visaExcerpt,null)
    assert.equal(ev.sponsorship,null)
  }
  for(const text of ['Visa sponsorship is not available.', 'We may sponsor work visas.', '必须已有工作许可。']){
    const ev=evidence(job,text)
    assert.equal(ev.visaExcerpt,text)
    assert.equal(ev.sponsorship,null)
  }
})
test('newer detail, board, missing and failed observations keep distinct original dates',()=>{
  const at=n=>new Date(Date.now()-60000+n*1000).toISOString()
  const times=Array.from({length:10},(_,i)=>at(i))
  const boardAt=n=>({...old,checked:times[n]})
  const all=['role','pay','visa','skills']
  const detailAt=(n,text)=>({...job,checked:times[n],status:'verified',evidence:evidence(job,text)})
  const original=detailAt(2,'Salary: $80,000. No visa sponsorship. Python.')
  const item={...transition(null,original,'interview',all),notes:'Fixture only'}
  const update=(item,...boards)=>reconcile({[job.url]:item},boards)[job.url]
  const failed={...boardAt(0),attempted:times[1],error:'offline'}
  assert.deepEqual(update(item,failed),item)
  assert.deepEqual(update(item,boardAt(2)),item)
  assert.deepEqual(observe(item,job),item)
  assert.deepEqual(transition(item,job,'interview',all),item)
  assert.deepEqual(observe(item,detailAt(3,'Salary: $90,000. No visa sponsorship. Python.')).checks,['role','visa','skills'])
  assert.deepEqual(observe(item,detailAt(3,'Salary: $80,000. Visa sponsorship available. Python.')).checks,['role','pay','skills'])
  const newer={...boardAt(4),jobs:[{...old.jobs[0],location:'New City'}]}
  const advanced=update(item,newer,boardAt(1))
  assert.equal(advanced.job.location,'New City')
  assert.deepEqual(advanced.checks,[])
  assert.equal(advanced.notes,item.notes)
  assert.deepEqual(advanced.history,item.history)
  assert.equal(advanced.state,'interview')
  assert.equal(brief(advanced.job).evidence.salary,null)
  assert.deepEqual(brief(advanced.job).previous,{checked:times[2],evidence:original.evidence})
  const offline={...failed,attempted:times[5]}
  assert.equal(latestBoards([newer,offline])[0].checked,times[4])
  const stale=update(item,offline,newer)
  assert.equal(stale.job.status,'stale')
  assert.equal(stale.job.checked,times[4])
  assert.equal(stale.job.failedAt,times[5])
  assert.equal(stale.job.previous.checked,times[2])
  const absent=update(item,{...boardAt(6),jobs:[]})
  assert.equal(absent.job.status,'missing')
  assert.deepEqual(absent.checks,[])
  assert.equal(absent.job.absentAt,times[6])
  assert.deepEqual(update(absent,newer),absent)
  const error=unavailable(absent,times[7])
  assert.equal(error.job.checked,times[2])
  assert.equal(error.job.failedAt,times[7])
  assert.equal(update(error,boardAt(8)).job.status,'snapshot')
  assert.equal(aged(new Date(Date.now()-7*86400000).toISOString()),true)
  assert.equal(aged(times[0]),false)
})

test('board refresh cannot resurrect structured salary rejected by verified detail',()=>{
  const b=boards.find(b=>b.provider==='Lever'),raw=b.jobs[0];const times=[0,1,2,3].map(i=>new Date(Date.now()-60000+i*1000).toISOString());
  const withPay={...raw,salary:'USD 500 to 500 / per-month'};const at=i=>({...b,checked:times[i],jobs:[withPay]});
  const snapshot=flatten([at(0)])[0];assert.equal(evidence(snapshot).salary,null);
  const checked={...snapshot,status:'verified',checked:times[1],evidence:evidence(snapshot,'This internship is unpaid. Compensation: $500 per month. This is a housing stipend only.')};
  assert.equal(checked.evidence.salary,null);let item=transition(null,checked,'saved',['role']);
  item=reconcile({[snapshot.url]:item},[at(2)])[snapshot.url];assert.equal(item.job.salary,withPay.salary);assert.equal(brief(item.job).evidence.salary,null);
  item=reconcile(JSON.parse(JSON.stringify({[snapshot.url]:item})),[at(3)])[snapshot.url];assert.equal(brief(item.job).evidence.salary,null);
  assert.equal(evidence(snapshot,'Monthly base salary: USD 500.').salary,withPay.salary);
  const legacy={...snapshot,evidence:{...evidence(snapshot),salary:withPay.salary}};assert.equal(brief(reconcile({[snapshot.url]:transition(null,legacy,'saved',['role','pay'])},[at(0)])[snapshot.url].job).evidence.salary,null);
})
