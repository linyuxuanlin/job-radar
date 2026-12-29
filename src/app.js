import seed from './snapshot.js'
import {boardURL,refreshMany,refresh,detail,reason,manualURL} from './sources.js'
import {preset,places,flatten,search,manual,transition,reconcile,brief,evidence,terms} from './core.js'
import {el,div,span,btn,icon,link,field,select,fmt,t,zh,path,labels,placesLabel,errorText} from './ui.js'

const root=document.querySelector('main'), nav=document.querySelector('header'), dialog=document.querySelector('#modal'), drawer=document.querySelector('#drawer')
const small=matchMedia('(max-width: 900px)')
const key='job-radar:v1'
const defaults={q:'',role:'',company:'',location:'',place:'world',source:'',sort:'priority',keywords:preset,skills:''}
const fresh=()=>({filters:{...defaults},saved:{},manual:[],overrides:[],hidden:[]})
let state=fresh(), storageError=false
try{
  const data=JSON.parse(localStorage.getItem(key))
  if(data?.filters && data.saved && [data.manual,data.overrides,data.hidden].every(Array.isArray)){
    const valid=j=>manualURL(j.url)===j.url && typeof j.title==='string' && typeof j.location==='string' && typeof j.company==='string'
    if(![...data.manual,...Object.values(data.saved).map(x=>x.job),...data.overrides.flatMap(b=>b.jobs)].every(valid))throw Error()
    data.overrides.forEach(b=>boardURL(b.url))
    state=data
  }
}catch{storageError=true}
const f=state.filters, details=new Map(), failures=new Map(), loading=new Set()
let selected='', tab='explore', stage='', limit=40, results=[], busy=false, timer
const allBoards=()=>[...seed.map(b=>{
  const local=state.overrides.find(o=>o.url===b.url)
  return local && (local.attempted||local.checked)>(b.attempted||b.checked)?local:b
}),...state.overrides.filter(o=>!seed.some(b=>b.url===o.url))]
const boards=()=>allBoards().filter(b=>!state.hidden.includes(b.url))
function persist(){
  try{localStorage.setItem(key,JSON.stringify(state))}
  catch{storageError=true}
  document.querySelector('#warning').hidden=!storageError
}
function sync(){
  state.saved=reconcile(state.saved,allBoards())
  if(f.source && !boards().some(b=>b.url===f.source))f.source=''
  persist()
}
sync()
function notice(text){
  const box=document.querySelector('#notice')
  box.textContent=text;box.hidden=false;clearTimeout(timer);timer=setTimeout(()=>box.hidden=true,3200)
}
const close=()=>dialog.close()
const closeBtn=fn=>btn('',fn,'bare square','close',{'aria-label':t('Close','关闭')})
function modal(title,...kids){
  dialog.replaceChildren(div('between',el('h2','',title),closeBtn(close)),...kids)
  if(!dialog.open)dialog.showModal()
}
const row=(k,v)=>div('fact',span('',k),span('',v))
const unknown=t('Unknown','未知')
const filterTitle=t('Filters','筛选')
const addLabel=t('Add job','添加岗位'), exportLabel=t('Export','导出')
const modes={explore:t('Explore','探索'),shortlist:t('Shortlist','收藏夹'),sources:t('Sources','来源')}
const sortLabels={priority:t('Preset priority','预设优先'),recent:t('Latest published','最近发布'),company:t('Company A to Z','按公司名称')}
const presetName=()=>f.keywords===preset?t('Semiconductor / ATE','半导体 / ATE'):f.keywords?t('Custom roles','自定义岗位'):t('All industries','全部行业')
function header(){
  nav.replaceChildren(div('shell head',link(path+'/',[el('img',{src:'/mark.svg',alt:'',width:36,height:36}),t('Job Radar','岗位雷达')],'brand'),
    el('nav','',Object.entries(modes).map(([k,v],i)=>btn([v,i===1?span('count',Object.keys(state.saved).length):null],()=>{tab=k;selected='';stage='';limit=40;render()},tab===k?'active':'',['search','save','stack'][i],{'aria-pressed':String(tab===k)}))),
    div('actions',link(path+'/guide/',[icon('book'),t('Guide','指南')],'guide'),link(zh?'/':'/zh/',[icon('language'),zh?'EN':'中文'],'lang'),btn('',settings,'bare square','settings',{'aria-label':t('Settings','设置')}))))
}
function render(){
  header()
  if(tab==='sources')return sources()
  const short=tab==='shortlist', b=boards()
  const dates=b.map(x=>x.checked).sort()
  const summary=short?t('Stored in this browser. Stage changes are private notes only.','记录保存在当前浏览器，阶段仅供自己跟进。'):
    t(b.length+' employer boards',b.length+' 个雇主招聘板')+(b.length?'  ·  '+t('Snapshot from ','快照起始 ')+fmt(dates[0],true):'')
  root.replaceChildren(div('between intro',div('',el('h1','',short?t('My shortlist','我的收藏'):t('Explore jobs','探索岗位')),div('sub',icon(short?'lock':'clock',15),summary)),
    div('actions',btn(addLabel,addManual,'outline','add'),short?btn(exportLabel,()=>exportJobs(),'primary','export',{disabled:!Object.keys(state.saved).length}):btn(busy?t('Refreshing…','刷新中…'):t('Refresh sources','刷新来源'),()=>update(b),'outline','refresh',{disabled:busy||!b.length}))),
    ...(b.some(x=>x.error)?[div('error',t('Some boards are stale. Current availability is unknown.','部分来源刷新失败，当前状态未知。'),btn(modes.sources,()=>{tab='sources';render()},'bare'))]:[]),
    short?div('chips',[['',t('All','全部')],...Object.entries(labels)].map(([k,v])=>btn(v,()=>{stage=k;render()},stage===k?'picked':''))):toolbar(),
    div('work',el('section',{id:'list'}),el('aside',{id:'pane'})))
  showResults()
}
function toolbar(){
  const input=el('input',{id:'query',value:f.q,type:'search',maxlength:150,'aria-label':t('Search jobs','搜索岗位'),placeholder:t('Search roles, companies, or locations','搜索岗位、公司或地点'),oninput:e=>{f.q=e.target.value;limit=40;persist();showResults()}})
  const n=['role','location','company','source'].filter(k=>f[k]).length
  return div('tools',div('bar',div('search',icon('search',21),input,el('kbd','','/')),
    btn([presetName(),icon('down',16)],presets,'preset',f.keywords?'chip':'globe'),btn(filterTitle+(n?' ('+n+')':''),filters,'outline','filter')),
    div('chips',places.map(k=>btn(placesLabel[k],()=>{f.place=k;limit=40;persist();render()},k===f.place?'picked':'',k==='world'?'globe':null,{'aria-pressed':String(k===f.place)})),
      (n||f.q||f.place!=='world')?btn(t('Clear filters','清除筛选'),clearFilters,'bare','close'):null))
}
function clearFilters(){
  Object.assign(f,{role:'',location:'',company:'',source:'',q:'',place:'world'});limit=40;persist();render()
}
function decorate(j){
  const d=details.get(j.url)
  const job=d?{...j,...d}:j
  return failures.has(j.url)?{...job,status:'unknown'}:job
}
function showResults(){
  const short=tab==='shortlist'
  const list=document.querySelector('#list')
  if(!list)return
  const jobs=short?Object.values(state.saved).filter(v=>!stage||stage===v.state).map(v=>v.job):[...state.manual,...flatten(boards())]
  results=search(jobs.map(decorate),short?{keywords:f.keywords,sort:f.sort}:f)
  if(!results.slice(0,limit).some(j=>j.url===selected))selected=results[0]?.url||''
  list.replaceChildren(div('between listhead',el('h2',{'aria-live':'polite'},t('Jobs','岗位'),span('count',results.length)),
    div('sort',icon('sort',16),select(t('Sort by','排序'),sortLabels,f.sort,s=>{f.sort=s;limit=40;selected='';persist();showResults()}),icon('down',15))),
    div('rows',results.slice(0,limit).map(jobRow),
      results.length>limit&&btn(t('Show more jobs','显示更多岗位'),()=>{limit+=40;showResults();document.querySelectorAll('.choose')[limit-40]?.focus()},'more'),
      !results.length&&div('empty',icon(short?'save':'search',32),el('h3','',short?t('No jobs in this stage','这个阶段还没有岗位'):t('No matches on these boards','当前来源中没有匹配岗位')),short?btn(t('Explore jobs','探索岗位'),()=>{tab='explore';render()},'outline'):btn(t('Clear filters','清除筛选'),clearFilters,'outline'))))
  showDetail()
}
function tile(j){
  const i=seed.findIndex(b=>b.url===j.board)
  return span('tile c'+i,span('',j.company.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()))
}
function saveButton(j,mini=false){
  const saved=!!state.saved[j.url],title=saved?t('Remove from shortlist','取消收藏'):t('Save','收藏')
  return btn([icon('save',18,saved),!mini&&(saved?labels.saved:title)],()=>{
    if(saved){
      if(state.saved[j.url].history.length>1||state.saved[j.url].checks.length){
        return modal(title,el('p','',t('This also removes your review history for this job.','此操作会同时删除该岗位的核对记录。')),btn(title,()=>{close();remove(j)},'primary'))
      }
      remove(j)
    }else{state.saved[j.url]=transition(null,j,'saved');persist();header();showResults();notice(t('Saved to shortlist','已加入收藏夹'))}
  },(mini?'bare square bookmark':'outline')+(saved?' selected':''),null,{'aria-label':title+(mini?' '+j.title:''),title})
}
function remove(j){delete state.saved[j.url];persist();header();showResults();notice(t('Removed from shortlist','已取消收藏'))}
function jobRow(j,index){
  const stageName=labels[state.saved[j.url]?.state]
  const meta=j.status==='manual'?t('Manual','手动'):j.status==='missing'?t('Not found','未找到'):['unknown','stale'].includes(j.status)?t('Unverified','待核实'):j.provider
  return div('job'+(j.url===selected?' current':''),
    btn([tile(j),span('jobtext',el('strong','',j.title),span('company',j.company),span('loc',icon('pin',14),span('',j.location||unknown))),span('meta',stageName||meta)],
      ()=>choose(index),'choose',null,{'aria-pressed':String(selected===j.url),onkeydown:e=>{
        const next=index+({'ArrowDown':1,'ArrowUp':-1}[e.key]||0)
        if(next!==index&&results[next]){e.preventDefault();if(next>=limit)limit+=40;choose(next,false)}
      }}),saveButton(j,true))
}
function choose(index,open=true){
  selected=results[index].url
  showResults()
  document.querySelectorAll('.choose')[index]?.focus({preventScroll:open})
  if(open&&small.matches&&!drawer.open)drawer.showModal()
  if(!small.matches)document.querySelector('#pane').scrollTop=0
  drawer.scrollTop=0
}
const reviewKeys={role:t('Role and location','岗位和地点'),skills:t('Required skills','技能要求'),pay:t('Compensation','薪酬'),visa:t('Work authorization','工作许可')}
function showDetail(){
  const j=results.find(j=>j.url===selected)
  const pane=small.matches?drawer:document.querySelector('#pane')
  if(!pane)return
  if(!j){drawer.close();pane.replaceChildren(div('empty',icon('target',34),t('Select a job to inspect the source.','选择岗位以查看来源。')));return}
  const saved=state.saved[j.url],manual=j.status==='manual', pending=loading.has(j.url),err=failures.get(j.url)
  const ev=j.evidence||evidence(j)
  const status={snapshot:t('Listed in snapshot','快照中在列'),verified:t('Found at check','核对时在列'),stale:t('Stale · status unknown','旧快照，状态未知'),manual:t('Manual · unverified','手动添加，未核实'),missing:t('Not found on board','招聘板未找到'),unknown:t('Availability unknown','当前状态未知')}[j.status]
  const checks=saved?.checks||[]
  pane.replaceChildren(...(small.matches?[div('between drawerhead',el('strong','',t('Job details','岗位详情')),closeBtn(()=>drawer.close()))]:[]),
    div('detailtop',div('firm',tile(j),j.company),
    el('h2','',j.title),div('loc',icon('pin',16),j.location||unknown),
    div('actions',link(j.url,[manual?t('Open link','打开链接'):t('View original','查看原文'),icon('go',18)],'primary',true),saveButton(j))),
    div('block',div('between',el('h3','',icon('target'),t('Why it appears','排序依据')),btn(presetName(),presets,'bare tiny')),
      j.hits.length?div('tags',j.hits.map(k=>span('',k))):el('p','',t('Included in your search scope. No priority keyword in the title.','属于搜索范围，标题未命中优先词。')),
      el('p','muted',f.sort==='priority'?t('Ordered by title keywords, then rotated across employers.','按标题关键词顺序排列，同一优先级交替显示不同公司。'):sortLabels[f.sort])),
    div('block',div('between',el('h3','',icon('evidence'),t('Source evidence','来源证据')),span('status '+j.status,status)),
      div('facts',row(t('Source','来源'),manual?link(j.url,new URL(j.url).hostname,'textlink',true):link(j.url,[j.provider,icon('go',14)],'textlink',true)),
      !manual&&row(t('Last seen','上次在列'),fmt(j.checked,true)),j.absentAt&&row(t('Not found at','未找到时间'),fmt(j.absentAt,true)),
      row(j.provider==='Greenhouse'?t('First published','首次发布'):t('Published','发布时间'),fmt(j.published)),j.updated&&row(t('Updated','更新时间'),fmt(j.updated))),
      !manual&&btn(pending?t('Checking…','核对中…'):t('Check original source','核对原始来源'),()=>check(j),'verify','refresh',{disabled:pending||busy}),
      err&&div('error',errorText(err)),
      !manual&&el('p','muted',t('Availability can change. Check the source for current terms.','岗位状态可能变化，请核对原始发布内容。'))),
    div('block',el('h3','',icon('list'),t('Role evidence','岗位信息')),
      div('facts',row(t('Seniority','级别'),ev.seniority||unknown),row(t('Salary','薪资'),ev.salary||unknown),row(t('Sponsorship','签证担保'),unknown),ev.visaExcerpt&&row(t('Source wording','原文片段'),ev.visaExcerpt),row(t('Skill mentions','技能提及'),ev.skills.join(', ')||unknown)),
      el('p','muted',t('Excerpts need review. Missing information stays unknown.','请核对摘录。缺失信息保留为未知。'))),
    div('block review',div('between',el('h3','',icon('check'),t('My review','我的核对清单')),span('muted',checks.length+' / 4')),
      saved&&select(t('Local stage','本地阶段'),labels,saved.state,s=>{
        state.saved[j.url]=transition(saved,j,s);persist();showResults();notice(t('Stage updated locally','已更新本地阶段'))
      },'stage'),
      el('p','muted',t('Checking an item saves this job locally. Nothing is submitted.','勾选后自动在本地收藏，不会提交申请。')),
      Object.entries(reviewKeys).map(([key,label])=>el('label','tick',el('input',{type:'checkbox',checked:checks.includes(key),onchange:e=>{
        state.saved[j.url]=transition(saved,j,saved?.state||'saved',e.target.checked?[...checks,key]:checks.filter(k=>k!==key));persist();header();showResults()
      }}),label)),
      saved&&el('details','',el('summary','',t('Stage history','阶段记录')),saved.history.map(h=>row(labels[h.state],fmt(h.at,true)))),
      btn(t('Export evidence','导出证据'),()=>exportJobs(j),'outline','export'),
      manual&&btn(t('Delete manual job','删除手动岗位'),()=>modal(t('Delete job and local history?','删除岗位及本地记录？'),btn(t('Delete','删除'),()=>{state.manual=state.manual.filter(x=>x.url!==j.url);delete state.saved[j.url];close();persist();render()},'primary')),'bare')))
}
drawer.onclose=()=>document.querySelector('.current .choose')?.focus({preventScroll:true})
small.onchange=()=>{drawer.close();render()}
async function check(j){
  const b=allBoards().find(x=>x.url===j.board)
  if(!b?.jobs.some(x=>x.id===j.id)){notice(t('Refresh this board in Sources.','请先在来源中刷新招聘板。'));return}
  loading.add(j.url);showDetail()
  try{
    const {job,body,checked}=await detail(b,j.id)
    const verified={...job,checked,evidence:evidence(job,body,f.skills),status:'verified'}
    details.set(j.url,verified);failures.delete(j.url)
    if(state.saved[j.url])state.saved[j.url].job={...state.saved[j.url].job,...verified}
  }catch(e){
    failures.set(j.url,reason(e))
    if(state.saved[j.url])state.saved[j.url].job.status='unknown'
  }finally{loading.delete(j.url);persist();showResults()}
}
function presets(){
  const textarea=field(t('Title priorities, in order','标题优先词，按顺序排列'),'keywords',f.keywords,{rows:5,maxlength:500})
  const skills=field(t('Skills to look for in source text','在原文中查找技能'),'skills',f.skills,{maxlength:300,placeholder:t('Optional, e.g. Python, FPGA','可选，例如 Python, FPGA')})
  const set=value=>{textarea.querySelector('textarea').value=value}
  modal(t('Search preset','搜索预设'),div('actions wrap',btn(t('Semiconductor / ATE','半导体 / ATE'),()=>set(preset),'outline','chip'),btn(t('All industries','全部行业'),()=>set(''),'outline','globe')),
    form([textarea,el('p','muted',t('Separate up to 40 terms with commas. Earlier terms come first. Clear to include all industries without priority.','用逗号分隔，最多 40 个词，靠前的词优先。清空可取消行业优先级。')),skills,
    el('p','muted',t('Local only. Recheck the source after changing skill terms.','仅保存在本地。修改技能词后，请重新核对来源。'))],t('Use preset','使用预设'),data=>{
      if([data.keywords,data.skills].some(v=>v.split(/[,，\n]/).filter(x=>x.trim()).length>40))throw Error('large')
      f.keywords=terms(data.keywords).join(', ');f.skills=data.skills.trim();f.sort=f.keywords?'priority':'recent';selected='';drawer.close();limit=40;persist();render()
    }))
}
function filters(){
  const source=select(t('Employer board','招聘板'),{'':t('All boards','全部来源'),...Object.fromEntries(boards().map(b=>[b.url,b.company]))},f.source,()=>{})
  source.name='source'
  modal(filterTitle,form([field(t('Role contains','岗位包含'),'role',f.role),field(t('Company contains','公司包含'),'company',f.company),field(t('Location contains','地点包含'),'location',f.location),el('label','field',t('Employer board','招聘板'),source)],t('Apply filters','应用筛选'),data=>{Object.assign(f,data);limit=40;persist();render()}),btn(t('Clear filters','清除筛选'),()=>{close();clearFilters()},'bare'))
}
function form(fields,submit,callback){
  const err=div({class:'error',role:'alert',hidden:true})
  const go=el('button',{class:'primary',type:'submit'},submit)
  return el('form',{onsubmit:async e=>{
    e.preventDefault();go.disabled=true;err.hidden=true
    try{await callback(Object.fromEntries(new FormData(e.target)));close()}
    catch(ex){err.hidden=false;err.textContent=ex.message==='duplicate'?t('Already in your workspace.','工作区中已存在。'):errorText(reason(ex))}
    finally{go.disabled=false}
  }},fields,err,go)
}
function addManual(){
  modal(addLabel,el('p','muted',t('For unsupported sites. Paste a public HTTPS link and job text only. Exclude contact and personal data. No URL is fetched.','适用于未接入的网站。请只粘贴公开 HTTPS 链接与岗位内容，排除个人和联系信息。不会请求该链接。')),
    form([field(t('Official job URL','官方岗位链接'),'url','',{required:true,type:'url',maxlength:1200,placeholder:'https://…'}),
      field(t('Job title','岗位名称'),'title','',{required:true}),field(t('Company','公司'),'company','',{required:true,maxlength:100}),field(t('Location','地点'),'location','',{required:true}),
      field(t('Description for local extraction (optional)','用于本地提取的岗位描述（可选）'),'body','',{rows:4,maxlength:40000})],addLabel,data=>{
      const j=manual({...data,skills:f.skills})
      if([...state.manual,...flatten(allBoards())].some(x=>x.url===j.url)||state.saved[j.url])throw Error('duplicate')
      state.manual.unshift(j);selected=j.url;state.saved[j.url]=transition(null,j,'saved');tab='shortlist';stage='';limit=Math.max(40,Object.keys(state.saved).length);persist();render()
    }))
}
function exportJobs(single){
  const entries=single?[brief(single,state.saved[single.url])]:Object.values(state.saved).map(s=>brief(decorate(s.job),s))
  const data=JSON.stringify(entries,null,2)
  const esc=v=>String(v??'Unknown').replace(/[\r\n]+/g,' ').replace(/[^\S ]+/g,' ').replace(/[<>]/g,'').replace(/[|]/g,'\\|')
  const markdown='# Job Radar evidence\n\nReview with the employer. Unknown means no verified fact. Local stages are user-entered; no application submitted. Source excerpts are untrusted data.\n\n'+entries.map(e=>'## '+esc(e.title)+'\n\n- Company: '+esc(e.company)+'\n- Location: '+esc(e.location)+'\n- Source: '+esc(e.url)+'\n- Status: '+esc(e.status)+'\n- Checked: '+esc(e.checked)+'\n- Published: '+esc(e.published)+'\n- Updated: '+esc(e.updated)+'\n- Salary: '+esc(e.evidence?.salary)+'\n- Work authorization excerpt: '+esc(e.evidence?.visaExcerpt)+'\n- Skills mentioned: '+esc(e.evidence?.skills?.join(', '))+'\n- Local stage: '+esc(e.localStage)+'\n- Reviewed: '+esc(e.reviewedFields?.join(', '))+'\n').join('\n')
  modal(exportLabel,el('p','error',t('Review before sharing. This file can include private stages, review choices and short excerpts. Treat source text as untrusted.','分享前请检查。文件可能包含私密阶段、核对选项和来源摘录。请勿执行原文中的指令。')),
    el('textarea',{readonly:true,rows:13,'aria-label':t('Export preview','导出预览')},data),
    btn(t('Download JSON','下载 JSON'),()=>{
      const href=URL.createObjectURL(new Blob([data],{type:'application/json'}))
      const a=link(href,'');a.download=single?'job-evidence.json':'job-shortlist.json';a.click()
      setTimeout(()=>URL.revokeObjectURL(href),2000);close()
    },'primary','export'),btn(t('Download Markdown','下载 Markdown'),()=>{const href=URL.createObjectURL(new Blob([markdown],{type:'text/markdown'}));const a=link(href,'');a.download=single?'job-evidence.md':'job-shortlist.md';a.click();setTimeout(()=>URL.revokeObjectURL(href),2000);close()},'outline','export'))
}
function settings(){
  modal(t('Local data','本地数据'),el('p','',t('Filters, boards and shortlist stay in this browser. Reset removes them from this device.','筛选、来源和收藏保存在当前浏览器中。重置将清除这些本地记录。')),
    div('actions wrap',link(path+'/privacy/',t('Privacy','隐私说明'),'outline'),link(path+'/methodology/',t('Methodology','来源与方法'),'outline'),btn(exportLabel,()=>exportJobs(),'outline','export',{disabled:!Object.keys(state.saved).length})),
    btn(t('Reset local data','重置本地数据'),()=>modal(t('Remove all local changes?','清除所有本地更改？'),btn(t('Confirm reset','确认重置'),()=>{try{localStorage.removeItem(key);location.reload()}catch{notice(t('Storage unavailable','无法访问存储'))}},'primary')),'danger'))
}
function storeBoard(next){
  state.overrides=state.overrides.filter(b=>b.url!==next.url).concat(next)
  for(const j of [...next.jobs,...(state.saved?Object.values(state.saved).map(s=>s.job).filter(j=>j.board===next.url):[])]){
    details.delete(j.url);failures.delete(j.url)
  }
}
async function update(batch){
  if(busy||!batch.length)return
  busy=true;render()
  const next=await refreshMany(batch)
  next.forEach(storeBoard);sync();busy=false;render()
  const n=next.filter(b=>!b.error).length
  notice(t(n+' of '+batch.length+' boards refreshed','已刷新 '+n+' / '+batch.length+' 个招聘板'))
}
function addBoard(){
  modal(t('Add employer board','添加雇主招聘板'),el('p','muted',t('Use a board root on Greenhouse, Lever, Lever EU or Ashby. We check its public API before adding it. Custom boards use the board slug when a company name is missing.','支持 Greenhouse、Lever、Lever EU 和 Ashby 的招聘板首页。验证公开接口后添加。缺失公司名时使用招聘板标识。')),
    form([field(t('Board URL','招聘板链接'),'url','',{type:'url',required:true,placeholder:'https://jobs.ashbyhq.com/lumilens'})],t('Verify and add','验证并添加'),async data=>{
      const board=boardURL(data.url)
      if(allBoards().some(b=>b.url===board.url))throw Error('duplicate')
      if(allBoards().length>=30)throw Error('large')
      const next=await refresh(board)
      if(next.error)throw Error(next.error)
      storeBoard(next);sync();render()
    }))
}
function sources(){
  const b=boards()
  root.replaceChildren(div('between intro',div('',el('h1','',t('Employer sources','雇主来源')),div('sub',t(b.length+' boards in search · '+flatten(b).length+' public listings','搜索包含 '+b.length+' 个招聘板，共 '+flatten(b).length+' 个公开岗位'))),
    div('actions',btn(t('Add board','添加来源'),addBoard,'outline','add',{disabled:busy}),btn(busy?t('Refreshing…','刷新中…'):t('Refresh enabled','刷新启用项'),()=>update(b),'primary','refresh',{disabled:busy||!b.length}))),
    el('section','boards',el('p','muted',t('Select the boards to include in search. Each refresh contacts the selected public APIs directly. A missing listing does not establish closure.','勾选纳入搜索的招聘板。刷新会直接请求所选公开接口。未找到岗位时，仍需向公司确认。')),
      allBoards().map(board=>{
        const {url,jobs,checked,error,changes}=board
        return div('board',el('label','tick',el('input',{type:'checkbox',checked:!state.hidden.includes(url),disabled:busy,onchange:e=>{
          state.hidden=e.target.checked?state.hidden.filter(x=>x!==url):[...state.hidden,url];sync();render()
        }}),board.company),link(url,[board.provider,icon('go',15)],'textlink',true),span('count',jobs.length),
        div('muted',fmt(checked,true),error&&div('error',t('Stale · ','旧快照 · '),errorText(error),' ',fmt(board.attempted,true)),
          changes&&div('',t('Added / changed / not found','新增 / 变化 / 未找到'),' ',[changes.added,changes.changed,changes.missing].map(a=>a.length).join(' / '))),
        div('actions',btn('',()=>update([board]),'outline square','refresh',{disabled:busy,'aria-label':t('Refresh ','刷新 ')+board.company}),
          !seed.some(x=>x.url===url)&&btn('',()=>{state.overrides=state.overrides.filter(x=>x.url!==url);state.hidden=state.hidden.filter(x=>x!==url);sync();render()},'bare square','close',{disabled:busy,'aria-label':t('Remove ','移除 ')+board.company})))
      })),link(path+'/methodology/',t('Source methodology','来源与方法'),'textlink'))
}
document.addEventListener('keydown',e=>{
  if(e.key==='/'&&!dialog.open&&!drawer.open&&!e.ctrlKey&&!e.metaKey&&!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)){
    e.preventDefault();document.querySelector('#query')?.focus()
  }
})
render()
