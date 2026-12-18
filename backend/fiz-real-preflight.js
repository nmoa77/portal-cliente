'use strict';
// Deliberately isolated from the sandbox and the existing read-only key.
const {validId}=require('./fiz-client');
const {makeSnapshot}=require('./fiz-billing');
const {validNif,fiscalMismatch}=require('./client-fiscal');
const text=v=>String(v||'').trim();
function settings(env=process.env){
 const key=text(env.FIZ_REAL_API_KEY),nif=text(env.FIZ_REAL_COMPANY_NIF);
 return {keyConfigured:!!key&&!key.startsWith('fiz_test_')&&key!==text(env.FIZ_READ_API_KEY)&&key!==text(env.FIZ_API_KEY),companyConfigured:validNif(nif),automaticDisabled:env.FIZ_AUTO_INVOICE==='false',manualEnabled:env.FIZ_REAL_ISSUING_ENABLED==='true'};
}
async function connect({env=process.env,fetcher=globalThis.fetch}={}){
 const config=settings(env);
 if(!config.keyConfigured||!config.companyConfigured||!config.automaticDisabled)throw Error('Configure a chave real dedicada, o NIF DUIT e FIZ_AUTO_INVOICE=false.');
 const key=text(env.FIZ_REAL_API_KEY);
 const get=async path=>{
  if(!/^\/(?:company|series|customers|invoices)(?:[/?]|$)/.test(path))throw Error('Recurso inválido.');
  const r=await fetcher('https://api.fiz.co'+path,{method:'GET',headers:{'x-api-key':key,accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('FIZ: HTTP '+r.status+'.');return r.json();
 };
 const post=async(path,body,attempt)=>{
  if(!config.manualEnabled&&path!=='/items'&&path!=='/invoices')throw Error('A emissão fiscal real está desativada.');
  if(!/^\/(?:items|invoices(?:\/[a-zA-Z0-9_-]+\/(?:issue|pay))?)$/.test(path)||!attempt)throw Error('Operação FIZ real inválida.');
  const r=await fetcher('https://api.fiz.co'+path,{method:'POST',headers:{'x-api-key':key,accept:'application/json','content-type':'application/json','Idempotency-Key':attempt},body:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('FIZ: HTTP '+r.status+'. Verifique o documento antes de repetir.');return r.json();
 };
 const company=await get('/company');
 if(company?.environment!=='production'||!validId(company.id)||text(company.taxpayerNumber)!==text(env.FIZ_REAL_COMPANY_NIF))throw Error('A empresa real FIZ não corresponde ao NIF configurado da DUIT.');
 const series=await get('/series');
 if(!Array.isArray(series))throw Error('Resposta de séries FIZ inválida.');
 const usable=series.filter(s=>validId(s.id)&&Array.isArray(s.entries)&&s.entries.some(e=>e.documentType==='INVOICE'&&e.isVerified===true&&!!e.validationCode));
 return {company:{id:company.id,name:text(company.name),taxpayerNumber:text(company.taxpayerNumber),cae:Array.isArray(company.cae)?company.cae.filter(x=>typeof x==='string'):[],readiness:company.readiness||{},vatRegime:company.vatSettings?.selectedVATRegime||null},series:usable.map(s=>({id:s.id,name:text(s.name),receiptVerified:s.entries.some(e=>e.documentType==='RECEIPT'&&e.isVerified===true&&!!e.validationCode)})),get,post};
}
function register(app,{db=require('./db'),requireAdmin=require('./auth').requireAdmin,env=process.env,fetcher=globalThis.fetch}={}){
 const route=(path,fn)=>app.get(path,requireAdmin,async(req,res)=>{
  res.set('Cache-Control','no-store');try{res.json(await fn(req));}catch(e){res.status(409).json({error:String(e.message||'Erro na ligação FIZ.').slice(0,240)});}
 });
 route('/api/fiz/real/settings',async()=>({config:settings(env),emissionAvailable:settings(env).manualEnabled,stage:'manual'}));
 route('/api/fiz/real/connection',async()=>{
  const {company,series}=await connect({env,fetcher});
  return {company,series,emissionAvailable:settings(env).manualEnabled};
 });
 route('/api/fiz/real/quotes/:id/preflight',async req=>{
  const id=Number(req.params.id);
  if(!Number.isSafeInteger(id)||id<=0)throw Error('Orçamento inválido.');
  const q=db.prepare('SELECT q.id,q.user_id,q.number,q.title,q.status,u.name,u.company,u.email,u.is_prospect,u.nif,u.fiscal_name,u.fiscal_address,u.fiscal_postal_code,u.fiscal_city,u.fiscal_country FROM quotes q JOIN users u ON u.id=q.user_id WHERE q.id=?').get(id);
  if(!q||q.status!=='accepted')throw Error('Só é possível preparar faturação real para um orçamento adjudicado.');
  if(q.is_prospect)throw Error('Converta primeiro o prospect em cliente.');
  const nif=text(q.nif);
  if(!validNif(nif))throw Error('Preencha primeiro o NIF na ficha do cliente.');
  if(req.query.nif&&text(req.query.nif)!==nif)throw Error('O NIF não corresponde à ficha do cliente.');
  const {company,series,get}=await connect({env,fetcher});
  const items=db.prepare('SELECT id,label,amount FROM quote_items WHERE quote_id=? ORDER BY id').all(id);
  if(!company.cae.length)throw Error('CAE da DUIT não disponível.');
  const snap=makeSnapshot(q,items,[],'INVOICE',company.cae[0]);
  const result=await get('/customers?'+new URLSearchParams({taxpayerNumber:nif,limit:'20'}));
  if(!Array.isArray(result))throw Error('Resposta de cliente FIZ inválida.');
  const matched=result.filter(c=>validId(c.id)&&text(c.taxpayerNumber)===nif&&c.isArchived!==true);
  const clients=matched.map(c=>({id:c.id,name:text(c.name||c.companyName),nif:text(c.taxpayerNumber),email:text(c.email),address:text(c.address),postalCode:text(c.postalCode),city:text(c.city),country:text(c.country),complete:!!(text(c.name||c.companyName)&&text(c.address)&&text(c.postalCode)&&text(c.city)&&text(c.country)==='PT')}));
  for(const c of clients)c.mismatches=fiscalMismatch(q,c);
  return {quote:{number:q.number,title:q.title,client:q.company||q.name,email:q.email,nif,net:snap.net,tax:snap.tax,total:snap.total},company,series,customers:clients,emissionAvailable:settings(env).manualEnabled};
 });
}
module.exports=register;
module.exports.settings=settings;
module.exports.connect=connect;
module.exports.validNif=validNif;
