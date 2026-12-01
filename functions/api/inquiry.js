const MAX_BODY = 16384;
const origins = new Set(['https://verafiling.com', 'https://www.verafiling.com', 'https://verafiling.pages.dev']);
const encoder = new TextEncoder();
const json = (data, status = 200) => new Response(JSON.stringify(data), {status, headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}});
async function sign(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value))), b => b.toString(16).padStart(2, '0')).join('');
}
function equal(a,b) { if (typeof a !== 'string' || a.length !== b.length) return false; let d=0; for(let i=0;i<a.length;i++) d |= a.charCodeAt(i)^b.charCodeAt(i); return d===0; }
export function validate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('invalid');
  const limits = {name:100,company:150,email:200,country:100,message:2000,source:500};
  const clean = {};
  for (const [key,max] of Object.entries(limits)) {
    if (typeof data[key] !== 'string' || data[key].length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(data[key])) throw Error('invalid');
    clean[key] = data[key].trim();
  }
  if (!clean.name || !clean.company || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email) || /[\r\n]/.test(clean.email)) throw Error('invalid');
  if (!['1','2','3','4','5','6','7'].includes(data.service) || !['EN','KR'].includes(data.language) || data.consent !== true) throw Error('invalid');
  if (typeof data.products !== 'string' || !/^(?:|0|[1-9]\d{0,4})$/.test(data.products)) throw Error('invalid');
  if (typeof data.requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(data.requestId)) throw Error('invalid');
  const feiStatus=data.feiStatus ?? 'not_provided';
  if(!['yes','no','unsure','not_applicable','not_provided'].includes(feiStatus) || (data.service==='6' && feiStatus!=='yes') || (data.service==='7' && feiStatus!=='no')) throw Error('invalid');
  return {...clean,feiStatus,service:data.service,language:data.language,products:data.products,requestId:data.requestId,consent:true};
}
async function readLimited(request) {
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw Error('size');
  const reader=request.body?.getReader(); if(!reader) throw Error('invalid');
  let size=0; const chunks=[];
  try { while(true) {const {done,value}=await reader.read(); if(done) break; size+=value.length; if(size>MAX_BODY) throw Error('size'); chunks.push(value);} }
  finally { await reader.cancel(); }
  const bytes=new Uint8Array(size); let offset=0; for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function onRequest({request, env}) {
  const origin=request.headers.get('Origin');
  if (!origins.has(new URL(request.url).origin) || (origin && !origins.has(origin))) return json({ok:false,code:'forbidden'},403);
  if (!['GET','POST'].includes(request.method)) return json({ok:false,code:'method'},405);
  if (!env.WEBHOOK_SECRET || !env.GOOGLE_SCRIPT_URL) return json({ok:false,code:'unavailable'},503);
  let script;
  try { script=new URL(env.GOOGLE_SCRIPT_URL); if(script.protocol!=='https:' || script.hostname!=='script.google.com' || !/^\/macros\/s\/[^/]+\/exec$/.test(script.pathname) || script.search || script.username || script.password) throw Error(); }
  catch {return json({ok:false,code:'unavailable'},503);}
  const ip=request.headers.get('CF-Connecting-IP') || 'unknown';
  if(request.method==='GET') {
    const stamp=String(Date.now()),nonce=crypto.randomUUID();
    return json({challenge:`${stamp}.${nonce}.${await sign(env.WEBHOOK_SECRET,`${stamp}.${nonce}.${ip}`)}`});
  }
  if (!origin || !request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ok:false,code:'invalid'},400);
  let data,clean;
  try {data=await readLimited(request);clean=validate(data);}
  catch(e){return json({ok:false,code:'invalid'},e.message==='size'?413:400);}
  if (data.website !== '') return json({ok:false,code:'invalid'},400);
  const parts=typeof data.challenge==='string'?data.challenge.split('.'):[];
  if(parts.length!==3 || !/^\d{13}$/.test(parts[0]) || !/^[a-f0-9-]{36}$/.test(parts[1]) || !equal(parts[2],await sign(env.WEBHOOK_SECRET,`${parts[0]}.${parts[1]}.${ip}`))) return json({ok:false,code:'refresh'},400);
  const age=Date.now()-Number(parts[0]);
  if(age<2000 || age>7200000) return json({ok:false,code:'refresh'},400);
  const payload={...clean,token:env.WEBHOOK_SECRET,ipHash:await sign(env.WEBHOOK_SECRET,`ip:${ip}`)};
  try {
    const signal=AbortSignal.timeout(25000);
    let response=await fetch(script.href,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),redirect:'manual',signal});
    // Only follow Google's ContentService redirect as GET. Never forward the token to a redirect target.
    if ([302,303].includes(response.status)) {
      const location=new URL(response.headers.get('location'),script.href);
      if(location.protocol!=='https:' || location.hostname!=='script.googleusercontent.com' || location.username || location.password) throw Error('redirect');
      response=await fetch(location.href,{method:'GET',redirect:'manual',signal});
    }
    if(!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw Error('upstream');
    const result=await readLimited(response);
    if(result.ok===true && result.stored===true && result.requestId===clean.requestId) return json({ok:true,stored:true,requestId:clean.requestId});
    if(result.code==='rate_limit') return json({ok:false,code:'rate_limit'},429);
    if(result.code==='invalid' || result.code==='conflict') return json({ok:false,code:result.code},400);
    throw Error('unconfirmed');
  } catch { return json({ok:false,code:'unconfirmed'},502); }
}
