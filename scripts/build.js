import {mkdirSync,writeFileSync,copyFileSync,readFileSync,rmSync} from 'node:fs'
import boards from '../data/boards.json' with {type:'json'}
const host='https://job-radar.wiki-power.com'
const repo='https://github.com/linyuxuanlin/job-radar'
const urls=[]
rmSync('dist',{recursive:true,force:true})
mkdirSync('dist')
const out=(name,content)=>writeFileSync('dist/'+name,content)
for(const file of ['app.js','core.js','sources.js','ui.js','mark.svg','radar.svg','style.css'])copyFileSync('src/'+file,'dist/'+file)
out('snapshot.js','export default '+JSON.stringify(boards))
out('public-jobs.json',JSON.stringify({schemaVersion:1,scope:'Bundled public employer boards only; dates are board check observations, not guaranteed current openings',boards},null,2)+'\n')
const count=boards.reduce((n,b)=>n+b.jobs.length,0)
for(const zh of [false,true]){
  const t=(en,cn)=>zh?cn:en, path=zh?'/zh':'',brand=t('Job Radar','岗位雷达')
  const labels={'':t('Search employer job boards','雇主岗位搜索'),guide:t('Guide','使用指南'),methodology:t('Sources and methodology','来源与方法'),privacy:t('Privacy','隐私说明')}
  const desc=t('Search public employer listings, check source evidence and manage a private shortlist in your browser. Includes editable semiconductor and ATE priorities.','搜索公开招聘岗位，核对原始来源，在浏览器本地管理收藏。可编辑半导体与 ATE 岗位优先词。')
  const footer='<footer class="shell">'+Object.keys(labels).map(k=>'<a href="'+path+'/'+(k?k+'/':'')+'">'+labels[k]+'</a>').join('')+'<a href="'+repo+'">GitHub</a></footer>'
  for(const k in labels){
    const suffix=k?'/'+k+'/':'/',url=host+path+suffix
    urls.push(url)
    const title=brand+' | '+labels[k]
    const schema={'@context':'https://schema.org','@type':'SoftwareApplication',name:brand,applicationCategory:'BusinessApplication',operatingSystem:'Web',url,description:desc,isAccessibleForFree:true,inLanguage:zh?'zh-CN':'en'}
    const html='<!doctype html><html lang="'+(zh?'zh-CN':'en')+'"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title><meta name="description" content="'+(k?title+'. ':'')+desc+'"><meta name="referrer" content="no-referrer"><link rel="canonical" href="'+url+'">'+['en','zh-CN','x-default'].map(lang=>'<link rel="alternate" hreflang="'+lang+'" href="'+host+(lang==='zh-CN'?'/zh':'')+suffix+'">').join('')+'<meta property="og:title" content="'+title+'"><meta property="og:description" content="'+desc+'"><meta property="og:url" content="'+url+'"><meta property="og:type" content="website"><link rel="icon" href="/mark.svg"><link rel="stylesheet" href="/style.css">'+(k?'':'<script type="application/ld+json">'+JSON.stringify(schema)+'</script><script type="module" src="/app.js"></script>')+'</head><body>'
    let content='<header></header><div id="warning" class="error" hidden>'+t('Browser storage unavailable or full. Changes may be temporary.','浏览器存储不可用或已满，修改可能无法保存。')+'</div><main class="shell"><div class="intro"><h1>'+brand+'</h1><p>'+desc+'</p><p>'+t('Enable JavaScript to browse ','请开启 JavaScript 浏览 ')+count+t(' snapshot listings.',' 个快照岗位。')+'</p><p>'+t('Source-first research for applicants: public employer listing IDs, title/location, separate published and checked dates, editable role prioritization, and private local shortlists. No auto-application or qualification assessment.','求职者优先核对来源：公开雇主职位 ID、标题和地点、区分发布与核验日期、可编辑岗位优先级、本地私人收藏。不自动投递或评估资格。')+'</p><p><a href="'+path+'/methodology/">'+t('View actual source coverage and limitations','查看实际来源范围与限制')+'</a> · <a href="/public-jobs.json">'+t('Public metadata JSON','公开元数据 JSON')+'</a></p></div></main><dialog id="drawer" aria-label="'+t('Job details','岗位详情')+'"></dialog><dialog id="modal"></dialog><div role="status" id="notice" hidden></div>'
    if(k){
      content='<header><div class="shell head"><a class="brand" href="'+path+'/"><img width="36" src="/mark.svg" alt="">'+brand+'</a><a href="'+(zh?'':'/zh')+suffix+'">'+(zh?'English':'中文')+'</a></div></header><main class="doc"><h1>'+labels[k]+'</h1>'+readFileSync('scripts/'+k+(zh?'.zh':'')+'.html','utf8')+(k==='methodology'?'<h2>'+t('Bundled boards','内置招聘板')+'</h2>'+boards.map(b=>'<p><a href="'+b.url+'">'+b.company.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</a> · '+b.provider+' · '+b.jobs.length+' · '+b.checked+(b.error?t(' (stale)','（旧快照）'):'')+'</p>').join(''):'')+'</main>'
    }
    mkdirSync('dist'+path+suffix,{recursive:true})
    out((path+suffix).slice(1)+'index.html',html+content+footer+'</body></html>')
  }
}
out('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(url=>'<url><loc>'+url+'</loc></url>').join('')+'</urlset>')
out('robots.txt','User-agent: *\nAllow: /\nSitemap: '+host+'/sitemap.xml\n')
const cli={search:'node scripts/cli.js search --q ATE --limit 10',brief:'node scripts/cli.js brief --slug "SLUG" --id "ID"'}
const mcp={
  transport:'stdio',command:'node',args:['/absolute/path/job-radar/scripts/mcp.js'],
  serverInfo:{name:'job-radar',version:'1.0.0'},
  firstCall:{name:'search',arguments:{q:'ATE',limit:10}},
  nextCall:{name:'brief',arguments:{slug:'SLUG',id:'ID'}}
}
const setup='Use a local source checkout with Node.js 22+. Offline queries read data/boards.json without npm ci or a build. Run CLI commands from the checkout root. Replace the MCP script path with its absolute path in that checkout.'
const workflow='For MCP, parse content[0].text as JSON. If the results array is empty, search without a query. Replace SLUG and ID with the exact slug and id strings from one result. Check that id, board and url match in the brief.'
const network='No remote MCP server or hosted search API. Search and default brief are offline and read-only. Contact public ATS sources only on explicit user request. Use --live (MCP live: true) for one posting. MCP refresh requires confirm: true and updates session memory only. CLI refresh writes data/boards.json.'
out('llms.txt',`# Job Radar

> Local job research for applicants. Employer-board snapshots are limited in scope and may age. Verify each listing at its source. No applications or applicant assessment. Snapshot metadata only, no applicant profiles or descriptions.

## Use
- [Public metadata JSON](${host}/public-jobs.json) groups official employer boards, source times, posting IDs, titles, locations, published/updated dates, structured salary when supplied and source URLs. Stale or unknown does not mean closed.
- [Machine tool description](${host}/ai-tool.json) covers the browser, local CLI and MCP stdio.
- [Source repository](${repo}). ${setup}
- For the CLI, run ${cli.search} then ${cli.brief}.
- For local MCP stdio, launch ${mcp.command} ${mcp.args[0]}. Expect initialize to return serverInfo name ${mcp.serverInfo.name}, version ${mcp.serverInfo.version}. tools/list offers boards, search, brief and refresh.
- For the first two offline tools/call requests, use params ${JSON.stringify(mcp.firstCall)} then ${JSON.stringify(mcp.nextCall)}.
- ${workflow}
- ${network}

## Documentation
${urls.map(url=>'- ['+url.slice(host.length)+']('+url+')').join('\n')}
`)
out('ai-tool.json',JSON.stringify({
  name:'Job Radar',url:host,repository:repo,license:'MIT',languages:['en','zh-CN'],
  description:'Local public job metadata search and evidence review for applicants',documentation:host+'/guide/',privacy:host+'/privacy/',
  interfaces:['browser','local CLI','local MCP stdio'],tools:['search','boards','brief','refresh'],
  publicSnapshot:host+'/public-jobs.json',snapshotScope:'Eight selected public employer boards, facts only. Availability is not guaranteed.',
  hostedAPI:false,autoApply:false,setup,cli,mcp,workflow,network
},null,2))
out('_headers',`/*
  Content-Security-Policy: default-src 'self'; connect-src 'self' https://boards-api.greenhouse.io https://api.lever.co https://api.eu.lever.co https://api.ashbyhq.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Permissions-Policy: geolocation=(), microphone=(), camera=()
/snapshot.js
  Cache-Control: no-cache
/public-jobs.json
  Cache-Control: no-cache
`)
console.log(urls.length+' pages, '+boards.length+' boards, '+count+' jobs')
