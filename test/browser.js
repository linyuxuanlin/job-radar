import {chromium} from 'playwright';import assert from 'node:assert/strict';import fs from 'node:fs/promises';
import boards from '../data/boards.json' with {type:'json'};import {search,flatten} from '../src/core.js';
const jobs=flatten(boards),query=search(jobs,{q:'ATE'}).length?'ATE':'test',expected=search(jobs,{q:query})[0];assert.ok(expected,'at least one relevant test title remains in source');
const base=process.env.RADAR_TEST_URL||'http://127.0.0.1:4173',live=base.startsWith('https:'),prefix=live?'live':'local';
const browser=await chromium.launch({headless:true,channel:'chrome',...(process.env.RADAR_TEST_PROXY?{proxy:{server:process.env.RADAR_TEST_PROXY}}:{})});
const cap=(p,n,w)=>p.screenshot({path:'screenshots/'+prefix+'-'+n+'-'+w+'.png'});
const widthOK=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'body overflow');
try{
 for(const [width,height] of [[1440,1000],[768,1024],[390,844],[320,780]]){
  const p=await browser.newPage({viewport:{width,height},acceptDownloads:true});let errors=[],requests=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>requests.push({u:r.url(),m:r.method()}));await p.route(/^https:\/\/(boards-api\.greenhouse\.io|api\.lever\.co|api\.eu\.lever\.co|api\.ashbyhq\.com)\//,r=>r.abort('failed'));
  const res=await p.goto(base+'/?qa='+Date.now(),{waitUntil:'networkidle',timeout:30000});assert.equal(res.status(),200);await p.locator('.choose').first().waitFor();await widthOK(p);assert.equal(await p.locator('.listhead .count').textContent(),String(jobs.length));assert.equal(await p.getByText('false',{exact:true}).count(),0);assert.doesNotMatch(await p.locator('body').innerText(),/^false$/m);await cap(p,'initial',width);
  assert.equal(await p.locator('.choose').first().locator('strong').textContent(),search(jobs)[0].title);let bb=await p.locator('.choose').first().boundingBox();assert.ok(bb.y<height,'first role not visible');
  await p.locator('#query').fill(query);assert.ok(Number(await p.locator('.listhead .count').textContent())>0);
  await p.locator('.choose').first().click();const pane=width<=900?p.locator('#drawer'):p.locator('#pane');await pane.locator('.detailtop').waitFor();assert.equal(await pane.locator('h2').first().textContent(),expected.title);assert.match(await pane.locator('.detailtop a.primary').getAttribute('href'),/^https:\/\/(job-boards.greenhouse.io|jobs.lever.co|jobs.ashbyhq.com)/);await cap(p,'detail',width);
  await pane.locator('.verify').click();await pane.locator('.error').waitFor({timeout:15000});assert.match(await pane.textContent(),/unknown|unavailable/i);
  await pane.locator('.review input').first().check();await p.locator('nav .count').filter({hasText:/^1$/}).waitFor();assert.equal(await p.locator('nav .count').textContent(),'1');
  if(width<=900)await p.keyboard.press('Escape');
  await p.reload({waitUntil:'networkidle'});await p.locator('#query').waitFor();assert.equal(await p.locator('#query').inputValue(),query);assert.equal(await p.locator('nav .count').textContent(),'1');
  await p.locator('.chips').getByRole('button',{name:'Shenzhen',exact:true}).click();await widthOK(p);await p.getByRole('button',{name:'Clear filters'}).first().click();
  await p.getByRole('button',{name:'Add job'}).click();const modal=p.locator('#modal');await modal.locator('[name=url]').fill('https://example.org/jobs/123');await modal.locator('[name=title]').fill('Fixture analyst');await modal.locator('[name=company]').fill('Example');await modal.locator('[name=location]').fill('Test city');await modal.locator('[name=body]').fill('Python. <img src=https://example.org/x> <script>bad()</script>');await modal.locator('button[type=submit]').click();await modal.waitFor({state:'hidden'});
  assert.equal(await p.locator('nav .count').textContent(),'2');if(width<=900&&await p.locator('#drawer').isVisible())await p.keyboard.press('Escape');
  await p.getByRole('button',{name:/Shortlist/}).click();await p.locator('.choose').filter({hasText:'Fixture analyst'}).click();await cap(p,'shortlist',width);if(width<=900)await p.keyboard.press('Escape');
  await p.locator('.intro').getByRole('button',{name:'Export'}).click();const out=JSON.parse(await modal.locator('textarea').inputValue());assert.equal(out.length,2);assert.ok(!JSON.stringify(out).includes('bad()'));const [md]=await Promise.all([p.waitForEvent('download'),modal.getByRole('button',{name:'Download Markdown'}).click()]);assert.match(await fs.readFile(await md.path(),'utf8'),/Fixture analyst/);await p.locator('.intro').getByRole('button',{name:'Export'}).click();const [json]=await Promise.all([p.waitForEvent('download'),modal.getByRole('button',{name:'Download JSON'}).click()]);assert.equal(JSON.parse(await fs.readFile(await json.path(),'utf8')).length,2);
  await widthOK(p);assert.deepEqual(errors,[]);assert.ok(requests.every(x=>x.m==='GET'));assert.deepEqual(requests.filter(x=>!x.u.startsWith(base)&&!/^https:\/\/(boards-api\.greenhouse\.io|api\.lever\.co|api\.eu\.lever\.co|api\.ashbyhq\.com)\//.test(x.u)&&!x.u.startsWith('https://static.cloudflareinsights.com/')),[]);console.log(width,'search / detail / failure / local save / manual / export / no upload passed');await p.close();
 }
 const p=await browser.newPage({viewport:{width:390,height:844}});await p.goto(base+'/zh/',{waitUntil:'networkidle'});await p.locator('.choose').first().click();await p.locator('#drawer h2').waitFor();assert.match(await p.locator('#drawer').textContent(),/来源证据/);await widthOK(p);await cap(p,'zh',390);await p.close();
 // Exercise persistence with an isolated synthetic GET. Keep the real source check separate.
 if(!live){
  const page=await browser.newPage({viewport:{width:1440,height:1000}})
  const sample=search(jobs)[0], board=boards.find(b=>b.url===sample.board)
  assert.equal(sample.provider,'Greenhouse')
  const checked=new Date(Date.parse(board.checked)+3600000)
  await page.clock.setFixedTime(checked)
  const route='https://boards-api.greenhouse.io/v1/boards/'+board.slug+'/jobs'
  const content='Annual learning allowance of $2,000. Annual base salary is USD 110,000. No visa sponsorship.'
  await page.route(route+'/'+sample.id,r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{
   id:Number(sample.id),internal_job_id:123,title:sample.title,company_name:sample.company,
   absolute_url:sample.url,location:{name:'Fixture City'},content
  }}))
  await page.goto(base+'/')
  const checks=page.locator('#pane .review input')
  const focused=locator=>locator.evaluate(node=>node===document.activeElement)
  await page.locator('.bookmark').first().click()
  await page.locator('.bookmark.selected').first().waitFor()
  assert.ok(await focused(page.locator('.bookmark').first()))
  await checks.first().click()
  await page.locator('#pane .review .muted').filter({hasText:'1 / 4'}).waitFor()
  await page.locator('#pane .verify').click()
  await page.locator('#pane .status.verified').waitFor()
  assert.equal(await checks.first().isChecked(),false)
  await page.reload()
  await page.locator('#query').fill('Fixture City')
  assert.equal(await page.locator('.listhead .count').textContent(),'1')
  await checks.nth(2).click()
  await page.locator('#pane .review .muted').filter({hasText:'1 / 4'}).waitFor()
  assert.ok(await focused(checks.nth(2)))
  await page.getByRole('button',{name:/Shortlist/}).click()
  assert.ok(await checks.nth(2).isChecked())
  await checks.nth(3).click()
  await page.locator('#pane .review .muted').filter({hasText:'2 / 4'}).waitFor()
  await page.getByRole('button',{name:'Explore',exact:true}).click()
  assert.ok(await checks.nth(3).isChecked())
  const sort=page.locator('.sort select')
  await sort.focus()
  await sort.selectOption('company')
  assert.ok(await focused(sort))
  await page.locator('#pane .review button.outline').click()
  const preview=page.getByRole('dialog',{name:'Export'})
  const [record]=JSON.parse(await preview.locator('textarea').inputValue())
  assert.equal(record.status,'verified')
  assert.equal(record.location,'Fixture City')
  assert.equal(record.evidence.salary,'Annual base salary is USD 110,000.')
  assert.equal(record.evidence.visaExcerpt,'No visa sponsorship.')
  assert.equal(record.checked,checked.toISOString())
  await page.close()
  console.log('synthetic verification / reload / review / focus / export passed')
  // Two pages in one context use real shared localStorage and origin locks.
  // Hold back only B's events to reproduce a suspended tab with an old snapshot.
  const context=await browser.newContext({viewport:{width:1440,height:1000}})
  const a=await context.newPage(), b=await context.newPage()
  await a.clock.setFixedTime(checked)
  await b.addInitScript(()=>{
    window.addEventListener('storage',event=>event.stopImmediatePropagation(),true)
  })
  await context.route(route+'/'+sample.id,r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{
    id:Number(sample.id),internal_job_id:123,title:sample.title,company_name:sample.company,
    absolute_url:sample.url,location:{name:sample.location},content
  }}))
  const savedRecord=p=>p.evaluate(url=>JSON.parse(localStorage.getItem('job-radar:v1')).saved[url],sample.url)
  const waitRecord=(p,stage,keys)=>p.waitForFunction(({url,stage,keys})=>{
    const item=JSON.parse(localStorage.getItem('job-radar:v1'))?.saved[url]
    return item?.state===stage && item.checks.join(',')===keys
  },{url:sample.url,stage,keys})
  await a.goto(base+'/')
  await a.locator('.bookmark').first().click()
  await waitRecord(a,'saved','')
  await b.goto(base+'/')
  await b.locator('#pane .status.snapshot').waitFor()
  await a.locator('#pane .verify').click()
  await a.locator('#pane .status.verified').waitFor()
  await a.locator('#pane .review input').nth(2).check()
  await waitRecord(a,'saved','pay')
  const verified=await savedRecord(a)
  assert.equal(verified.job.evidence.salary,'Annual base salary is USD 110,000.')
  assert.equal(verified.job.checked,checked.toISOString())
  await b.locator('#query').fill('ATE')
  assert.ok(await b.locator('#pane .status.snapshot').isVisible())
  assert.deepEqual(await savedRecord(b),verified)
  await b.locator('.review select').selectOption('reviewed')
  await waitRecord(b,'reviewed','pay')
  await b.locator('#pane .status.verified').waitFor()
  await b.locator('#pane .review input').nth(1).check()
  await waitRecord(b,'reviewed','pay,skills')
  await a.locator('#pane .review input[data-focus^="skills:"]:checked').waitFor()
  await b.reload()
  await b.locator('#pane .status.verified').waitFor()
  assert.equal(await b.locator('#query').inputValue(),'ATE')
  assert.deepEqual((await savedRecord(b)).job,verified.job)
  assert.ok(await b.locator('#pane .review input').nth(2).isChecked())
  await a.locator('.bookmark').first().click()
  await a.locator('#modal button.primary').click()
  await a.locator('nav .count').filter({hasText:/^0$/}).waitFor()
  await b.locator('.review select').selectOption('applied')
  await b.locator('#warning').waitFor()
  assert.match(await b.locator('#warning').textContent(),/Reload and retry/)
  await b.reload()
  await b.locator('#query').waitFor()
  assert.equal(await savedRecord(b),undefined)
  await context.close()
  console.log('two-tab stale ATE / verified salary / stage / checks / sync / delete passed')
 }
 // Real source check, not an intercepted response. The source may deny access; the UI must say so.
 const q=await browser.newPage({viewport:{width:1440,height:1000}});let actual=[];
 q.on('response',r=>{if(r.url().startsWith('https://boards-api.greenhouse.io/'))actual.push(r.status())});
 await q.goto(base+'/?sourceqa='+Date.now(),{waitUntil:'networkidle'});const sample=jobs.find(j=>j.id==='4728526005'&&j.provider==='Greenhouse')||search(jobs.filter(j=>j.provider==='Greenhouse'))[0];assert.ok(sample);await q.locator('#query').fill(sample.title);await q.locator('.choose').filter({hasText:sample.title}).first().click();
 await q.locator('#pane .verify').click();await q.waitForFunction(()=>document.querySelector('#pane .status')?.textContent.includes('Found at check')||document.querySelector('#pane .error'),{timeout:35000});console.log('actual source',actual,await q.locator('#pane .status').textContent());await cap(q,'actual',1440);await q.getByRole('navigation').getByRole('button',{name:'Sources',exact:true}).click();await q.getByRole('button',{name:'Refresh '+boards[0].company,exact:true}).click();await q.getByRole('button',{name:'Refresh '+boards[0].company,exact:true}).waitFor();await q.waitForFunction(company=>!Array.from(document.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')==='Refresh '+company)?.disabled,boards[0].company,{timeout:35000});await cap(q,'sources',1440);console.log('real board refresh',await q.locator('.board').first().textContent());await q.close();
}finally{await browser.close()}
