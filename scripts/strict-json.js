// A reviver only sees the last value for a repeated key. Check each object's
// decoded keys first, leaving the full grammar check to JSON.parse.
function checkKeys(text){
  const scopes=[]
  for(let i=0;i<text.length;i++){
    const ch=text[i]
    if(ch==='{'||ch==='['){
      if(scopes.length>=128)throw SyntaxError()
      scopes.push(ch==='{'?new Set():null)
    }else if(ch==='}'||ch===']'){
      scopes.pop()
    }else if(ch==='"'){
      const start=i
      while(++i<text.length&&text[i]!=='"'){
        if(text[i]==='\\')i++
      }
      const end=i+1
      while(text[i+1]===' '||text[i+1]==='\t')i++
      if(text[i+1]!==':')continue
      const keys=scopes.at(-1)
      const key=JSON.parse(text.slice(start,end))
      if(!keys||!key.isWellFormed()||keys.has(key))throw SyntaxError()
      keys.add(key)
    }
  }
}

// JSON Schema accepts integer values like 1.0 and 0.1e1. If the parsed
// number looks integral, check for nonzero digits lost to rounding.
function hasFraction(source){
  const [mantissa,exponent='0']=source.split(/[eE]/)
  const decimals=(mantissa.split('.')[1]?.length??0)-Number(exponent)
  return decimals>0&&/[1-9]/.test(mantissa.replace('.','').slice(-decimals))
}

// Preserve any BOM so JSON.parse rejects it. Only the CR of CRLF is allowed.
const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
export function decodeRequest(frame){
  if(frame.at(-1)===13)frame=frame.subarray(0,-1)
  if(frame.includes(13)||frame.includes(10))throw SyntaxError()
  const text=decoder.decode(frame)
  if(/^[ \t]*$/.test(text))return
  checkKeys(text)

  // Node 22 exposes primitive spellings in the reviver. Scope them to the
  // owning object so nested IDs can never mask an invalid request ID.
  const ids=new WeakMap(),limits=new WeakMap()
  const request=JSON.parse(text,function(key,value,context){
    if(typeof value==='string'&&!value.isWellFormed())throw SyntaxError()
    if(typeof value==='number'){
      if(!Number.isFinite(value))throw SyntaxError()
      if(key==='id')ids.set(this,context.source)
      if(key==='limit')limits.set(this,context.source)
    }
    return value
  })
  const id=request?.id
  const validId=id===undefined||typeof id==='string'||
    (Number.isSafeInteger(id)&&ids.get(request)===String(id))
  const args=request?.params?.arguments
  if(request?.method==='tools/call'&&request.params?.name==='search'&&
      Number.isInteger(args?.limit)&&hasFraction(limits.get(args)))throw SyntaxError()
  return {request,validId}
}
