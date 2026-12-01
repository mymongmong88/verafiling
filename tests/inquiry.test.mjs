import {test} from 'node:test';
import assert from 'node:assert/strict';
import {onRequest, validate} from '../functions/api/inquiry.js';
import vm from 'node:vm';
import fs from 'node:fs';
import {createHmac} from 'node:crypto';
const env={WEBHOOK_SECRET:'TEST_ONLY_NOT_A_REAL_SECRET',GOOGLE_SCRIPT_URL:'https://script.google.com/macros/s/test-only/exec'};
const origin='https://verafiling.com';
const base={name:'TEST English',company:'Test Company',email:'test@example.com',country:'US',products:'2',service:'1',message:'Test inquiry',source:'/en/?utm_source=test',language:'EN',consent:true,requestId:'12345678-1234-1234-1234-123456789abc',website:''};
function request(data,method='POST',extra={}){return new Request(origin+'/api/inquiry',{method,headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1',...extra},...(method==='POST'?{body:JSON.stringify(data)}:{})});}
function challenge(){const t=String(Date.now()-4000),nonce=base.requestId;return t+'.'+nonce+'.'+createHmac('sha256',env.WEBHOOK_SECRET).update(t+'.'+nonce+'.192.0.2.1').digest('hex');}
const payload=()=>({...base,challenge:challenge()});
test('server validates required fields and bounds',()=>{assert.equal(validate(base).name,base.name);for(const change of [{email:'bad'},{name:''},{name:'a'.repeat(101)},{products:'-1'},{service:'constructor'},{language:'ko'},{consent:false},{requestId:'x'},{message:'\u0000'}])assert.throws(()=>validate({...base,...change}));});
test('API requires configuration, origin and valid challenge',async()=>{
 assert.equal((await onRequest({request:request(base),env:{}})).status,503);
 assert.equal((await onRequest({request:request(base,'POST',{Origin:'https://evil.example'}),env})).status,403);
 assert.equal((await onRequest({request:request(base),env})).status,400);
 assert.equal((await onRequest({request:request({...payload(),website:'spam'}),env})).status,400);
 assert.equal((await onRequest({request:request({...payload(),message:'x'.repeat(17000)}),env})).status,413);
});
test('challenge GET returns no secret and disables caching',async()=>{const r=await onRequest({request:request(null,'GET'),env});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');const s=await r.text();assert(!s.includes(env.WEBHOOK_SECRET));assert.match(s,/challenge/);});
test('strict upstream response and safe redirect handling',async t=>{
 const old=globalThis.fetch;t.after(()=>globalThis.fetch=old);
 globalThis.fetch=async()=>Response.json({ok:true});
 assert.equal((await onRequest({request:request(payload()),env})).status,502);
 globalThis.fetch=async()=>new Response('<html>Login</html>',{headers:{'Content-Type':'text/html'}});
 assert.equal((await onRequest({request:request(payload()),env})).status,502);
 globalThis.fetch=async()=>new Response(null,{status:302,headers:{location:'https://evil.example/'}});
 assert.equal((await onRequest({request:request(payload()),env})).status,502);
 let calls=[];
 globalThis.fetch=async(url,options)=>{calls.push({url,options});return calls.length===1?new Response(null,{status:302,headers:{location:'https://script.googleusercontent.com/macros/echo?test=1'}}):Response.json({ok:true,stored:true,requestId:base.requestId});};
 const r=await onRequest({request:request(payload()),env});assert.equal(r.status,200);assert.equal((await r.json()).stored,true);assert.equal(calls[1].options.method,'GET');assert.equal(calls[1].options.body,undefined);assert.equal(calls[1].options.headers,undefined);
 assert.equal(calls[1].options.redirect,'manual');
 calls=[];globalThis.fetch=async(url,options)=>{calls.push({url,options});return new Response(null,{status:302,headers:{location:'https://script.googleusercontent.com/macros/echo?test=1'}});};
 assert.equal((await onRequest({request:request(payload()),env})).status,502);assert.equal(calls.length,2);
 globalThis.fetch=async()=>{throw Error('network');};assert.equal((await onRequest({request:request(payload()),env})).status,502);
 globalThis.fetch=async()=>Response.json({ok:false,code:'rate_limit'});assert.equal((await onRequest({request:request(payload()),env})).status,429);
});
function scriptHarness(){
 const rows=[['Submitted At','Name','Company','Email','Country','Service','Number of Products','Message','Language (EN/KR)','Source / UTM','Status','Follow-up Date']],properties={WEBHOOK_SECRET:env.WEBHOOK_SECRET};let emails=0,failMail=false;
 const sheet={getMaxColumns:()=>26,hideColumns(){},getLastRow:()=>rows.length,getName:()=> 'Leads',getParent:()=>({getUrl:()=> 'https://docs.google.com/spreadsheets/d/test'}),getSheetId:()=>0,getRange(r,c,n=1,w=1){return {getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:w},(_,j)=>rows[r-1+i]?.[c-1+j]??'')),setValues(values){values.forEach((row,i)=>{rows[r-1+i]??=[];row.forEach((v,j)=>rows[r-1+i][c-1+j]=v);});},getValue:()=>rows[r-1]?.[c-1]??'',setValue(v){rows[r-1][c-1]=v;}};}};
 const context=vm.createContext({SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheets:()=>[sheet]}),flush(){}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties[k],setProperty:(k,v)=>properties[k]=v,deleteProperty:k=>delete properties[k],getProperties:()=>({...properties})})},Utilities:{computeHmacSha256Signature:(v,k)=>Array.from(createHmac('sha256',k).update(v).digest())},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},MailApp:{sendEmail(){if(failMail)throw Error();emails++;},getRemainingDailyQuota:()=>100}});
 vm.runInContext(fs.readFileSync(new URL('../backend/Code.gs',import.meta.url),'utf8'),context);
 return {rows,context,post:change=>context.doPost({postData:{contents:JSON.stringify({...base,ipHash:'a'.repeat(64),token:env.WEBHOOK_SECRET,...change})}}),emails:()=>emails,fail:()=>failMail=true};
}
test('Apps Script records EN/KR, New status, and protects formulas',()=>{const h=scriptHarness();assert.equal(h.post({name:'=IMPORTXML("x")'}).stored,true);assert.equal(h.rows[1][1], '\'=IMPORTXML("x")');assert.equal(h.rows[1][10],'New');assert.equal(h.rows[1][8],'EN');assert.equal(h.emails(),1);assert.equal(h.post({requestId:'22222222-1234-1234-1234-123456789abc',language:'KR',name:'TEST 한국어',message:'+SUM(1,2)'}).stored,true);assert.equal(h.rows[2][8],'KR');assert.equal(h.rows[2][7],"'+SUM(1,2)");});
test('retries produce one row and one notification, conflicting IDs reject',()=>{const h=scriptHarness();assert.equal(h.post({}).ok,true);assert.equal(h.post({}).ok,true);assert.equal(h.rows.length,2);assert.equal(h.emails(),1);assert.equal(h.post({message:'changed'}).code,'conflict');assert.equal(h.post({requestId:'22222222-1234-1234-1234-123456789abc'}).ok,true);assert.equal(h.rows.length,2);});
test('script rejects bad token, invalid inputs and applies persistent rate limit',()=>{const h=scriptHarness();assert.equal(h.post({token:'wrong'}).ok,false);assert.equal(h.post({service:'constructor'}).ok,false);for(let i=0;i<3;i++)assert.equal(h.post({requestId:`0000000${i}-1234-1234-1234-123456789abc`,message:'test'+i}).ok,true);assert.equal(h.post({requestId:'00000009-1234-1234-1234-123456789abc',message:'fourth'}).code,'rate_limit');assert.equal(h.rows.length,4);});
test('notification failure preserves saved lead and is retryable',()=>{const h=scriptHarness();h.fail();assert.equal(h.post({}).stored,true);assert.equal(h.rows[1][14],'Pending');assert.equal(h.post({}).stored,true);assert.equal(h.rows.length,2);});
test('FEI packages keep service and FEI status aligned at both server layers',()=>{
 const h=scriptHarness();
 for(const [service,feiStatus,price] of [['6','yes','$395'],['7','no','$490']]){
  assert.equal(validate({...base,service,feiStatus}).feiStatus,feiStatus);
  const result=h.post({service,feiStatus,requestId:service.repeat(8)+'-1234-1234-1234-123456789abc'});
  assert.equal(result.stored,true);
  assert(h.rows.at(-1)[5].includes(price));
  assert.equal(h.rows.at(-1)[15],feiStatus==='yes'?'Existing FEI':'No FEI — assistance needed');
 }
 assert.equal(h.rows[0][15],'FEI Status');
 for(const change of [{service:'6',feiStatus:'no'},{service:'7',feiStatus:'yes'},{service:'6'},{feiStatus:'=1+1'}]){
  assert.throws(()=>validate({...base,...change}));assert.equal(h.post(change).code,'invalid');
 }
});
test('FEI details participate in idempotency while legacy requests still work',()=>{
 const h=scriptHarness();assert.equal(h.post({}).stored,true);assert.equal(h.post({}).stored,true);
 const id='66666666-1234-1234-1234-123456789abc';
 assert.equal(h.post({requestId:id,feiStatus:'unsure'}).stored,true);
 assert.equal(h.post({requestId:id,feiStatus:'yes'}).code,'conflict');
 assert.equal(h.rows.length,3);
});
