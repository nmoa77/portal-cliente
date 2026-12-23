'use strict';
const {randomUUID}=require('node:crypto');
const {eventOf}=require('./fiz-real-email-status');
const STAGES=['novo','contactado','negociacao','convertido','sem_interesse'];
const validEmail=x=>typeof x==='string'&&x.length<=254&&/^[^@\s,<>]+@[^@\s,<>]+\.[^@\s,<>]+$/.test(x);
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const validId=x=>Number.isSafeInteger(x)&&x>0;
const messageInput=b=>{
 const subject=typeof b?.subject==='string'?b.subject.trim():'',body=typeof b?.message==='string'?b.message.trim():'';
 if(!subject||subject.length>160||/[\r\n\x00-\x1f\x7f]/.test(subject)||!body||body.length>12000)return null;
 return {subject,body};
};
module.exports=function(app,{db,requireAdmin,leadRowsSql,deliver,T,fetcher=globalThis.fetch,env=process.env}){
 db.exec("CREATE TABLE IF NOT EXISTS crm_lead_contact(user_id INTEGER PRIMARY KEY,stage TEXT NOT NULL DEFAULT 'novo',notes TEXT NOT NULL DEFAULT '',next_contact_at TEXT,updated_at TEXT DEFAULT CURRENT_TIMESTAMP); CREATE TABLE IF NOT EXISTS crm_lead_messages(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL,kind TEXT NOT NULL,recipient TEXT NOT NULL,subject TEXT NOT NULL,body TEXT NOT NULL,state TEXT NOT NULL,provider_id TEXT,provider_event TEXT,checked_at TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP); CREATE INDEX IF NOT EXISTS crm_lead_messages_user ON crm_lead_messages(user_id,created_at);");
 const lookup=id=>validId(id)?db.prepare('SELECT * FROM ('+leadRowsSql+') WHERE user_id=? LIMIT 1').get(id):null;
 const contact=id=>db.prepare('SELECT stage,notes,next_contact_at FROM crm_lead_contact WHERE user_id=?').get(id)||{stage:'novo',notes:'',next_contact_at:null};
 const blocked=(id,email)=>{
   if(contact(id).stage==='sem_interesse'||db.prepare("SELECT 1 FROM prospect_crm WHERE user_id=? AND lead_status='sem_interesse'").get(id))return true;
   return !!(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='deleted_prospects'").get()&&db.prepare("SELECT 1 FROM deleted_prospects WHERE lower(trim(email))=lower(trim(?)) LIMIT 1").get(email));
 };
 const history=id=>db.prepare("SELECT id,kind,recipient,subject,body,state,provider_event,checked_at,created_at FROM crm_lead_messages WHERE user_id=? ORDER BY created_at DESC,rowid DESC").all(id).map(r=>({...r,status:r.state==='accepted'?(eventOf(r.provider_event)||'accepted'):r.state}));
 const data=(lead,warning=null)=>({name:lead.company||lead.name,email:lead.email,phone:lead.phone,contact:contact(lead.user_id),messages:history(lead.user_id),tracking_warning:warning,blocked:blocked(lead.user_id,lead.email)});
 const path='/api/crm/leads/:id/contact';
 const attach=(method,suffix,fn)=>app[method](path+suffix,requireAdmin,async(req,res)=>{
   try{const id=Number(req.params.id),lead=lookup(id);if(!lead)return res.status(404).json({error:'Lead não encontrado.'});await fn(req,res,lead,id);}
   catch(e){console.warn('[lead contact]',e.code||e.name);if(!res.headersSent)res.status(500).json({error:'Não foi possível concluir a operação.'});}
 });
 const refreshRows=async rows=>{
   let warning=null;
     const key=String(env.RESEND_READ_API_KEY||env.RESEND_API_KEY||'').trim();
     if(rows.length&&!key)warning='Consulta do Resend não configurada.';
     for(const [i,row] of rows.entries()){
       if(!key)break;
       if(!/^[a-zA-Z0-9_-]{1,100}$/.test(row.provider_id))continue;
       if(i)await new Promise(r=>setTimeout(r,550));
       try{
         const r=await fetcher('https://api.resend.com/emails/'+encodeURIComponent(row.provider_id),{headers:{Authorization:'Bearer '+key,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(4000)});
         if(!r.ok){warning=[401,403].includes(r.status)?'A chave Resend não permite consultar a entrega. Configure RESEND_READ_API_KEY.':'Não foi possível consultar todos os envios.';break;}
         const d=await r.json(),event=eventOf(d.last_event);
         if(d.id===row.provider_id&&event&&Array.isArray(d.to)&&d.to.length===1&&String(d.to[0]).trim().toLowerCase()===row.recipient.toLowerCase())db.prepare('UPDATE crm_lead_messages SET provider_event=?,checked_at=CURRENT_TIMESTAMP WHERE id=?').run(event,row.id);
         else warning='Um ou mais estados não puderam ser confirmados.';
       }catch(_){warning='Não foi possível consultar o Resend neste momento.';break;}
     }

   return warning;
 };
 let listRefreshBusy=false;
 app.get('/api/crm/leads/message-status',requireAdmin,async(req,res)=>{
   if(listRefreshBusy)return res.status(429).json({error:'Atualização em curso.'});
   listRefreshBusy=true;
   try{
     const rows=db.prepare("SELECT id,provider_id,recipient FROM crm_lead_messages WHERE id IN (SELECT contact_last_id FROM ("+leadRowsSql+")) AND state='accepted' AND provider_id IS NOT NULL AND (checked_at IS NULL OR checked_at<datetime('now','-30 seconds')) ORDER BY COALESCE(checked_at,''),created_at DESC LIMIT 8").all();
     const warning=await refreshRows(rows);
     res.json({leads:db.prepare(leadRowsSql).all().map(l=>({user_id:l.user_id,contact_messages:l.contact_messages,contact_sent_count:l.contact_sent_count,contact_last_state:l.contact_last_state,contact_last_event:l.contact_last_event,contact_last_at:l.contact_last_at,contact_last_checked_at:l.contact_last_checked_at})),warning});
   }catch(e){console.warn('[lead contact status]',e.code||e.name);res.status(500).json({error:'Não foi possível atualizar os estados.'});}
   finally{listRefreshBusy=false;}
 });
 attach('get','',async(req,res,lead,id)=>{
   let warning=null;
   if(req.query.refresh==='1'){
     const rows=db.prepare("SELECT id,provider_id,recipient FROM crm_lead_messages WHERE user_id=? AND state='accepted' AND provider_id IS NOT NULL AND (checked_at IS NULL OR checked_at<datetime('now','-30 seconds')) ORDER BY COALESCE(checked_at,''),created_at DESC LIMIT 8").all(id);
     warning=await refreshRows(rows);
   }
   res.json(data(lead,warning));
 });
 attach('patch','',async(req,res,lead,id)=>{
   const {stage,notes,next_contact_at}=req.body||{};
   if(!STAGES.includes(stage)||typeof notes!=='string'||notes.length>12000||(next_contact_at!==null&&!validDate(next_contact_at)))return res.status(400).json({error:'Estado, notas ou data inválidos.'});
   db.prepare("INSERT INTO crm_lead_contact(user_id,stage,notes,next_contact_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET stage=excluded.stage,notes=excluded.notes,next_contact_at=excluded.next_contact_at,updated_at=CURRENT_TIMESTAMP").run(id,stage,notes.trim(),next_contact_at);
   res.json(data(lead));
 });
 const busy=new Set();
 attach('post','/send',async(req,res,lead,id)=>{
   const m=messageInput(req.body),test=req.body?.test===true,attempt=req.body?.attempt;
   if(req.body?.confirm!==true||!m||typeof attempt!=='string'||!/^[a-f0-9-]{36}$/i.test(attempt))return res.status(400).json({error:'Confirme e preencha o assunto e a mensagem.'});
   const recipient=test?'info@duit.pt':String(lead.email||'').trim();
   if(!validEmail(recipient))return res.status(400).json({error:'Email do lead inválido.'});
   if(!test&&(req.body.recipient!==recipient||blocked(id,recipient)))return res.status(409).json({error:'Destinatário alterado ou contacto marcado como não contactar.'});
   if(!env.RESEND_API_KEY)return res.status(503).json({error:'Envio Resend não configurado.'});
   if(busy.has(id))return res.status(409).json({error:'Envio já em curso.'});
   const kind=test?'test':'email',subject=(test?'[TESTE] ':'')+m.subject;
   const inserted=db.prepare("INSERT OR IGNORE INTO crm_lead_messages(id,user_id,kind,recipient,subject,body,state) VALUES(?,?,?,?,?,?,'pending')").run(attempt,id,kind,recipient,subject,m.body);
   if(!inserted.changes)return res.status(409).json({error:'Esta tentativa já foi registada. Consulte o histórico antes de repetir.'});
   busy.add(id);
   try{
     let result;
     try{result=await deliver(db,{...T.announcement({subject,content:m.body}),to:recipient,user_id:test?null:id,kind:test?'lead_message_test':'lead_message',replyTo:'info@duit.pt',idempotencyKey:'duit-lead-'+attempt});}catch(_){result={sent:false,status:'review'};}
     const state=result?.sent?'accepted':result?.status==='suppressed'?'suppressed':'review';
     db.prepare('UPDATE crm_lead_messages SET state=?,provider_id=? WHERE id=?').run(state,result?.id||null,attempt);
     if(state!=='accepted')return res.status(502).json({error:state==='suppressed'?'Envio bloqueado pelas preferências de email.':'Envio não confirmado. Consulte o histórico e o Resend antes de repetir.'});
     if(!test)db.prepare("INSERT INTO crm_lead_contact(user_id,stage) VALUES(?,'contactado') ON CONFLICT(user_id) DO UPDATE SET stage=CASE WHEN crm_lead_contact.stage='novo' THEN 'contactado' ELSE crm_lead_contact.stage END,updated_at=CURRENT_TIMESTAMP").run(id);
     res.json(data(lead));
   }finally{busy.delete(id);}
 });
};
module.exports.messageInput=messageInput;
module.exports.validEmail=validEmail;
module.exports.validDate=validDate;
