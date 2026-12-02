const ko=document.documentElement.lang==='ko';
const theme=document.querySelector('.theme');
function syncTheme(){theme?.setAttribute('aria-pressed',String(document.documentElement.dataset.theme==='dark'))}
syncTheme();theme?.addEventListener('click',()=>{const t=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=t;try{localStorage.setItem('vf-theme',t)}catch{}syncTheme()});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',e=>{let saved;try{saved=localStorage.getItem('vf-theme')}catch{}if(!saved){document.documentElement.dataset.theme=e.matches?'dark':'light';syncTheme()}});
const menu=document.querySelector('.menu'),nav=document.querySelector('nav');menu?.addEventListener('click',()=>{const open=nav.classList.toggle('open');menu.setAttribute('aria-expanded',String(open))});nav?.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{nav.classList.remove('open');menu?.setAttribute('aria-expanded','false')}));document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav?.classList.contains('open')){nav.classList.remove('open');menu?.setAttribute('aria-expanded','false');menu?.focus()}});
const form=document.querySelector('#inquiry'),status=document.querySelector('#status');
if(form){
  const button=form.querySelector('button[type="submit"]'),label=button.textContent;
  let busy=false,challenge='',pending=null,confirmed=false;
  const text={sending:ko?'문의 전송 중입니다…':'Sending your inquiry…',success:ko?'문의가 접수되었습니다. 담당자가 이메일로 답변드리겠습니다.':'Your inquiry has been received. Our team will respond by email.',failure:ko?'접수 여부를 확인하지 못했습니다. 입력 내용은 그대로 유지됩니다. 같은 내용으로 다시 시도하거나 admin.verafiling@gmail.com으로 문의해 주세요.':'We could not confirm receipt. Your entries are preserved. Retry with the same details, or contact admin.verafiling@gmail.com.',rate:ko?'잠시 동안 문의가 여러 번 접수되었습니다. 한 시간 후 다시 시도하거나 이메일로 문의해 주세요.':'Too many inquiries were submitted recently. Please try again in an hour or contact us by email.',refresh:ko?'보안 확인을 갱신했습니다. 잠시 후 다시 보내기를 눌러 주세요.':'The security check was refreshed. Wait a moment, then submit again.'};
  async function refresh(){const r=await fetch('/api/inquiry',{cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();if(typeof d.challenge!=='string')throw Error();challenge=d.challenge;}
  refresh().catch(()=>{});
  const utm=new URLSearchParams(location.search),source=new URLSearchParams();
  for(const key of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term']){if(utm.has(key))source.set(key,utm.get(key).slice(0,80));}
  const sourceText=(location.pathname+(source.size?'?'+source.toString():'')).slice(0,500);
  const service=form.querySelector('#service'),fei=form.querySelector('#feiStatus'),plan=form.querySelector('#requestPlan'),agentRequest=form.querySelector('#agentRequest');
  function syncFei(){if(service.value==='6')fei.value='yes';else if(service.value==='7')fei.value='no';fei.setCustomValidity('');}
  service.addEventListener('change',()=>{syncFei();if(!['6','7'].includes(service.value))plan.value='individual';});
  plan.addEventListener('change',()=>{if(plan.value==='bundle'){service.value=fei.value==='no'?'7':'6';syncFei();}});
  fei.addEventListener('change',()=>{fei.setCustomValidity('');if(service.value==='6'||service.value==='7'){if(fei.value==='yes')service.value='6';else if(fei.value==='no')service.value='7';else {service.value='5';plan.value='individual';}}});
  document.querySelectorAll('[data-service]').forEach(a=>a.addEventListener('click',()=>{if(!busy&&!confirmed){service.value=a.dataset.service;plan.value=a.dataset.plan||'individual';agentRequest.value=a.dataset.agent||'no';syncFei();}}));
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(busy||confirmed||!form.reportValidity())return;
    const f=new FormData(form),data={};for(const key of ['name','company','email','country','products','service','feiStatus','message','website'])data[key]=String(f.get(key)||'');
    const planLabel=plan.value==='bundle'?(data.service==='7'?'Registration + first listing, FEI assistance included ($620)':'Registration + first listing, existing FEI ($525)'):'Individual service';
    const agentLabel=agentRequest.value==='yes'?'Requested ($295/facility/year)':agentRequest.value==='unsure'?'Please advise':'Not requested';
    data.message='[Requested plan: '+planLabel+']\n[U.S. Agent: '+agentLabel+']\n'+data.message;
    data.language=ko?'KR':'EN';data.source=sourceText;data.consent=f.get('consent')==='on';
    const snapshot=JSON.stringify(data);
    if(!pending||pending.snapshot!==snapshot)pending={snapshot,id:crypto.randomUUID()};
    data.requestId=pending.id;
    busy=true;button.disabled=true;button.textContent=text.sending;form.setAttribute('aria-busy','true');status.textContent=text.sending;
    try{
      if(!challenge){await refresh();status.textContent=text.refresh;return;}
      data.challenge=challenge;
      const r=await fetch('/api/inquiry',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(30000)});
      const result=await r.json();
      if(r.ok&&result.ok===true&&result.stored===true&&result.requestId===data.requestId){confirmed=true;status.textContent=text.success;form.querySelectorAll('input,textarea,select').forEach(el=>el.disabled=true);}
      else if(result.code==='refresh'){await refresh();status.textContent=text.refresh;}
      else status.textContent=result.code==='rate_limit'?text.rate:text.failure;
    }catch{status.textContent=text.failure;}
    finally{busy=false;button.disabled=confirmed;button.textContent=confirmed?(ko?'접수 완료':'Received'):label;form.removeAttribute('aria-busy');status.focus();}
  });
}
