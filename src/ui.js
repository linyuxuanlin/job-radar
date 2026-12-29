export const zh=document.documentElement.lang.startsWith('zh')
export const t=(a,b)=>zh?b:a
export const path=zh?'/zh':''
export function el(tag,props,...kids){
  const n=document.createElement(tag)
  for(const [k,v] of Object.entries(typeof props==='string'?{class:props}:props||{})){
    if(k.startsWith('on'))n.addEventListener(k.slice(2),v)
    else if(v!==false&&v!=null)n.setAttribute(k,v===true?'':v)
  }
  for(const kid of kids.flat(Infinity)) if(kid!=null&&kid!==false)n.append(kid)
  return n
}
export const div=(cls,...kids)=>el('div',cls,...kids)
export const span=(cls,...kids)=>el('span',cls,...kids)
const paths={
 search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c-6 4-6 16 0 20 6-4 6-16 0-20',
 pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 stack:'m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 save:'M5 21V5q0-2 2-2h10q2 0 2 2v16l-7-5z',
 refresh:'M20 10a8.4 8.4 0 0 0-15-3L3 10m0-6v6h6M4 14a8.4 8.4 0 0 0 15 3l2-3m0 6v-6h-6',
 add:'M12 4v16M4 12h16',close:'M6 6l12 12M6 18 18 6',down:'m6 9 6 6 6-6',
 sort:'M8 20V4L4 8m12-4v16l4-4',go:'M7 17 19 5M7 5h12v12',
 filter:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 chip:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3m0 14v3m-6-3v3M2 9h3m-3 6h3m14 0h3m-3-6h3',
 book:'M12 6Q8 3 2 5v15q6-2 10 1 4-3 10-1V5q-6-2-10 1v15',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
 date:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4',
 check:'m4 12 5 5L20 6', export:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
 evidence:'M12 2q4 3 9 3v6q0 7-9 11-9-4-9-11V5q5 0 9-3zM8 12l3 3 5-6',
 target:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 12h.1',
 link:'M10 14a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2m2 5a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2',
 list:'M10 6h11M10 12h11M10 18h11M3 5l2 2 2-3M3 12h3M3 18h3',
 language:'M2 5h13M8 2v3m4 0q-1 9-10 13M5 9q2 4 6 6m1 6 5-13 5 13m-8-4h6',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
 settings:'M3 6h11m4 0h3M3 12h3m4 0h11M3 18h11m4 0h3M18 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M10 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0'
}
export function icon(name,size=18,fill=false){
  if(!name)return null
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  for(const [k,v] of Object.entries({width:size,height:size,viewBox:'0 0 24 24',fill:fill?'currentColor':'none',stroke:'currentColor','stroke-width':1.8,'stroke-linejoin':'round','stroke-linecap':'round','aria-hidden':true}))svg.setAttribute(k,v)
  const p=document.createElementNS(svg.namespaceURI,'path')
  p.setAttribute('d',paths[name]);svg.append(p);return svg
}
export const btn=(label,click,cls='',symbol,attrs={})=>el('button',{type:'button',class:cls,onclick:click,...attrs},icon(symbol),label)
export const link=(href,label,cls='',external=false)=>el('a',{href,class:cls,...(external?{target:'_blank',rel:'noopener noreferrer'}:{})},label)
export const field=(label,name,value='',props={})=>el('label','field',label,el(props.rows?'textarea':'input',{name,maxlength:160,...props,...(props.rows?{}:{value})},props.rows?value:null))
export const select=(label,values,selected,change,cls='',focus)=>el('select',{'data-focus':focus,'aria-label':label,class:cls,onchange:e=>change(e.target.value)},Object.entries(values).map(([value,text])=>el('option',{value,selected:value===selected},text)))
export const fmt=(s,time=false)=>s?new Intl.DateTimeFormat(t('en-US','zh-CN'),{month:'short',day:'numeric',year:'numeric',timeZone:'UTC',...(time?{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}:{})}).format(new Date(s))+(time?' UTC':''):t('Unknown','未知')
export const labels={saved:t('Saved','已收藏'),reviewed:t('Reviewed','已核对'),applied:t('Applied','已投递'),interview:t('Interview','面试中'),archived:t('Archived','已归档')}
export const placesLabel={world:t('All locations','所有地点'),shanghai:t('Shanghai','上海'),shenzhen:t('Shenzhen','深圳'),other:t('Other China','中国其他地区'),singapore:t('Singapore','新加坡')}
export const errorText=code=>({limited:t('Rate limit reached. Please try later.','请求受限，请稍后重试。'),large:t('Size limit exceeded.','超出大小限制。'),invalid:t('Unsupported link or invalid fields. Check the format.','链接或字段格式有误，请检查。'),incomplete:t('Incomplete board response.','招聘板响应不完整。'),missing:t('Listing not found in response. Verify on the official site.','本次响应未找到该岗位，请到官网核对。')})[code]||t('Source unavailable. Check your connection or try again later.','来源暂不可用，请检查网络或稍后重试。')
