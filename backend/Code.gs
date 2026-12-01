const HEADERS = ['Submitted At','Name','Company','Email','Country','Service','Number of Products','Message','Language (EN/KR)','Source / UTM','Status','Follow-up Date'];
const META_HEADERS = ['Request ID','Payload Fingerprint','Notification Status'];
const SERVICE_NAMES = {'1':'Facility registration','2':'Biennial renewal','3':'Product listing','4':'Registration amendment','5':'Other inquiry','6':'Facility Registration — Existing FEI ($395)','7':'Facility Registration — FEI Assistance Included ($490)'};
function response(data) { return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON); }
function digest(value,secret) { return Utilities.computeHmacSha256Signature(value,secret).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join(''); }
function safeCell(value) { const s=String(value == null?'':value); return /^[\s\u0000-\u001f]*[=+\-@]/.test(s)?"'"+s:s; }
function validateLead(data) {
  if (!data || typeof data!=='object' || Array.isArray(data)) throw Error('invalid');
  const result={};
  const limits={name:100,company:150,email:200,country:100,message:2000,source:500};
  Object.keys(limits).forEach(key=>{
    if(typeof data[key]!=='string' || data[key].length>limits[key] || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(data[key])) throw Error('invalid');
    result[key]=data[key].trim();
  });
  if(!result.name || !result.company || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email) || /[\r\n]/.test(result.email)) throw Error('invalid');
  if(!Object.prototype.hasOwnProperty.call(SERVICE_NAMES,data.service) || !['EN','KR'].includes(data.language) || data.consent!==true) throw Error('invalid');
  if(typeof data.products!=='string' || !/^(?:|0|[1-9]\d{0,4})$/.test(data.products)) throw Error('invalid');
  if(typeof data.requestId!=='string' || !/^[a-f0-9-]{36}$/.test(data.requestId) || typeof data.ipHash!=='string' || !/^[a-f0-9]{64}$/.test(data.ipHash)) throw Error('invalid');
  const feiStatus=data.feiStatus == null?'not_provided':data.feiStatus;
  if(['yes','no','unsure','not_applicable','not_provided'].indexOf(feiStatus)===-1 || (data.service==='6' && feiStatus!=='yes') || (data.service==='7' && feiStatus!=='no')) throw Error('invalid');
  return Object.assign(result,{feiStatus:feiStatus,service:data.service,language:data.language,products:data.products,requestId:data.requestId,ipHash:data.ipHash});
}
function leadSheet() {
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  if(!ss) throw Error('configuration');
  const sheet=ss.getSheets()[0];
  const headers=sheet.getRange(1,1,1,12).getValues()[0];
  if(HEADERS.some((h,i)=>headers[i]!==h)) throw Error('headers');
  if(sheet.getMaxColumns()<16) sheet.insertColumnsAfter(sheet.getMaxColumns(),16-sheet.getMaxColumns());
  const existing=sheet.getRange(1,13,1,3).getValues()[0];
  if(existing.some((h,i)=>h && h!==META_HEADERS[i])) throw Error('metadata');
  sheet.getRange(1,13,1,3).setValues([META_HEADERS]);
  const feiHeader=sheet.getRange(1,16).getValue();
  if(feiHeader && feiHeader!=='FEI Status') throw Error('metadata');
  sheet.getRange(1,16).setValue('FEI Status');
  sheet.hideColumns(13,3);
  return sheet;
}
function doPost(e) {
  let lock;
  try {
    if(!e || !e.postData || e.postData.contents.length>16384) return response({ok:false,code:'invalid'});
    const data=JSON.parse(e.postData.contents);
    const props=PropertiesService.getScriptProperties(),secret=props.getProperty('WEBHOOK_SECRET');
    if(!secret || data.token!==secret) return response({ok:false,code:'unauthorized'});
    let lead; try {lead=validateLead(data);} catch {return response({ok:false,code:'invalid'});}
    const fields=[lead.name,lead.company,lead.email.toLowerCase(),lead.country,lead.service,lead.products,lead.message,lead.language,lead.source];
    // Preserve fingerprints for clients loaded before the FEI field was introduced.
    if(lead.feiStatus!=='not_provided') fields.push(lead.feiStatus);
    const fingerprint=digest(JSON.stringify(fields),secret);
    lock=LockService.getScriptLock();
    if(!lock.tryLock(10000)) return response({ok:false,code:'busy'});
    const sheet=leadSheet(),last=sheet.getLastRow(),now=Date.now();
    if(last>1) {
      // Stored in the same write as the lead, so a lost HTTP response can be retried safely.
      const ids=sheet.getRange(2,13,last-1,2).getValues();
      const sameId=ids.findIndex(row=>row[0]===lead.requestId);
      if(sameId!==-1) return response(ids[sameId][1]===fingerprint?{ok:true,stored:true,requestId:lead.requestId}:{ok:false,code:'conflict'});
      // Also suppress the same payload submitted from another tab within ten minutes.
      const match=ids.findIndex(row=>row[1]===fingerprint);
      if(match!==-1 && now-new Date(sheet.getRange(match+2,1).getValue()).getTime()<600000) return response({ok:true,stored:true,requestId:lead.requestId});
    }
    const hour=String(Math.floor(now/3600000)),day=String(Math.floor(now/86400000));
    const keys=['rate:h:'+hour+':'+lead.ipHash,'rate:h:'+hour+':'+digest(lead.email.toLowerCase(),secret),'rate:d:'+day];
    const limits=[5,3,100];
    if(keys.some((key,i)=>Number(props.getProperty(key)||0)>=limits[i])) return response({ok:false,code:'rate_limit'});
    Object.keys(props.getProperties()).filter(k=>k.indexOf('rate:')===0 && !(k.indexOf('rate:h:'+hour+':')===0 || k==='rate:d:'+day)).forEach(k=>props.deleteProperty(k));
    keys.forEach(key=>props.setProperty(key,String(Number(props.getProperty(key)||0)+1)));
    const row=last+1;
    const values=[new Date(),safeCell(lead.name),safeCell(lead.company),safeCell(lead.email),safeCell(lead.country),SERVICE_NAMES[lead.service],safeCell(lead.products),safeCell(lead.message),lead.language,safeCell(lead.source),'New','',lead.requestId,fingerprint,'Pending',{'yes':'Existing FEI','no':'No FEI — assistance needed','unsure':'Not sure','not_applicable':'Not applicable','not_provided':'Not provided (legacy form)'}[lead.feiStatus]];
    sheet.getRange(row,1,1,16).setValues([values]);
    SpreadsheetApp.flush();
    if(sheet.getRange(row,13).getValue()!==lead.requestId) throw Error('unconfirmed');
    lock.releaseLock(); lock=null;
    notifyLead(sheet,row,lead.requestId);
    return response({ok:true,stored:true,requestId:lead.requestId});
  } catch { return response({ok:false,code:'unconfirmed'}); }
  finally {if(lock) lock.releaseLock();}
}
function notifyLead(sheet,row,id) {
  try {
    // No customer message or contact details are copied into the notification email.
    MailApp.sendEmail({to:'admin.verafiling@gmail.com',subject:'VERAFILING — New website inquiry',body:'A new inquiry has been saved.\nReference: '+id+'\nOpen the private lead sheet:\n'+sheet.getParent().getUrl()+'#gid='+sheet.getSheetId()+'&range=A'+row+':L'+row});
    sheet.getRange(row,15).setValue('Sent');
  } catch {sheet.getRange(row,15).setValue('Pending');}
}
// Run once in the editor to approve Sheets and email access before deploying this version.
function authorizeLeadCapture() {
  const sheet=leadSheet();
  MailApp.getRemainingDailyQuota();
  return sheet.getName();
}
// Retry pending alerts manually if Google's email quota or service was temporarily unavailable.
function retryPendingNotifications() {
  const sheet=leadSheet(),last=sheet.getLastRow();
  if(last<2) return;
  const rows=sheet.getRange(2,13,last-1,3).getValues();
  rows.forEach((r,i)=>{if(r[0] && r[2]==='Pending') notifyLead(sheet,i+2,r[0]);});
}
