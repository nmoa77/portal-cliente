'use strict';
const db=require('./db');
const {requireAdmin}=require('./auth');
const {discover}=require('./prospect-engine');
const {importCandidates}=require('./prospect-import');
const research=require('./prospect-research-queue');
const {parseCustomInput}=require('./prospect-custom-input');
const {topicSources}=require('./prospect-topic-sources');

function register(app){
 research.ensure(db);
 db.exec(
  "CREATE TABLE IF NOT EXISTS prospect_auto_settings (key TEXT PRIMARY KEY,value TEXT NOT NULL);"+
  "CREATE TABLE IF NOT EXISTS prospect_auto_runs ("+
  "id INTEGER PRIMARY KEY AUTOINCREMENT,mode TEXT NOT NULL,schedule_key TEXT UNIQUE,"+
  "status TEXT NOT NULL DEFAULT 'running',sources_checked INTEGER NOT NULL DEFAULT 0,"+
  "candidates_found INTEGER NOT NULL DEFAULT 0,imported INTEGER NOT NULL DEFAULT 0,"+
  "skipped INTEGER NOT NULL DEFAULT 0,error_count INTEGER NOT NULL DEFAULT 0,"+
  "errors_json TEXT,progress_json TEXT,started_at TEXT NOT NULL DEFAULT (datetime('now')),"+
  "finished_at TEXT);"
 );
 const columns=new Set(db.prepare('PRAGMA table_info(prospect_auto_runs)').all().map(x=>x.name));
 if(!columns.has('progress_json'))db.exec('ALTER TABLE prospect_auto_runs ADD COLUMN progress_json TEXT');
 if(!columns.has('custom_type'))db.exec('ALTER TABLE prospect_auto_runs ADD COLUMN custom_type TEXT');
 if(!columns.has('custom_value'))db.exec('ALTER TABLE prospect_auto_runs ADD COLUMN custom_value TEXT');
 db.prepare("INSERT OR IGNORE INTO prospect_auto_settings(key,value) VALUES ('enabled','1')").run();
 // Uma execução interrompida por reinício não pode ficar eternamente 'em curso'.
 db.prepare("UPDATE prospect_auto_runs SET status='interrupted',finished_at=datetime('now') WHERE status='running'").run();
 let inFlight=false;
 const getEnabled=()=>db.prepare("SELECT value FROM prospect_auto_settings WHERE key='enabled'").get()?.value==='1';
 const recentSql='SELECT id,mode,status,started_at,finished_at,sources_checked,candidates_found,imported,skipped,error_count,errors_json,progress_json,custom_type,custom_value FROM prospect_auto_runs ORDER BY id DESC LIMIT 10';
 function summary(){
  const recent=db.prepare(recentSql).all().map(x=>{
   let progress=null,errors=[];
   try{progress=x.progress_json?JSON.parse(x.progress_json):null;}catch(_){}
   try{errors=x.errors_json?JSON.parse(x.errors_json):[];}catch(_){}
   return {...x,progress,errors:Array.isArray(errors)?errors.slice(-15):[]};
  });
  const crmTotal=db.prepare('SELECT COUNT(*) c FROM prospect_crm').get().c;
  const neraTotal=db.prepare("SELECT COUNT(*) c FROM prospect_crm WHERE notes LIKE '%nera.pt%'").get().c;
  return {enabled:getEnabled(),running:inFlight,timezone:'Europe/Lisbon',
   schedule:'Dias úteis, 09:00 (Lisboa)',target:100,rotation:research.stats(db),
   crmCounts:{total:crmTotal,fromNera:neraTotal},recent};
 }
 const updateProgress=db.prepare("UPDATE prospect_auto_runs SET sources_checked=?,candidates_found=?,error_count=?,progress_json=?,errors_json=? WHERE id=?");
 const finish=db.prepare("UPDATE prospect_auto_runs SET status=?,sources_checked=?,candidates_found=?,imported=?,skipped=?,error_count=?,errors_json=?,progress_json=?,finished_at=datetime('now') WHERE id=?");
 async function runJob(id,custom=null){
  let progress=null,lastWrite=0,lastSignature='';
  function onProgress(p){
   progress=p;
   const now=Date.now();
   const signature=[p.phase,p.sourcesDone,p.pagesDone,p.currentSource,p.currentQuery,p.queriesDone,p.googleStatus,p.found,p.errors].join('|');
   if(signature===lastSignature&&now-lastWrite<800)return;
   lastSignature=signature;lastWrite=now;
   updateProgress.run(p.pagesDone||0,p.found||0,p.errors||0,JSON.stringify(p),
    JSON.stringify(p.lastErrors||[]).slice(0,10000),id);
  }
  try{
   // As pesquisas personalizadas são isoladas da rotação automática.
   // Um endereço HTTPS pode ser analisado diretamente se o Google bloquear pesquisas.
   let matchedTopic=null;
   if(custom?.type==='query')matchedTopic=await topicSources(db,custom.value,{count:12});
   const plan=custom
    ?(custom.type==='url'
      ?{queries:[],sources:[{name:'Site indicado pelo utilizador',url:custom.value,
         kind:'manual',sector:'Serviços',location:'',follow:true,maxDetails:8}]}
      :matchedTopic?.sources?.length
       ?{queries:[],sources:matchedTopic.sources,category:matchedTopic.category,searchMethod:'public-sector-directory'}
       :{queries:[{id:null,query:custom.value,sector:'',district:''}],sources:[],searchMethod:'google'})
    :research.plan(db,{queries:9,seeds:15});
   const result=await discover({
    limit:300,onProgress,researchPlan:plan,
    shouldSkipUrl:custom?()=>false:(url=>research.seenRecently(db,url,21)),
    onPageResult:result=>research.recordUrl(db,result.url,result),
    onTopicError:(topicId,error)=>{if(topicId!=null)research.topicError(db,topicId,error);}
   });
   if(!custom&&result.progress.queriesDone<plan.queries.length)
    research.releaseUnusedTopics(db,plan.queries,result.progress.queriesDone);
   const importing={...result.progress,phase:'importing',currentSource:'A guardar no CRM',sourceUrl:'',lastErrors:result.errors.slice(-6)};
   onProgress(importing);
   const saved=result.candidates.length?importCandidates(result.candidates,{limit:100}):{imported:0,skipped:0,issues:[],reasons:{}};
   const errors=result.errors.concat(saved.issues);
   const status=saved.imported>0?'completed':(!result.checked&&(result.progress.googleStatus==='unavailable'||result.errors.length>0)?'blocked':'no_new');
   const message=status==='blocked'
    ?'Não foi possível consultar fontes públicas nesta execução. Veja os erros da pesquisa; nenhum contacto foi importado.'
    :status==='no_new'
     ?(matchedTopic?.category
       ?'Foram consultadas fichas do setor '+matchedTopic.category+', mas ainda não entraram contactos novos no CRM.'
       :'Foram consultadas fontes públicas, mas nenhum contacto novo passou os filtros.')
     :'Foram importados novos contactos empresariais.';
   const completed={...result.progress,phase:status,currentSource:'',sourceUrl:'',
    resultMessage:message,
    found:result.candidates.length,imported:saved.imported,skipped:saved.skipped,skipReasons:saved.reasons,
    errors:errors.length,lastErrors:errors.slice(-6)};
   finish.run(status,result.progress.pagesDone,result.candidates.length,saved.imported,saved.skipped,
    errors.length,JSON.stringify(errors).slice(0,22000),JSON.stringify(completed),id);
   console.log('[prospect-auto] pesquisa concluída:',{id,urls:result.sources,queries:result.progress.queriesDone,found:result.candidates.length,
    imported:saved.imported,skipped:saved.skipped,errors:errors.length,
    lastErrors:errors.slice(-3)});
  }catch(e){
   const msg=String(e&&e.stack||e).slice(0,1500);
   const failed={...(progress||{}),phase:'failed',lastErrors:[{error:msg}]};
   db.prepare("UPDATE prospect_auto_runs SET status='failed',errors_json=?,progress_json=?,error_count=error_count+1,finished_at=datetime('now') WHERE id=?")
    .run(JSON.stringify([{error:msg}]),JSON.stringify(failed),id);
   console.warn('[prospect-auto] falha:',msg);
  }finally{inFlight=false;}
 }
 function launch(mode,scheduleKey,custom=null){
  if(inFlight)return {error:'Já existe uma pesquisa em curso',code:409};
  const active=db.prepare("SELECT id FROM prospect_auto_runs WHERE status='running' LIMIT 1").get();
  if(active)return {error:'Já existe uma pesquisa em curso',code:409};
  let id;
  try{
   // A gravação base usa apenas as três colunas originais; versões antigas
   // da BD não podem bloquear uma pesquisa por causa de campos opcionais.
   const row=db.prepare("INSERT INTO prospect_auto_runs(mode,schedule_key,status) VALUES (?,?,'running')")
    .run(mode,scheduleKey||null);
   id=Number(row.lastInsertRowid);
   if(custom){
    try{
     db.prepare("UPDATE prospect_auto_runs SET custom_type=?,custom_value=? WHERE id=?")
      .run(custom.type,custom.value,id);
    }catch(metaErr){
     console.warn('[prospect-auto] metadados opcionais indisponíveis:',metaErr.code||metaErr.message);
    }
   }
  }catch(e){
   if(/UNIQUE/i.test(String(e.message)))return {error:'A pesquisa de hoje já está registada',code:409};
   console.error('[prospect-auto] falha SQLite ao criar execução:',e.code||'sem código',e.message);
   throw e;
  }
  inFlight=true;
  Promise.resolve().then(()=>runJob(id,custom))
   .catch(err=>console.error('[prospect-auto] execução não tratada:',err.code||'',err.message));
  return {id,status:'running',mode};
 }
 app.get('/api/crm/prospect-automation',requireAdmin,(_req,res)=>{
  try{res.json(summary());}catch(e){res.status(500).json({error:'Falha ao consultar o histórico'});}
 });
 app.post('/api/crm/prospect-automation/run',requireAdmin,(req,res)=>{
  try{
   const hasInput=!!(req.body&&Object.prototype.hasOwnProperty.call(req.body,'input'));
   const custom=hasInput?parseCustomInput(req.body.input):null;
   const result=launch(custom?'custom':'manual',null,custom);
   res.status(result.code||202).json({...result,custom:custom?.display||null});
  }
  catch(e){
   const msg=String(e.message||'');
   const invalid=/Introduza|Pesquisa com|Indique um endereço|domínio indicado/.test(msg);
   const code=String(e.code||'INTERNAL_ERROR').replace(/[^A-Z0-9_]/g,'').slice(0,40);
   if(!invalid)console.error('[prospect-auto] POST /run falhou:',code,msg);
   res.status(invalid?400:500).json({
    error:invalid?msg:'Não foi possível iniciar a prospeção ('+code+').',
    code:invalid?'INVALID_INPUT':code
   });
  }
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
  if(!['Mon','Tue','Wed','Thu','Fri'].includes(t.weekday)||t.hour<9||t.hour>=12)return;
  const key='weekday-'+t.date;
  if(db.prepare('SELECT id FROM prospect_auto_runs WHERE schedule_key=?').get(key))return;
  const result=launch('scheduled',key);
  if(result.error&&!/já existe/i.test(result.error))console.warn('[prospect-auto]',result.error);
 }
 const timer=setInterval(()=>{try{tick();}catch(e){console.warn('[prospect-auto] agenda:',e.message);}},60000);
 if(typeof timer.unref==='function')timer.unref();
 const first=setTimeout(()=>{try{tick();}catch(e){console.warn('[prospect-auto] arranque:',e.message);}},10000);
 if(typeof first.unref==='function')first.unref();
 console.log('[prospect-auto] agenda 09:00 dias úteis Europe/Lisbon; histórico e progresso ativos');
}
module.exports=register;
