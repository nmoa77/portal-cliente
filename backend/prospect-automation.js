'use strict';
const db=require('./db');
const {requireAdmin}=require('./auth');
const {discover}=require('./prospect-engine');
const {importCandidates}=require('./prospect-import');

function register(app){
 db.exec(
  "CREATE TABLE IF NOT EXISTS prospect_auto_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);"+
  "CREATE TABLE IF NOT EXISTS prospect_auto_runs ("+
  "id INTEGER PRIMARY KEY AUTOINCREMENT, mode TEXT NOT NULL, schedule_key TEXT UNIQUE,"+
  "status TEXT NOT NULL DEFAULT 'running', sources_checked INTEGER NOT NULL DEFAULT 0,"+
  "candidates_found INTEGER NOT NULL DEFAULT 0, imported INTEGER NOT NULL DEFAULT 0,"+
  "skipped INTEGER NOT NULL DEFAULT 0, error_count INTEGER NOT NULL DEFAULT 0,"+
  "errors_json TEXT, started_at TEXT NOT NULL DEFAULT (datetime('now')),"+
  "finished_at TEXT);"
 );
 db.prepare("INSERT OR IGNORE INTO prospect_auto_settings(key,value) VALUES ('enabled','1')").run();
 // Reinícios deixam histórico claro; contactos só são importados em transação.
 db.prepare("UPDATE prospect_auto_runs SET status='interrupted',finished_at=datetime('now') WHERE status='running' AND started_at < datetime('now','-30 minutes')").run();
 let inFlight=false;
 const getEnabled=()=>db.prepare("SELECT value FROM prospect_auto_settings WHERE key='enabled'").get()?.value==='1';
 function summary(){
  const recent=db.prepare('SELECT id,mode,status,started_at,finished_at,sources_checked,candidates_found,imported,skipped,error_count,errors_json FROM prospect_auto_runs ORDER BY id DESC LIMIT 10').all();
  return {enabled:getEnabled(),running:inFlight||recent.some(x=>x.status==='running'),timezone:'Europe/Lisbon',
    schedule:'Dias úteis, 09:00 (Lisboa)',target:100,recent};
 }
 async function runJob(id){
  try{
   const result=await discover({limit:300,onProgress:p=>{
    db.prepare('UPDATE prospect_auto_runs SET sources_checked=?,candidates_found=?,error_count=? WHERE id=?')
      .run(p.checked,p.found,p.errors,id);
   }});
   const save=importCandidates(result.candidates,{limit:100});
   const errors=result.errors.concat(save.issues);
   db.prepare("UPDATE prospect_auto_runs SET status='completed',sources_checked=?,candidates_found=?,imported=?,skipped=?,error_count=?,errors_json=?,finished_at=datetime('now') WHERE id=?")
    .run(result.checked,result.candidates.length,save.imported,save.skipped,errors.length,
      JSON.stringify(errors).slice(0,20000),id);
   console.log('[prospect-auto] pesquisa concluída:',{id,found:result.candidates.length,imported:save.imported,errors:errors.length});
  }catch(e){
   const msg=String(e&&e.stack||e).slice(0,2000);
   db.prepare("UPDATE prospect_auto_runs SET status='failed',errors_json=?,error_count=error_count+1,finished_at=datetime('now') WHERE id=?")
    .run(JSON.stringify([{error:msg}]),id);
   console.warn('[prospect-auto] falha:',msg);
  }finally{inFlight=false;}
 }
 function launch(mode,scheduleKey){
  if(inFlight)return {error:'Já existe uma pesquisa em curso',code:409};
  const active=db.prepare("SELECT id FROM prospect_auto_runs WHERE status='running' AND started_at >= datetime('now','-30 minutes') LIMIT 1").get();
  if(active)return {error:'Já existe uma pesquisa em curso',code:409};
  let id;
  try{
   const row=db.prepare("INSERT INTO prospect_auto_runs(mode,schedule_key,status) VALUES (?,?,'running')").run(mode,scheduleKey||null);
   id=Number(row.lastInsertRowid);
  }catch(e){
   if(/UNIQUE/i.test(String(e.message)))return {error:'A pesquisa de hoje já está registada',code:409};
   throw e;
  }
  inFlight=true;
  // A execução corre no servidor; o pedido HTTP devolve imediatamente o ID.
  Promise.resolve().then(()=>runJob(id));
  return {id,status:'running',mode};
 }
 app.get('/api/crm/prospect-automation',requireAdmin,(_req,res)=>{
  try{res.json(summary());}catch(e){res.status(500).json({error:'Falha ao consultar o histórico'});}
 });
 app.post('/api/crm/prospect-automation/run',requireAdmin,(_req,res)=>{
  try{const result=launch('manual',null);res.status(result.code||202).json(result);}
  catch(e){res.status(500).json({error:'Não foi possível iniciar a prospeção'});}
 });
 app.post('/api/crm/prospect-automation/settings',requireAdmin,(req,res)=>{
  if(typeof req.body?.enabled!=='boolean')return res.status(400).json({error:'enabled deve ser booleano'});
  db.prepare("UPDATE prospect_auto_settings SET value=? WHERE key='enabled'").run(req.body.enabled?'1':'0');
  res.json({enabled:getEnabled()});
 });
 function lisbonNow(){
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Lisbon',weekday:'short',
   year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
   .formatToParts(new Date());
  const data=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return {date:data.year+'-'+data.month+'-'+data.day,
    weekday:data.weekday,hour:Number(data.hour),minute:Number(data.minute)};
 }
 function tick(){
  if(!getEnabled()||inFlight)return;
  const t=lisbonNow();
  if(!['Mon','Tue','Wed','Thu','Fri'].includes(t.weekday))return;
  // Permite recuperar execução após deploy/reinício entre 09:00 e 11:59.
  if(t.hour<9||t.hour>=12)return;
  const key='weekday-'+t.date;
  if(db.prepare('SELECT id FROM prospect_auto_runs WHERE schedule_key=?').get(key))return;
  const result=launch('scheduled',key);
  if(result.error&&!/já existe/i.test(result.error))console.warn('[prospect-auto]',result.error);
 }
 const timer=setInterval(()=>{try{tick();}catch(e){console.warn('[prospect-auto] agenda:',e.message);}},60*1000);
 if(typeof timer.unref==='function')timer.unref();
 // Verifica pouco depois do arranque; sem envio automático de emails.
 const first=setTimeout(()=>{try{tick();}catch(e){console.warn('[prospect-auto] início:',e.message);}},10000);
 if(typeof first.unref==='function')first.unref();
 console.log('[prospect-auto] módulo registado; agenda dias úteis às 09:00 Europe/Lisbon; sem emails automáticos');
}
module.exports=register;
