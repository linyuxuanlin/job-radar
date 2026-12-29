import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseHTML} from 'linkedom'
import {setImmediate as tick} from 'node:timers/promises'
import boards from '../data/boards.json' with {type:'json'}
import {search,flatten} from '../src/core.js'
const jobs=flatten(boards),query=search(jobs,{q:'ATE'}).length?'ATE':'test';

const memory=new Map()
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
