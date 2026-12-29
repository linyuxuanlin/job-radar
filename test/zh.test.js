import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseHTML} from 'linkedom'
import {setImmediate as tick} from 'node:timers/promises'
import boards from '../data/boards.json' with {type:'json'}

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
test('Chinese drawer',async()=>{
  await boot(true)
  assert.equal($('h1').textContent,'探索岗位')
  $('.choose').click()
  assert.ok($('#drawer').open)
  assert.match($('#drawer').textContent,/核对原始来源|手动添加/)
})
