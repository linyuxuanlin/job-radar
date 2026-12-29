import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
const types={js:'text/javascript',css:'text/css',html:'text/html',svg:'image/svg+xml',xml:'application/xml',json:'application/json',txt:'text/plain'}
export const server=createServer((req,res)=>{
  try{
    let p=req.url.split('?')[0]
    if(!/^\/[a-z0-9./-]*$/i.test(p)||p.includes('..'))throw Error()
    if(!p.includes('.')&&!p.endsWith('/')){res.writeHead(301,{Location:p+'/'});res.end();return}
    if(p.endsWith('/'))p+='index.html'
    const data=readFileSync('dist'+p)
    res.setHeader('Content-Type',types[p.split('.').pop()]+'; charset=utf-8')
    res.setHeader('Content-Security-Policy',readFileSync('dist/_headers','utf8').split('\n')[1].split(': ').slice(1).join(': '))
    res.end(data)
  }catch{res.writeHead(404);res.end()}
})
if(process.argv[1]?.endsWith('/server.js'))server.listen(4173,'127.0.0.1',()=>console.log('http://127.0.0.1:4173'))
