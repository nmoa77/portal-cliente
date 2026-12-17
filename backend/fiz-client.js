'use strict';
// Credentials never leave the server. Production mode is strictly GET-only.
const BASE='https://api.fiz.co';
const validId=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(value);
function id(value){if(!validId(value))throw Error('Identificador FIZ inválido.');return encodeURIComponent(value);}
function settings(env=process.env){
 const testKey=(env.FIZ_API_KEY||'').trim();
 return {sandboxReady:env.FIZ_MODE==='sandbox'&&env.FIZ_AUTO_INVOICE==='false'&&testKey.startsWith('fiz_test_')&&testKey.length>9,
  productionReadReady:!!(env.FIZ_READ_API_KEY||'').trim(),automaticIssuing:false,productionIssuing:false};
}
async function connect(environment,{env=process.env,fetcher=globalThis.fetch}={}){
 const config=settings(env);
 if(!['sandbox','production'].includes(environment))throw Error('Ambiente inválido.');
 if(environment==='sandbox'&&!config.sandboxReady)throw Error('Configure a chave de teste FIZ, FIZ_MODE=sandbox e FIZ_AUTO_INVOICE=false.');
 if(environment==='production'&&!config.productionReadReady)throw Error('Configure FIZ_READ_API_KEY para consultar documentos reais.');
 const key=(environment==='sandbox'?env.FIZ_API_KEY:env.FIZ_READ_API_KEY).trim();
 async function request(path,{method='GET',body,attempt}={}){
  if(environment==='production'&&method!=='GET')throw Error('Produção: apenas consulta.');
  if(method!=='GET'&&(!attempt||environment!=='sandbox'))throw Error('Operação FIZ bloqueada.');
  if(!/^\/(?:company|customers|items|invoices)(?:[/?]|$)/.test(path))throw Error('Recurso FIZ inválido.');
  const result=await fetcher(BASE+path,{method,headers:{'x-api-key':key,accept:'application/json',...(body?{'Content-Type':'application/json'}:{}),...(attempt?{'Idempotency-Key':attempt}:{})},body:body?JSON.stringify(body):undefined,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!result.ok)throw Error('FIZ: HTTP '+result.status+'.');
  return result.json();
 }
 const company=await request('/company');
 if(!company||company.environment!==environment||!validId(company.id))throw Error('O ambiente ou a empresa FIZ não foi confirmado.');
 if(environment==='production'&&env.FIZ_READ_COMPANY_ID&&company.id!==env.FIZ_READ_COMPANY_ID)throw Error('Empresa FIZ diferente da configurada.');
 const post=(path,body,attempt)=>request(path,{method:'POST',body,attempt});
 return {environment,company:{id:company.id,name:String(company.name||''),cae:Array.isArray(company.cae)?company.cae.filter(x=>typeof x==='string'):[]},
  getInvoice:remoteId=>request('/invoices/'+id(remoteId)),
  getSchedule:remoteId=>request('/invoices/scheduled/'+id(remoteId)),
  async list(kind,params={}){
   const qs=new URLSearchParams({offset:String(Math.max(0,Number(params.offset)||0)),limit:'21',sort:kind==='schedules'?'createdAt:desc':'date:desc'});
   if(kind==='documents'){
    if(params.search)qs.set('search',String(params.search).slice(0,120));
    if(params.schedule)qs.set('scheduleTemplateId',id(params.schedule));
   }
   const rows=await request((kind==='schedules'?'/invoices/scheduled':'/invoices')+'?'+qs);
   if(!Array.isArray(rows))throw Error('Listagem FIZ inválida.');
   return {rows:rows.slice(0,20),more:rows.length>20};
  },
  async createDraft(snapshot,attempt){
   if(environment!=='sandbox'||!company.cae?.includes(snapshot.cae))throw Error('CAE ou ambiente inválido.');
   const customer=await post('/customers',{name:'TESTE DUIT — '+snapshot.ref,country:'PT'},attempt+'-customer');
   if(!validId(customer?.id))throw Error('Cliente de teste não confirmado.');
   const items=[];
   for(let i=0;i<snapshot.lines.length;i++){
    const item=await post('/items',{name:'Serviço de teste '+(i+1),type:'SERVICE',unitPrice:snapshot.lines[i].cents/100,vatRate:'NORMAL'},attempt+'-item-'+i);
    if(!validId(item?.id))throw Error('Artigo de teste não confirmado.');
    items.push({id:item.id,quantity:1});
   }
   const draft=await post('/invoices',{type:snapshot.type,cae:snapshot.cae,customerId:customer.id,items,notes:snapshot.ref,...(snapshot.payment?{payment:{method:snapshot.payment.method,date:snapshot.payment.date}}:{})},attempt+'-draft');
   if(!validId(draft?.id))throw Error('Documento de teste não confirmado.');
   return {id:draft.id,customerId:customer.id};
  },
  issue:(remoteId,revision,attempt)=>post('/invoices/'+id(remoteId)+'/issue',{expectedUpdatedAt:revision},attempt+'-issue'),
  pay:(remoteId,payment,attempt)=>post('/invoices/'+id(remoteId)+'/pay',{amount:payment.cents/100,method:payment.method,date:payment.date},attempt+'-receipt'),
  async pdf(remoteId){
   const result=await request('/invoices/'+id(remoteId)+'/pdf?isDuplicate=false');
   const raw=typeof result==='string'?result:result?.url;
   if(typeof raw!=='string')throw Error('PDF indisponível.');
   const u=new URL(raw);
   if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!u.search)throw Error('URL PDF inválida.');
   // Accept only signed links on Google's storage service. No server-side download.
   if(u.hostname!=='storage.googleapis.com'&&!/^[a-z0-9._-]+\.storage\.googleapis\.com$/.test(u.hostname))throw Error('Armazenamento PDF não autorizado.');
   if(environment==='sandbox'&&!(u.hostname==='fiz-sandbox-userdata.storage.googleapis.com'||u.hostname==='storage.googleapis.com'&&u.pathname.startsWith('/fiz-sandbox-userdata/')))throw Error('PDF de teste não confirmado.');
   return raw;
  }
 };
}
module.exports={settings,connect,validId};
