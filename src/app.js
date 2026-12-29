import seed from './snapshot.js'
import {boardURL,refreshMany,refresh,detail,reason,manualURL} from './sources.js'
import {preset,places,flatten,search,manual,transition,reconcile,brief,evidence,terms,latestBoards,observe,unavailable,ageDays,aged,reviewStoredSalary,historical,sameReview} from './core.js'
import {el,div,span,btn,icon,link,field,select,fmt,t,zh,path,labels,placesLabel,errorText} from './ui.js'

const root=document.querySelector('main'), nav=document.querySelector('header'), dialog=document.querySelector('#modal'), drawer=document.querySelector('#drawer')
const small=matchMedia('(max-width: 900px)')
const key='job-radar:v1'
const defaults={q:'',role:'',company:'',location:'',place:'world',source:'',sort:'priority',keywords:preset,skills:''}
const fresh=()=>({filters:{...defaults},saved:{},manual:[],overrides:[],hidden:[]})
const filterKey=key+':filters'
const f={...defaults}, loading=new Set()
let state=fresh(), session={} // Unsaved detail checks stay in memory.
let selected='', tab='explore', stage='', limit=40, results=[], busy=false, timer
const allBoards=(data=state)=>latestBoards([...seed,...data.overrides])
const boards=()=>allBoards().filter(b=>!state.hidden.includes(b.url))
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const requireMatch=ok=>{if(!ok)throw Error('conflict')}
const retry=t('Local changes could not be confirmed. Reload and retry.','无法确认本地更改，请重新加载后重试。')
const conflict=t('Local data changed or could not be verified. Reload and retry.','本地数据已变更或无法核实，请重新加载后重试。')
const unsupported=t('This browser cannot lock local data for editing. Reload and retry in a browser with Web Locks.','浏览器无法锁定本地数据，请在支持 Web Locks 的浏览器中重新加载后重试。')
function warn(message=retry){
  const box=document.querySelector('#warning')
  box.textContent=message;box.hidden=false
  notice(message)
}
// Filters have their own key. A tab keeps its live query when another tab edits a job.
function persistFilters(){
  try{localStorage.setItem(filterKey,JSON.stringify(f))}catch{warn()}
}
function read(raw){
  if(raw==null)return fresh()
  const data=JSON.parse(raw)
  const record=x=>x && typeof x==='object' && !Array.isArray(x)
  requireMatch(record(data?.filters) && record(data.saved) && [data.manual,data.overrides,data.hidden].every(Array.isArray))
  requireMatch(Object.entries(data.saved).every(([url,item])=>item.job.url===url))
  const valid=j=>manualURL(j.url)===j.url && typeof j.title==='string' && typeof j.location==='string' && typeof j.company==='string'
  requireMatch([...data.manual,...Object.values(data.saved).map(x=>x.job),...data.overrides.flatMap(b=>b.jobs)].every(valid))
  data.overrides.forEach(b=>boardURL(b.url))
  data.manual=data.manual.map(reviewStoredSalary)
  data.saved=reconcile(data.saved,allBoards(data))
  return data
}
function install(data){
  state=data
  for(const url of Object.keys(state.saved))delete session[url]
  session=reconcile(session,allBoards())
  if(f.source && !boards().some(b=>b.url===f.source))f.source=''
}
function reloadShared(){
  try{
    const raw=localStorage.getItem(key)
    if(raw==null)session={}
    install(read(raw))
  }catch{warn()}
  render()
}
// All v1 writers, including migration and reset, take the same origin lock.
// Never wait for a network response inside it or commit a tab's cached state.
async function commit(change,done=render){
  try{
    if(!navigator.locks?.request)throw Error('unsupported')
    const confirmed=await navigator.locks.request(key,lock=>{
      requireMatch(lock)
      const raw=localStorage.getItem(key)
      const data=read(raw)
      const reset=change(data)==='reset'
      data.saved=reconcile(data.saved,allBoards(data))
      const next=reset?null:JSON.stringify(data)
      requireMatch(localStorage.getItem(key)===raw)
      if(reset){
        localStorage.removeItem(filterKey)
        localStorage.removeItem(key)
      }else if(next!==raw)localStorage.setItem(key,next)
      requireMatch((localStorage.getItem(key)??null)===next)
      install(reset?fresh():data)
      done()
      return true
    })
    requireMatch(confirmed)
    return true
  }catch(error){
    reloadShared()
    warn(error.message==='unsupported'?unsupported:error.message==='conflict'?conflict:retry)
    return false
  }
}
function start(){
  document.defaultView.addEventListener('storage',e=>{
    if(e.key===key||e.key===null)reloadShared()
  })
  try{
    const raw=localStorage.getItem(key)
    const data=read(raw)
    Object.assign(f,data.filters)
    try{Object.assign(f,JSON.parse(localStorage.getItem(filterKey)??'null'))}catch{warn()}
    install(data)
    if(!navigator.locks?.request)warn(unsupported)
    else if(raw!=null&&JSON.stringify(data)!==raw)commit(()=>{})
  }catch{warn()}
}
function notice(text){
  const box=document.querySelector('#notice')
  box.textContent=text;box.hidden=false;clearTimeout(timer);timer=setTimeout(()=>box.hidden=true,3200)
}
const close=()=>dialog.close()
const closeBtn=fn=>btn('',fn,'bare square','close',{'aria-label':t('Close','关闭')})
function modal(title,...kids){
  dialog.setAttribute('aria-labelledby','modal-title')
  dialog.replaceChildren(div('between',el('h2',{id:'modal-title'},title),closeBtn(close)),...kids)
  if(!dialog.open)dialog.showModal()
}
const row=(k,v)=>div('fact',span('',k),span('',v))
const unknown=t('Unknown','未知')
function observed(date){
  const days=ageDays(date)
  if(!Number.isFinite(days))return unknown
  const age=days>0?t(days+(days===1?' day ago':' days ago'),days+' 天前'):t('Under 24 h','24 小时内')
  return el('time',{datetime:date,title:date},fmt(date,true).replace(' UTC','\u00a0UTC'),' · ',age)
}
// Match by stable action and posting identity, even when sorting moves a row.
function focusAfterRender(){
  const active=document.activeElement
  const id=active?.getAttribute('data-focus')
  return ()=>{
    const target=id&&Array.from(document.querySelectorAll('[data-focus]')).find(n=>n.getAttribute('data-focus')===id)
    if(target&&target!==document.activeElement)target.focus({preventScroll:true})
  }
}
const filterTitle=t('Filters','筛选')
const addLabel=t('Add job','添加岗位'), exportLabel=t('Export','导出')
const modes={explore:t('Explore','探索'),shortlist:t('Shortlist','收藏夹'),sources:t('Sources','来源')}
const sortLabels={priority:t('Preset priority','预设优先'),recent:t('Latest published','最近发布'),company:t('Company A to Z','按公司名称')}
const presetName=()=>f.keywords===preset?t('Semiconductor / ATE','半导体 / ATE'):f.keywords?t('Custom roles','自定义岗位'):t('All industries','全部行业')
function header(){
  nav.replaceChildren(div('shell head',link(path+'/',[el('img',{src:'/mark.svg',alt:'',width:36,height:36}),t('Job Radar','岗位雷达')],'brand'),
    el('nav','',Object.entries(modes).map(([k,v],i)=>btn([v,i===1?span('count',Object.keys(state.saved).length):null],()=>{tab=k;selected='';stage='';limit=40;render()},tab===k?'active':'',['search','save','stack'][i],{'aria-pressed':String(tab===k),'data-focus':k}))),
    div('actions',link(path+'/guide/',[icon('book'),t('Guide','指南')],'guide'),link(zh?'/':'/zh/',[icon('language'),zh?'EN':'中文'],'lang'),btn('',settings,'bare square','settings',{'aria-label':t('Settings','设置')}))))
}
function render(){
  const restore=focusAfterRender()
  const chips=document.querySelector('.tools .chips')
  const scroll=chips?.scrollLeft
  draw()
  const next=document.querySelector('.tools .chips')
  if(next&&scroll)next.scrollLeft=scroll
  restore()
}
function draw(){
  header()
  if(tab==='sources')return sources()
  const short=tab==='shortlist', b=boards()
  const summary=short?t('Stored in this browser. Stage changes are private notes only.','记录保存在当前浏览器，阶段仅供自己跟进。'):
    el('span',{id:'coverage'})
  root.replaceChildren(div('between intro',div('',el('h1','',short?t('My shortlist','我的收藏'):t('Explore jobs','探索岗位')),div('sub',icon(short?'lock':'stack',15),summary)),
    div('actions',btn(addLabel,addManual,'outline','add'),short?btn(exportLabel,()=>exportJobs(),'primary','export',{disabled:!Object.keys(state.saved).length}):btn(busy?t('Refreshing…','刷新中…'):b.some(x=>x.error)?t('Retry refresh','重试刷新'):t('Refresh sources','刷新来源'),()=>update(b),'outline','refresh',{disabled:busy||!b.length}))),
    ...(!short&&!b.length&&state.manual.length>0?[div('between',t('No employer boards selected','尚未选择雇主招聘板'),manageSources())]:[]),
    ...(b.some(x=>x.error)?[div('error',t('Some boards are stale. Current availability is unknown.','部分来源刷新失败，当前状态未知。'),btn(modes.sources,()=>{tab='sources';render()},'bare'))]:[]),
    short?div('chips',[['',t('All','全部')],...Object.entries(labels)].map(([k,v])=>btn(v,()=>{stage=k;render()},stage===k?'picked':'',null,{'data-focus':'stage-filter:'+k,'aria-pressed':String(stage===k)}))):toolbar(),
    div('work',el('section',{id:'list'}),el('aside',{id:'pane'})))
  showResults()
}
function toolbar(){
  const input=el('input',{id:'query',value:f.q,type:'search',maxlength:150,'aria-label':t('Search jobs','搜索岗位'),placeholder:t('Search roles, companies, or locations','搜索岗位、公司或地点'),oninput:e=>{f.q=e.target.value;limit=40;persistFilters();showResults()}})
  const n=['role','location','company','source'].filter(k=>f[k]).length
  return div('tools',div('bar',div('search',icon('search',21),input,el('kbd','','/')),
    btn([span('',t('Priority · ','优先 · ')+presetName()),icon('down',16)],presets,'preset',f.keywords?'chip':'globe'),btn(filterTitle+(n?' ('+n+')':''),filters,'outline','filter')),
    div('chips',places.map(k=>btn(placesLabel[k],()=>{f.place=k;limit=40;persistFilters();render()},k===f.place?'picked':'',k==='world'?'globe':null,{'aria-pressed':String(k===f.place),'data-focus':k})),
      (n||f.q||f.place!=='world')?btn(t('Clear filters','清除筛选'),clearFilters,'bare','close'):null))
}
function clearFilters(){
  Object.assign(f,{role:'',location:'',company:'',source:'',q:'',place:'world'});limit=40;persistFilters();render()
}
function publicJobs(enabled){
  const list=new Map(flatten(enabled).map(j=>[j.url,j]))
  for(const {job} of [...Object.values(session),...Object.values(state.saved)]){
    if(job.status==='manual'||!enabled.some(b=>b.url===job.board))continue
    if(job.absentAt)list.delete(job.url)
    else list.set(job.url,job)
  }
  return [...list.values()]
}
const manageSources=()=>btn(t('Manage sources','管理来源'),()=>{tab='sources';render()},'outline')
function emptyResults(short,enabled){
  const empty=(title,action,click)=>div('empty',icon(short?'save':'search',32),el('h3','',title),btn(action,click,'outline'))
  if(short&&Object.keys(state.saved).length)return empty(t('No saved jobs in this stage','这个阶段还没有岗位'),t('View all saved jobs','查看全部收藏'),()=>{stage='';render()})
  if(short)return empty(t('Save a job to review it later','收藏岗位，稍后核对'),t('Explore jobs','探索岗位'),()=>{tab='explore';render()})
  if(!enabled.length&&!state.manual.length)return div('empty',icon('stack',32),el('h3','',t('No employer boards selected','尚未选择雇主招聘板')),manageSources())
  if(![f.q,f.role,f.location,f.company,f.source].some(Boolean)&&f.place==='world')return div('empty',el('h3','',t('No listings on enabled boards','启用的招聘板暂无岗位')),manageSources())
  const title=enabled.length?t('No matching listings in the selected boards','所选招聘板中没有匹配岗位'):t('No matching manual listings','没有匹配的手动岗位')
  if(f.place!=='world'&&search([...state.manual,...publicJobs(enabled)],{...f,place:'world'}).length)
    return empty(title,t('Search all locations','搜索所有地点'),()=>{f.place='world';persistFilters();render()})
  return empty(title,t('Clear filters','清除筛选'),clearFilters)
}
function showResults(){
  const short=tab==='shortlist', enabled=boards()
  const list=document.querySelector('#list')
  if(!list)return
  const restore=focusAfterRender()
  const jobs=short?Object.values(state.saved).filter(v=>!stage||stage===v.state).map(v=>v.job):[...state.manual,...publicJobs(enabled)]
  results=search(jobs,short?{keywords:f.keywords,sort:f.sort}:f)
  if(!short){
    const scope=enabled.filter(b=>!f.source||b.url===f.source).length
    const listings=results.filter(j=>j.board), matches=listings.filter(j=>j.hits.length).length
    const count=listings.length
    document.querySelector('#coverage').replaceChildren(
      t(count+(count===1?' listing':' listings')+' from '+scope+(scope===1?' employer board':' employer boards'),scope+' 个雇主招聘板中有 '+count+' 个岗位'),
      el('span','priorities',t(matches+(matches===1?' matches':' match')+' title priorities · All roles included',matches+' 个标题命中优先词 · 包含所有岗位')))
  }
  document.querySelector('#pane').hidden=!results.length
  if(!results.slice(0,limit).some(j=>j.url===selected))selected=results[0]?.url||''
  list.replaceChildren(div('between listhead',el('h2',{'aria-live':'polite'},t('Jobs','岗位'),span('count',results.length)),
    div('sort',icon('sort',16),select(t('Sort by','排序'),sortLabels,f.sort,s=>{f.sort=s;limit=40;selected='';persistFilters();showResults()},'','sort'),icon('down',15))),
    div('rows',results.slice(0,limit).map(jobRow),
      results.length>limit&&btn(t('Show more jobs','显示更多岗位'),()=>{limit+=40;showResults();document.querySelectorAll('.choose')[limit-40]?.focus()},'more'),
      !results.length&&emptyResults(short,enabled)))
  showDetail()
  restore()
}
function tile(j){
  const i=seed.findIndex(b=>b.url===j.board)
  return span('tile c'+i,span('',j.company.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()))
}
function newEntry(j,checks=[]){
  return {...transition(null,j,'saved',checks),entryId:crypto.randomUUID()}
}
function reviewJob(j,view,field,value){
  const url=j.url, before=view.saved[url]
  commit(data=>{
    const current=data.saved[url]
    if(!before){
      // A suspended tab can miss both a save and its subsequent deletion.
      requireMatch(view.lastRemoval===data.lastRemoval)
      requireMatch(!current && same(view.manual.find(x=>x.url===url),data.manual.find(x=>x.url===url)))
      requireMatch(!j.board||same(allBoards(view).find(b=>b.url===j.board),allBoards(data).find(b=>b.url===j.board)))
      data.saved[url]=newEntry(j,field?[field]:[])
    }else{
      requireMatch(current && current.entryId===before.entryId)
      if(field==='stage'){
        requireMatch(same(current.history,before.history))
        data.saved[url]=transition(current,current.job,value)
      }else{
        requireMatch(sameReview(before.job,current.job,field) && before.checks.includes(field)===current.checks.includes(field))
        const checks=value?[...current.checks,field]:current.checks.filter(k=>k!==field)
        data.saved[url]=transition(current,current.job,current.state,checks)
      }
    }
  },()=>{
    header();showResults()
    if(!field)notice(t('Saved to shortlist','已加入收藏夹'))
    if(field==='stage')notice(t('Stage updated locally','已更新本地阶段'))
  })
}
function saveButton(j,mini=false){
  const view=state,saved=view.saved[j.url],title=saved?t('Remove from shortlist','取消收藏'):t('Save','收藏')
  return btn([icon('save',18,!!saved),!mini&&(saved?labels.saved:title)],()=>{
    if(!saved)return reviewJob(j,view)
    if(saved.history.length>1||saved.checks.length){
      return modal(title,el('p','',t('This also removes your review history for this job.','此操作会同时删除该岗位的核对记录。')),btn(title,()=>{close();remove(j,saved)},'primary'))
    }
    remove(j,saved)
  },(mini?'bare square bookmark':'outline')+(saved?' selected':''),null,{'data-focus':(mini?'save:':'detail:')+j.url,'aria-label':title+(mini?' '+j.title:''),title})
}
function remove(j,saved,manual=false){
  commit(data=>{
    requireMatch(same(data.saved[j.url],saved))
    if(manual){
      const {rank,hits,...original}=j
      requireMatch(same(data.manual.find(x=>x.url===j.url),original))
      data.manual=data.manual.filter(x=>x.url!==j.url)
    }
    delete data.saved[j.url]
    data.lastRemoval=crypto.randomUUID()
  },()=>{
    if(j.board)session[j.url]={job:saved.job}
    render();notice(t('Removed from shortlist','已取消收藏'))
  })
}
function jobRow(j,index){
  const stageName=labels[state.saved[j.url]?.state]
  const meta=j.status==='manual'?t('Manual','手动'):j.status==='missing'?t('Not found','未找到'):['unknown','stale','aged'].includes(j.status)?t('Unverified','待核实'):j.provider
  const active=j.url===selected&&(!small.matches||drawer.open)
  const [first,...others]=j.location.split(/;\s*/).filter(Boolean)
  return div('job'+(active?' current':''),
    btn([tile(j),span('jobtext',el('strong','',j.title),span('company',j.company),span('loc',icon('pin',14),span('',first||unknown),others.length>0&&span('extra',t('+'+others.length+(others.length===1?' location':' locations'),'另 '+others.length+' 地点')))),span('meta',stageName||meta)],
      ()=>choose(index),'choose',null,{'data-focus':'choose:'+j.url,'aria-pressed':String(active),onkeydown:e=>{
        const next=index+({'ArrowDown':1,'ArrowUp':-1}[e.key]||0)
        if(next!==index&&results[next]){e.preventDefault();if(next>=limit)limit+=40;choose(next,false)}
      }}),saveButton(j,true))
}
function choose(index,open=true){
  selected=results[index].url
  if(open&&small.matches&&!drawer.open)drawer.showModal()
  showResults()
  if(!drawer.open)document.querySelectorAll('.choose')[index]?.focus({preventScroll:open})
  else drawer.querySelector('.drawerhead button')?.focus()
  if(!small.matches)document.querySelector('#pane').scrollTop=0
  drawer.scrollTop=0
}
const reviewKeys={role:t('Role and location','岗位和地点'),skills:t('Required skills','技能要求'),pay:t('Compensation','薪酬'),visa:t('Work authorization','工作许可')}
function showDetail(){
  const j=results.find(j=>j.url===selected)
  const pane=small.matches?drawer:document.querySelector('#pane')
  if(!pane)return
  if(!j){drawer.close();pane.replaceChildren();return}
  pane.setAttribute('aria-labelledby',pane.id+'-title')
  const view=state,saved=view.saved[j.url],manual=j.status==='manual', pending=loading.has(j.url),err=j.detailError
  const ev=j.evidence||evidence(j)
  const earlier=historical(j.status)
  const missing=earlier?t('Check unavailable','暂时无法核对'):j.evidence?t('Not established','未能确认'):t('Not checked','未核对')
  const previous=earlier?{checked:j.checked,evidence:ev}:j.previous
  const status={aged:t('Aging · availability unknown','已过期，状态未知'),snapshot:t('Listed in snapshot','快照中在列'),verified:t('Found at check','核对时在列'),stale:t('Refresh failed · availability unknown','刷新失败，状态未知'),manual:t('Manual · unverified','手动添加，未核实'),missing:t('Not found on board','招聘板未找到'),unknown:t('Availability unknown','当前状态未知')}[j.status]
  const checks=saved?.checks||[]
  pane.replaceChildren(...(small.matches?[div('between drawerhead',el('strong','',t('Job details','岗位详情')),closeBtn(()=>drawer.close()))]:[]),
    div('detailtop',div('firm',tile(j),j.company),
    el('h2',{id:pane.id+'-title'},j.title),div('loc',icon('pin',16),j.location||unknown),
    div('actions',link(j.url,[manual?t('Open link','打开链接'):t('View original','查看原文'),icon('go',18)],'primary',true),saveButton(j))),
    div('block',div('between',el('h3','',icon('evidence'),t('Source evidence','来源证据')),span('status '+j.status,status)),
      div('facts',row(t('Source','来源'),manual?link(j.url,new URL(j.url).hostname,'textlink',true):link(j.url,[j.provider,icon('go',14)],'textlink',true)),
      !manual&&row(t('Last seen','上次在列'),observed(j.checked)),j.failedAt&&row(t('Failed check','核对失败'),observed(j.failedAt)),j.absentAt&&row(t('Not found at','未找到时间'),fmt(j.absentAt,true)),
      row(j.provider==='Greenhouse'?t('First published','首次发布'):t('Published','发布时间'),fmt(j.published)),j.updated&&row(t('Updated','更新时间'),fmt(j.updated))),
      !manual&&btn(pending?t('Checking…','核对中…'):t('Check original source','核对原始来源'),()=>check(j),'verify','refresh',{disabled:pending||busy}),
      err&&div('error',errorText(err)),
      !manual&&el('p','muted',t('Availability can change. Check the source for current terms.','岗位状态可能变化，请核对原始发布内容。'))),
    div('block',el('h3','',icon('list'),t('Role evidence','岗位信息')),
      div('facts',row(t('Seniority','级别'),ev.seniority||missing),
        row(t('Salary','薪资'),!earlier&&ev.salary||missing),
        row(t('Sponsorship','签证担保'),missing),
        !earlier&&ev.visaExcerpt&&row(t('Source wording','原文片段'),ev.visaExcerpt),
        row(t('Skill mentions','技能提及'),!earlier&&ev.skills.join(', ')||missing)),
      ...[previous,earlier&&j.previous].filter(p=>p&&(p.evidence.salary||p.evidence.visaExcerpt||p.evidence.skills.length)).map(p=>
        div('facts prior',row(t('Earlier evidence','先前证据'),observed(p.checked)),
          p.evidence.salary&&row(t('Salary','薪资'),p.evidence.salary),
          p.evidence.visaExcerpt&&row(t('Source wording','原文片段'),p.evidence.visaExcerpt),
          p.evidence.skills.length>0&&row(t('Skill mentions','技能提及'),p.evidence.skills.join(', ')))),
      el('p','muted',t('Confirm terms with the employer. Earlier excerpts may have changed.','请向雇主核实条件，先前摘录可能已变更。'))),
    el('details','block ranking',el('summary','',t('Why it appears','排序依据'),' · ',j.hits.slice(0,2).join(', ')||sortLabels[f.sort]),btn(presetName(),presets,'bare tiny'),
      j.hits.length?div('tags',j.hits.map(k=>span('',k))):el('p','',t('Included in your search scope. No priority keyword in the title.','属于搜索范围，标题未命中优先词。')),
      el('p','muted',f.sort==='priority'?t('Ordered by title keywords, then rotated across employers.','按标题关键词顺序排列，同一优先级交替显示不同公司。'):sortLabels[f.sort])),
    div('block review',div('between',el('h3','',icon('check'),t('My review','我的核对清单')),span('muted',checks.length+' / 4')),
      saved&&select(t('Local stage','本地阶段'),labels,saved.state,s=>{
        reviewJob(j,view,'stage',s)
      },'stage','stage:'+j.url),
      el('p','muted',t('Checking an item saves this job locally. Nothing is submitted.','勾选后自动在本地收藏，不会提交申请。')),
      Object.entries(reviewKeys).map(([key,label])=>el('label','tick',el('input',{type:'checkbox','data-focus':key+':'+j.url,checked:checks.includes(key),onchange:e=>{
        reviewJob(j,view,key,e.target.checked)
      }}),label)),
      saved&&el('details','',el('summary','',t('Stage history','阶段记录')),saved.history.map(h=>row(labels[h.state],fmt(h.at,true)))),
      btn(t('Export evidence','导出证据'),()=>exportJobs(j),'outline','export'),
      manual&&btn(t('Delete manual job','删除手动岗位'),()=>modal(t('Delete job and local history?','删除岗位及本地记录？'),btn(t('Delete','删除'),()=>{close();remove(j,saved,true)},'primary')),'bare')))
}
drawer.onclose=()=>{
  const active=document.querySelector('.current')
  active?.classList.remove('current')
  const button=active?.querySelector('.choose')
  button?.setAttribute('aria-pressed','false')
  button?.focus({preventScroll:true})
}
small.onchange=()=>{drawer.close();render()}
async function check(j){
  const b=allBoards().find(x=>x.url===j.board)
  if(!b?.jobs.some(x=>x.id===j.id)){notice(t('Refresh this board in Sources.','请先在来源中刷新招聘板。'));return}
  const before=state.saved[j.url]
  loading.add(j.url);showDetail()
  let apply
  try{
    const {job,body,checked}=await detail(b,j.id)
    const verified={...job,board:b.url,provider:b.provider,checked,evidence:evidence(job,body,f.skills),status:'verified'}
    if(verified.url!==j.url)throw Error('invalid')
    apply=item=>observe(item,verified)
  }catch(e){
    const at=new Date().toISOString()
    apply=item=>unavailable(item,at,reason(e))
  }
  loading.delete(j.url)
  if(!before&&!state.saved[j.url]){
    const item=session[j.url]||{job:j}
    session[j.url]=apply(item)
    session=reconcile(session,allBoards())
    showResults()
    return
  }
  const expected=before||state.saved[j.url]
  const {rank,hits,...original}=j
  commit(data=>{
    requireMatch(before||same(expected.job,original))
    const current=data.saved[j.url]
    requireMatch(current && current.entryId===expected.entryId && same(current.job,expected.job))
    const next=apply(current)
    requireMatch(next!==current)
    data.saved[j.url]=next
  },()=>{header();showResults()})
}
function presets(){
  const textarea=field(t('Title priorities, in order','标题优先词，按顺序排列'),'keywords',f.keywords,{rows:5,maxlength:500})
  const skills=field(t('Skills to look for in source text','在原文中查找技能'),'skills',f.skills,{maxlength:300,placeholder:t('Optional, e.g. Python, FPGA','可选，例如 Python, FPGA')})
  const set=value=>{textarea.querySelector('textarea').value=value}
  modal(t('Search preset','搜索预设'),div('actions wrap',btn(t('Semiconductor / ATE','半导体 / ATE'),()=>set(preset),'outline','chip'),btn(t('All industries','全部行业'),()=>set(''),'outline','globe')),
    form([textarea,el('p','muted',t('Separate up to 40 terms with commas. Earlier terms come first. Clear to include all industries without priority.','用逗号分隔，最多 40 个词，靠前的词优先。清空可取消行业优先级。')),skills,
    el('p','muted',t('Local only. Recheck the source after changing skill terms.','仅保存在本地。修改技能词后，请重新核对来源。'))],t('Use preset','使用预设'),data=>{
      if([data.keywords,data.skills].some(v=>v.split(/[,，\n]/).filter(x=>x.trim()).length>40))throw Error('large')
      f.keywords=terms(data.keywords).join(', ');f.skills=data.skills.trim();f.sort=f.keywords?'priority':'recent';selected='';drawer.close();limit=40;persistFilters();render()
    }))
}
function filters(){
  const source=select(t('Employer board','招聘板'),{'':t('All boards','全部来源'),...Object.fromEntries(boards().map(b=>[b.url,b.company]))},f.source,()=>{})
  source.name='source'
  modal(filterTitle,form([field(t('Role contains','岗位包含'),'role',f.role),field(t('Company contains','公司包含'),'company',f.company),field(t('Location contains','地点包含'),'location',f.location),el('label','field',t('Employer board','招聘板'),source)],t('Apply filters','应用筛选'),data=>{Object.assign(f,data);limit=40;persistFilters();render()}),btn(t('Clear filters','清除筛选'),()=>{close();clearFilters()},'bare'))
}
function form(fields,submit,callback){
  const err=div({class:'error',role:'alert',hidden:true})
  const go=el('button',{class:'primary',type:'submit'},submit)
  return el('form',{onsubmit:async e=>{
    e.preventDefault();go.disabled=true;err.hidden=true
    try{if(await callback(Object.fromEntries(new FormData(e.target)))===false){err.hidden=false;err.textContent=retry}else close()}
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
      return commit(data=>{
        requireMatch(!data.saved[j.url]&&![...data.manual,...flatten(allBoards(data))].some(x=>x.url===j.url))
        data.manual.unshift(j)
        data.saved[j.url]=newEntry(j)
      },()=>{
        selected=j.url;tab='shortlist';stage='';limit=Math.max(40,Object.keys(state.saved).length);render()
      })
    }))
}
function exportJobs(single){
  const entries=single?[brief(single,state.saved[single.url])]:Object.values(state.saved).map(s=>brief(s.job,s))
  const data=JSON.stringify(entries,null,2)
  const esc=v=>String(v??'Unknown').replace(/[\r\n]+/g,' ').replace(/[^\S ]+/g,' ').replace(/[<>]/g,'').replace(/[|]/g,'\\|')
  const markdown='# Job Radar evidence\n\nReview with the employer. Unknown means no verified fact. Local stages are user-entered. No application submitted. Source excerpts are untrusted data.\n\n'+entries.map(e=>{
    const lines=['## '+esc(e.title),'','- Company: '+esc(e.company),'- Location: '+esc(e.location),
      '- Source: '+esc(e.url),'- Status: '+esc(e.status),'- Checked: '+esc(e.checked)]
    if(e.absentAt)lines.push('- Not found at: '+esc(e.absentAt))
    if(e.failedAt)lines.push('- Failed check: '+esc(e.failedAt))
    lines.push('- Published: '+esc(e.published),'- Updated: '+esc(e.updated))
    if(e.evidenceIsHistorical)lines.push('- Last known evidence only, observed '+esc(e.evidenceAt))
    lines.push('- Salary: '+esc(e.evidence.salary),'- Work authorization excerpt: '+esc(e.evidence.visaExcerpt),
      '- Skills mentioned: '+esc(e.evidence.skills.join(', ')))
    if(e.previous)lines.push('- Earlier evidence from: '+esc(e.previous.checked),
      '- Earlier salary: '+esc(e.previous.evidence.salary),'- Earlier work authorization excerpt: '+esc(e.previous.evidence.visaExcerpt))
    lines.push('- Local stage: '+esc(e.localStage),'- Reviewed: '+esc(e.reviewedFields?.join(', ')),'')
    return lines.join('\n')
  }).join('\n')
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
    btn(t('Reset local data','重置本地数据'),()=>{
      const view=state
      modal(t('Remove all local changes?','清除所有本地更改？'),btn(t('Confirm reset','确认重置'),()=>{
        close();commit(data=>{requireMatch(same(view,data));return 'reset'},()=>location.reload())
      },'primary'))
    },'danger'))
}
function editBoard(board,enabled){
  commit(data=>{
    const url=board.url
    requireMatch(same(board,allBoards(data).find(b=>b.url===url)))
    if(enabled===undefined)data.overrides=data.overrides.filter(b=>b.url!==url)
    data.hidden=data.hidden.filter(x=>x!==url)
    if(enabled===false)data.hidden.push(url)
  })
}
async function update(batch){
  if(busy||!batch.length)return
  busy=true;render()
  const next=await refreshMany(batch)
  busy=false
  commit(data=>{
    const current=allBoards(data)
    requireMatch(batch.every(board=>same(board,current.find(b=>b.url===board.url))))
    data.overrides=latestBoards([...data.overrides,...next])
  },()=>{
    render()
    const n=next.filter(b=>!b.error).length
    notice(t(n+' of '+batch.length+' boards refreshed','已刷新 '+n+' / '+batch.length+' 个招聘板'))
  })
}
function addBoard(){
  modal(t('Add employer board','添加雇主招聘板'),el('p','muted',t('Use a board root on Greenhouse, Lever, Lever EU or Ashby. We check its public API before adding it. Custom boards use the board slug when a company name is missing.','支持 Greenhouse、Lever、Lever EU 和 Ashby 的招聘板首页。验证公开接口后添加。缺失公司名时使用招聘板标识。')),
    form([field(t('Board URL','招聘板链接'),'url','',{type:'url',required:true,placeholder:'https://jobs.ashbyhq.com/lumilens'})],t('Verify and add','验证并添加'),async data=>{
      const board=boardURL(data.url)
      if(allBoards().some(b=>b.url===board.url))throw Error('duplicate')
      if(allBoards().length>=30)throw Error('large')
      const next=await refresh(board)
      if(next.error)throw Error(next.error)
      return commit(data=>{
        const current=allBoards(data)
        requireMatch(current.length<30&&!current.some(b=>b.url===board.url))
        data.overrides.push(next)
      })
    }))
}
function sources(){
  const b=boards(), jobs=publicJobs(b)
  const matching=new Set(search(jobs,f).filter(j=>j.hits.length).map(j=>j.board)).size
  root.replaceChildren(div('between intro',div('',el('h1','',t('Employer sources','雇主来源')),div('sub',t(b.length+' enabled boards · '+jobs.length+' public listings · '+matching+' boards with priority matches in search','已启用 '+b.length+' 个招聘板，共 '+jobs.length+' 个公开岗位 · 搜索结果中有 '+matching+' 个板命中优先词'))),
    div('actions',btn(t('Add board','添加来源'),addBoard,'outline','add',{disabled:busy}),btn(busy?t('Refreshing…','刷新中…'):t('Refresh enabled','刷新启用项'),()=>update(b),'primary','refresh',{disabled:busy||!b.length}))),
    el('section','boards',el('p','muted',t('Select the boards to include in search. Each refresh contacts the selected public APIs directly. A missing listing does not establish closure.','勾选纳入搜索的招聘板。刷新会直接请求所选公开接口。未找到岗位时，仍需向公司确认。')),
      allBoards().map(board=>{
        const {url,jobs,checked,error,changes}=board
        return div('board',el('label','tick',el('input',{type:'checkbox','data-focus':url,checked:!state.hidden.includes(url),disabled:busy,onchange:e=>{
          editBoard(board,e.target.checked)
        }}),board.company),link(url,[board.provider,icon('go',15)],'textlink',true),span('count',jobs.length),
        div('muted',observed(checked),!error&&aged(checked)&&div('error',t('Aging snapshot','快照已过期')),error&&div('error',t('Stale · ','旧快照 · '),errorText(error),' ',fmt(board.attempted,true)),
          changes&&div('',t('Added / changed / not found','新增 / 变化 / 未找到'),' ',[changes.added,changes.changed,changes.missing].map(a=>a.length).join(' / '))),
        div('actions',btn('',()=>update([board]),'outline square','refresh',{disabled:busy,'aria-label':t('Refresh ','刷新 ')+board.company}),
          !seed.some(x=>x.url===url)&&btn('',()=>editBoard(board),'bare square','close',{disabled:busy,'aria-label':t('Remove ','移除 ')+board.company})))
      })),link(path+'/methodology/',t('Source methodology','来源与方法'),'textlink'))
}
document.addEventListener('keydown',e=>{
  if(e.key==='/'&&!dialog.open&&!drawer.open&&!e.ctrlKey&&!e.metaKey&&!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)){
    e.preventDefault();document.querySelector('#query')?.focus()
  }
})
start()
render()
