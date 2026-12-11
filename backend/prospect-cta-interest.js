'use strict';
// "CTA clicado" é um sinal técnico, não prova de interesse nem consentimento.
// Segmentar/editar sem emails automáticos. Envio exclusivamente após confirmação.
const crypto=require('node:crypto');
const db=require('./db');
const {requireAdmin}=require('./auth');
const {deliver}=require('./email');

const STAGES=new Set(['por_analisar','prioritario','contactar','aguardar','em_conversa','proposta','adesao_pendente','fechado','sem_interesse']);
const BLOCKED=new Set(['bounced','complained','suppressed','failed']);
const BATCH_DAILY_CAP=25;
const clean=(s,n)=>String(s==null?'':s).trim().slice(0,n);
const escapeHtml=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const personalized=(s,r)=>String(s||'').replace(/\{empresa\}/gi,r.company||r.name||'sua empresa').replace(/\{nome\}/gi,r.name||'');
const emailOK=s=>/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(s||''));
function installSchema(){
 db.exec(
  "CREATE TABLE IF NOT EXISTS email_unsubscribes(email TEXT PRIMARY KEY COLLATE NOCASE,created_at TEXT DEFAULT(datetime('now')));"+
  "CREATE TABLE IF NOT EXISTS prospect_cta_followups("+
  "user_id INTEGER PRIMARY KEY,stage TEXT NOT NULL DEFAULT 'por_analisar',"+
  "notes TEXT NOT NULL DEFAULT '',next_contact_at TEXT,last_followup_at TEXT,"+
  "last_campaign_hash TEXT,last_subject TEXT,last_send_status TEXT,last_resend_id TEXT,"+
  "last_error TEXT,updated_at TEXT NOT NULL DEFAULT(datetime('now')),"+
  "FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);"+
  "CREATE TABLE IF NOT EXISTS prospect_cta_followup_sends("+
  "id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,"+
  "campaign_hash TEXT NOT NULL,subject TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'sending',"+
  "resend_id TEXT,error TEXT,created_at TEXT NOT NULL DEFAULT(datetime('now')),"+
  "sent_at TEXT,updated_at TEXT NOT NULL DEFAULT(datetime('now')),"+
  "UNIQUE(user_id,campaign_hash),"+
  "FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);"+
  "CREATE INDEX IF NOT EXISTS idx_cta_followup_sends_date ON prospect_cta_followup_sends(sent_at);"+
  "CREATE TABLE IF NOT EXISTS prospect_cta_campaign_draft("+
  "id INTEGER PRIMARY KEY CHECK(id=1),subject TEXT NOT NULL,body TEXT NOT NULL,"+
  "updated_at TEXT NOT NULL DEFAULT(datetime('now')));"
 );
 // Evolução aditiva da tabela existente: manter histórico e envio anteriores.
 const cols=new Set(db.prepare('PRAGMA table_info(prospect_cta_followup_sends)').all().map(c=>c.name));
 db.exec("CREATE TABLE IF NOT EXISTS crm_lead_state("+
  "user_id INTEGER PRIMARY KEY,status TEXT NOT NULL DEFAULT 'novo',"+
  "read_at TEXT,updated_at TEXT DEFAULT(datetime('now')))");
 for(const [name,type] of [
  ['conversion_token','TEXT'],['converted_at','TEXT'],
  ['conversion_service','TEXT'],['conversion_message','TEXT']
 ])if(!cols.has(name))db.exec('ALTER TABLE prospect_cta_followup_sends ADD COLUMN '+name+' '+type);
 db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_cta_followup_conversion_token "+
  "ON prospect_cta_followup_sends(conversion_token) WHERE conversion_token IS NOT NULL");
 // Reconciliar eventuais confirmações registadas antes da distinção entre
 // Lead e adesão pendente. Preserva as fichas e histórico existentes.
 db.prepare(
  "UPDATE prospect_crm SET lead_status='oferta_aceite',updated_at=datetime('now') "+
  "WHERE lead_status='interessado' AND user_id IN ("+
  "SELECT user_id FROM prospect_cta_followup_sends "+
  "WHERE conversion_service='duit_design_offer' AND converted_at IS NOT NULL)"
 ).run();
 db.prepare(
  "UPDATE prospect_cta_followups SET stage='adesao_pendente',updated_at=datetime('now') "+
  "WHERE stage='em_conversa' AND user_id IN ("+
  "SELECT user_id FROM prospect_cta_followup_sends "+
  "WHERE conversion_service='duit_design_offer' AND converted_at IS NOT NULL)"
 ).run();
}
const rowSQL=[
 "SELECT u.id,u.name,u.company,u.email,u.phone,c.sector,c.location,c.lead_status,",
 "c.outreach_response,c.outreach_response_reason,c.outreach_question,c.cta_click_count,c.cta_first_clicked_at,c.cta_last_clicked_at,",
 "c.cta_target_url,c.proposal_view_count,c.email_open_count,c.email_sent_at,c.resend_status,",
 "COALESCE(f.stage,'por_analisar') stage,COALESCE(f.notes,'') followup_notes,f.next_contact_at,",
 "f.last_followup_at,f.last_subject,f.last_send_status,f.last_error,",
 "EXISTS(SELECT 1 FROM prospect_cta_followup_sends sent WHERE sent.user_id=u.id AND sent.converted_at IS NOT NULL AND sent.conversion_service='duit_design_offer') offer_accepted,",
 "EXISTS(SELECT 1 FROM prospect_cta_followup_sends sent WHERE sent.user_id=u.id AND sent.converted_at IS NOT NULL AND COALESCE(sent.conversion_service,'')<>'duit_design_offer') converted_to_lead,",
 "(SELECT sent.conversion_service FROM prospect_cta_followup_sends sent WHERE sent.user_id=u.id AND sent.converted_at IS NOT NULL ORDER BY sent.id DESC LIMIT 1) requested_service,",
 "EXISTS(SELECT 1 FROM email_unsubscribes x WHERE lower(trim(x.email))=lower(trim(u.email))) unsubscribed,",
 "EXISTS(SELECT 1 FROM deleted_prospects d WHERE lower(trim(d.email))=lower(trim(u.email))",
 "OR (COALESCE(trim(d.company),'')<>'' AND lower(trim(d.company))=lower(trim(u.company)))) do_not_contact,",
 "EXISTS(SELECT 1 FROM landing_page_leads ll WHERE ll.user_id=u.id) submitted_lead",
 "FROM users u JOIN prospect_crm c ON c.user_id=u.id",
 "LEFT JOIN prospect_cta_followups f ON f.user_id=u.id",
 "WHERE u.is_prospect=1 AND COALESCE(c.cta_click_count,0)>0"
].join(' ');
function reason(r){
 if(r.offer_accepted||r.stage==='adesao_pendente'||r.lead_status==='oferta_aceite')return 'Adesão aceite — aguarda formalização';
 if(r.converted_to_lead)return 'Pedido recebido — já é Lead';
 if(r.unsubscribed)return 'Cancelou as comunicações';
 if(r.do_not_contact)return 'Não contactar';
 if(!emailOK(r.email))return 'Email inválido';
 if(r.submitted_lead)return 'Já enviou um formulário';
 if(String(r.outreach_response||'').trim()||String(r.outreach_question||'').trim())return 'Já respondeu à abordagem';
 if(r.lead_status==='sem_interesse'||r.stage==='sem_interesse')return 'Sem interesse';
 if(['em_conversa','proposta','fechado'].includes(r.stage)||['respondeu','interessado','proposta'].includes(r.lead_status))return 'Já em acompanhamento individual';
 if(BLOCKED.has(String(r.resend_status||'').toLowerCase()))return 'Envio bloqueado pelo fornecedor';
 if(r.last_followup_at)return 'Já recebeu seguimento CTA';
 return '';
}
function list(){
 const rows=db.prepare(rowSQL+' ORDER BY COALESCE(c.proposal_view_count,0) DESC,COALESCE(c.cta_click_count,0) DESC,c.cta_last_clicked_at DESC,u.id DESC').all().map(row=>({
  ...row,
  offer_accepted:Boolean(row.offer_accepted),
  converted_to_lead:!Boolean(row.offer_accepted) &&
   Boolean(row.converted_to_lead||String(row.outreach_response||'').trim()||String(row.outreach_question||'').trim()),
  blocked_reason:reason(row),eligible:!reason(row)
 }));
 return {count:rows.length,offers_accepted:rows.filter(x=>x.offer_accepted).length,
  converted:rows.filter(x=>x.converted_to_lead).length,
  eligible:rows.filter(x=>x.eligible).length,
  excluded:rows.filter(x=>!x.eligible).length,rows};
}
function limits(){
 const followups=Number(db.prepare("SELECT COUNT(*) n FROM prospect_cta_followup_sends WHERE status='sent' AND date(sent_at)=date('now')").get().n||0);
 const monthly=Number(db.prepare("SELECT COUNT(*) n FROM prospect_cta_followup_sends WHERE status='sent' AND strftime('%Y-%m',sent_at)=strftime('%Y-%m','now')").get().n||0);
 const dailyExisting=Number(db.prepare("SELECT COUNT(*) n FROM prospect_crm WHERE email_sent_at IS NOT NULL AND date(email_sent_at)=date('now')").get().n||0);
 const monthlyExisting=Number(db.prepare("SELECT COUNT(*) n FROM prospect_crm WHERE email_sent_at IS NOT NULL AND strftime('%Y-%m',email_sent_at)=strftime('%Y-%m','now')").get().n||0);
 return {sent_today:followups,daily_cap:BATCH_DAILY_CAP,
  daily_remaining:Math.max(0,Math.min(BATCH_DAILY_CAP-followups,100-dailyExisting-followups)),
  monthly_remaining:Math.max(0,3000-monthlyExisting-monthly)};
}
const DEFAULT_SUBJECT='DUIT Design — o seu designer por um valor mensal';
const DEFAULT_BODY='Olá,\n\nSou o Nuno, da DUIT.\n\nPartilhei recentemente a proposta DUIT Design: ter um designer para acompanhar os materiais gráficos da sua empresa, por um único valor mensal, sem pedir orçamentos a cada trabalho incluído.\n\nGostaria de deixar-lhe acesso direto à oferta de adesão: 30% de desconto no primeiro mês. Pode consultar o valor, o compromisso mínimo e todas as condições no botão abaixo.\n\nSe fizer sentido para a {empresa}, confirme o interesse na página. Se tiver alguma dúvida, pode responder diretamente a este email.\n\nCumprimentos,\nNuno · DUIT';
function campaign(body){
 const subject=clean(body?.subject,180),message=clean(body?.body,5000);
 if(subject.length<5||message.length<35)throw Object.assign(Error('Indique um assunto e uma mensagem de seguimento.'),{http:400});
 if(/[\r\n]/.test(subject))throw Object.assign(Error('O assunto não pode conter quebras de linha.'),{http:400});
 return {subject,body:message,hash:crypto.createHash('sha256').update(subject+'\n'+message).digest('hex')};
}
function compose(c,r,offerUrl=''){
 const subject=personalized(c.subject,r);
 const text=personalized(c.body,r);
 const body=text+(offerUrl?'\n\nVer oferta DUIT Design e confirmar interesse: '+offerUrl:'');
 const mailto='mailto:info@duit.pt?subject='+encodeURIComponent('Dúvidas sobre DUIT Design — '+(r.company||r.name||'Empresa'))+
   '&body='+encodeURIComponent('Olá Nuno,\n\nGostaria de esclarecer uma dúvida sobre a oferta DUIT Design: ');

 const html='<!doctype html><html lang="pt"><body style="margin:0;padding:24px;background:#f7f8f8;color:#233338;font-family:Arial,sans-serif">'+
 '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">'+
 '<table role="presentation" width="580" style="max-width:580px;width:100%;background:#fff;border-radius:14px;overflow:hidden">'+
 '<tr><td style="padding:24px 30px;border-top:5px solid #ffd200"><div style="font-size:23px;font-weight:800">DUIT<span style="color:#16b3b1">.</span></div></td></tr>'+
 '<tr><td style="padding:0 30px 16px;line-height:1.75;font-size:15px;white-space:pre-line">'+escapeHtml(personalized(c.body,r))+'</td></tr>'+
 '<tr><td align="center" style="padding:3px 30px 28px">'+
 (offerUrl?'<a href="'+escapeHtml(offerUrl)+'" style="display:block;background:#ffd200;color:#111;border-radius:5px;padding:20px 14px;font-size:17px;font-weight:900;text-decoration:none">VER A OFERTA E CONFIRMAR INTERESSE →</a>':
 '<div style="display:block;background:#ffd200;color:#111;border-radius:5px;padding:20px 14px;font-size:17px;font-weight:900">VER A OFERTA E CONFIRMAR INTERESSE →</div>')+
 '<div style="font-size:12px;color:#777;margin-top:10px">30% de desconto no primeiro mês. Consulte as condições antes de confirmar.</div>'+
 '<div style="margin-top:17px;font-size:12px"><a href="'+escapeHtml(mailto)+'" style="color:#33474a;text-decoration:underline">Tenho uma dúvida sobre a oferta</a></div>'+
 '</td></tr>'+
 '<tr><td style="padding:20px 30px;border-top:1px solid #edf1f1;font-size:12px;color:#7c898c">DUIT · Design com método</td></tr>'+
 '</table></td></tr></table></body></html>';
 return {subject,body,html};
}
const SERVICES={
 design:'Design e identidade visual',
 grafico:'Materiais gráficos e peças de comunicação',
 redes:'Redes sociais e conteúdos',
 site:'Website ou Landing Page',
 outro:'Ainda não sei — preciso de orientação'
};
const PORTAL_URL=(process.env.PORTAL_URL||'https://cliente.duit.pt').replace(/\/+$/,'');
const validToken=s=>/^[a-f0-9]{48}$/.test(String(s||''));
function conversionRow(token){
 if(!validToken(token))return null;
 return db.prepare(
 "SELECT f.id send_id,f.user_id,f.converted_at,u.name,u.company,u.email,"+
 "c.outreach_question,c.outreach_response,c.lead_status "+
 "FROM prospect_cta_followup_sends f "+
 "JOIN users u ON u.id=f.user_id "+
 "JOIN prospect_crm c ON c.user_id=f.user_id "+
 "WHERE f.conversion_token=? AND f.status='sent' AND u.is_prospect=1 LIMIT 1"
 ).get(token);
}
module.exports=function registerCtaInterest(app){
 installSchema();
 // Consultar uma ligação não cria Lead: scanners de email também podem abri-la.
 app.get('/api/public/cta-interest/:token', (req,res)=>{
  res.set('Cache-Control','no-store');
  const p=conversionRow(req.params.token);
  if(!p||p.lead_status==='sem_interesse')return res.status(404).json({error:'Ligação indisponível.'});
  res.json({ok:true,company:p.company||p.name||'a sua empresa',
   already_submitted:Boolean(p.converted_at||p.outreach_question||p.outreach_response),
   services:SERVICES});
 });
 // Apenas o clique explícito em "Pedir contacto" cria um Lead.
 app.post('/api/public/cta-interest/:token/request', (req,res)=>{
  res.set('Cache-Control','no-store');
  const service=clean(req.body?.service,20);
  const message=clean(req.body?.message,1000);
  if(req.body?.want_contact!==true||!Object.prototype.hasOwnProperty.call(SERVICES,service))
   return res.status(400).json({error:'Escolha o serviço e confirme que pretende ser contactado.'});
  if(String(req.body?.message||'').trim().length>1000)
   return res.status(400).json({error:'A mensagem deve ter no máximo 1000 caracteres.'});
  const p=conversionRow(req.params.token);
  if(!p||p.lead_status==='sem_interesse')return res.status(404).json({error:'Ligação indisponível.'});
  if(p.converted_at||p.outreach_question||p.outreach_response)
   return res.json({ok:true,already_submitted:true});
  const description='Pedido de contacto através de Interesse CTA · '+SERVICES[service]+
   (message?' · '+message:'');
  try{
   const converted=db.transaction(()=>{
    const result=db.prepare(
     "UPDATE prospect_cta_followup_sends SET converted_at=datetime('now'),"+
     "conversion_service=?,conversion_message=?,updated_at=datetime('now') "+
     "WHERE id=? AND converted_at IS NULL AND status='sent'"
    ).run(service,message||null,p.send_id);
    if(!result.changes)return false;
    const updated=db.prepare(
     "UPDATE prospect_crm SET outreach_question=?,outreach_question_at=COALESCE(outreach_question_at,datetime('now')),"+
     "lead_status=CASE WHEN lead_status IN ('interessado','proposta') THEN lead_status ELSE 'respondeu' END,"+
     "updated_at=datetime('now') WHERE user_id=? AND COALESCE(lead_status,'')<>'sem_interesse'"
    ).run(description,p.user_id);
    if(!updated.changes)throw new Error('Prospect indisponível');
    db.prepare(
     "INSERT INTO prospect_cta_followups(user_id,stage,notes,next_contact_at) VALUES (?,'em_conversa','',date('now')) "+
     "ON CONFLICT(user_id) DO UPDATE SET stage='em_conversa',next_contact_at=date('now'),updated_at=datetime('now')"
    ).run(p.user_id);
    db.prepare(
     "INSERT OR IGNORE INTO crm_lead_state(user_id,status) VALUES (?,'novo')"
    ).run(p.user_id);
    return true;
   })();
   res.json({ok:true,already_submitted:!converted});
  }catch(e){
   console.error('[cta-interest] conversion:',e.code||'',e.message);
   res.status(500).json({error:'Não foi possível registar o pedido. Tente novamente.'});
  }
 });
 app.get('/api/crm/cta-interest',requireAdmin,(_req,res)=>{
  try{
   const draft=db.prepare('SELECT subject,body,updated_at FROM prospect_cta_campaign_draft WHERE id=1').get()||
    {subject:DEFAULT_SUBJECT,body:DEFAULT_BODY,updated_at:null};
   res.json({...list(),send_limit:limits(),draft});
  }
  catch(e){console.error('[cta-interest] list:',e.message);res.status(500).json({error:'Não foi possível carregar o grupo de CTA.'});}
 });
 app.put('/api/crm/cta-interest/draft',requireAdmin,(req,res)=>{
  try{
   const c=campaign(req.body);
   db.prepare("INSERT INTO prospect_cta_campaign_draft(id,subject,body) VALUES (1,?,?)"+
    " ON CONFLICT(id) DO UPDATE SET subject=excluded.subject,body=excluded.body,updated_at=datetime('now')")
    .run(c.subject,c.body);
   res.json({ok:true});
  }catch(e){res.status(e.http||500).json({error:e.message});}
 });
 app.patch('/api/crm/cta-interest/:id',requireAdmin,(req,res)=>{
  try{
   const id=Number(req.params.id),stage=clean(req.body?.stage,30),notes=clean(req.body?.notes,1600);
   const next=clean(req.body?.next_contact_at,10);
   if(!Number.isSafeInteger(id)||id<1||!STAGES.has(stage)||(next&&!/^\d{4}-\d{2}-\d{2}$/.test(next)))
    return res.status(400).json({error:'Estado ou data inválidos.'});
   const existing=db.prepare(rowSQL+' AND u.id=?').get(id);
   if(!existing)return res.status(404).json({error:'Contacto CTA não encontrado.'});
   if(stage==='adesao_pendente'&&!existing.offer_accepted)
    return res.status(409).json({error:'A adesão pendente só pode resultar da aceitação na página final.'});
   db.prepare("INSERT INTO prospect_cta_followups(user_id,stage,notes,next_contact_at) VALUES (?,?,?,?) "+
    "ON CONFLICT(user_id) DO UPDATE SET stage=excluded.stage,notes=excluded.notes,next_contact_at=excluded.next_contact_at,updated_at=datetime('now')")
    .run(id,stage,notes,next||null);
   res.json({ok:true,id,stage,notes,next_contact_at:next||null});
  }catch(e){res.status(500).json({error:'Não foi possível guardar o acompanhamento.'});}
 });
 app.post('/api/crm/cta-interest/preview',requireAdmin,(req,res)=>{
  try{
   const c=campaign(req.body),ids=[...new Set((Array.isArray(req.body?.ids)?req.body.ids:[]).map(Number))].filter(Number.isSafeInteger);
   if(ids.length>100)throw Object.assign(Error('Selecione no máximo 100 contactos.'),{http:400});
   const selected=list().rows.filter(r=>ids.includes(r.id)),ready=selected.filter(r=>r.eligible),blocked=selected.filter(r=>!r.eligible);
   res.json({count:selected.length,ready_count:ready.length,
    ready:ready.map(r=>({id:r.id,company:r.company,email:r.email,subject:personalized(c.subject,r)})),
    blocked:blocked.map(r=>({id:r.id,company:r.company,reason:r.blocked_reason})),limit:limits(),
    example:ready.length?compose(c,ready[0]):null});
  }catch(e){res.status(e.http||400).json({error:e.message});}
 });
 app.post('/api/crm/cta-interest/send-one',requireAdmin,async(req,res)=>{
  try{
   if(req.body?.confirm!=='ENVIAR'||req.body?.legal_basis_confirmed!==true)
    return res.status(400).json({error:'Confirme expressamente o envio e a base legal de contacto.'});
   const id=Number(req.body?.id);
   if(!Number.isSafeInteger(id)||id<1)return res.status(400).json({error:'Contacto inválido.'});
   const c=campaign(req.body),p=db.prepare(rowSQL+' AND u.id=?').get(id);
   if(!p)return res.status(404).json({error:'Contacto CTA não encontrado.'});
   const blocked=reason(p);
   if(blocked)return res.status(409).json({error:'Envio bloqueado: '+blocked});
   const remaining=limits();
   if(remaining.daily_remaining<1||remaining.monthly_remaining<1)
    return res.status(429).json({error:'Limite de envio atingido. Retome noutro dia.'});
   const existing=db.prepare("SELECT status FROM prospect_cta_followup_sends WHERE user_id=? AND campaign_hash=?").get(id,c.hash);
   if(existing&&existing.status!=='failed')return res.status(409).json({error:'Este email já foi enviado ou está em curso para esta empresa.'});
   // Ligação exclusiva para a página FINAL, nunca para a LP de apresentação.
   // Só a aceitação expressa das condições cria um Lead.
   const offerToken=crypto.randomBytes(24).toString('hex');
   if(existing){
    db.prepare("UPDATE prospect_cta_followup_sends SET status='sending',error=NULL,conversion_token=?,updated_at=datetime('now') WHERE user_id=? AND campaign_hash=?")
     .run(offerToken,id,c.hash);
   }else{
    db.prepare("INSERT INTO prospect_cta_followup_sends(user_id,campaign_hash,subject,status,conversion_token) VALUES (?,?,?,'sending',?)")
     .run(id,c.hash,personalized(c.subject,p),offerToken);
   }
   const offerUrl=(process.env.PORTAL_URL||'https://cliente.duit.pt').replace(/\/+$/,'')+
    '/duit-design-interesse.html?token='+encodeURIComponent(offerToken);
   const final=compose(c,p,offerUrl);
   let delivery;
   try{delivery=await deliver(db,{to:p.email,subject:final.subject,body:final.body,html:final.html,
     user_id:p.id,kind:'prospect_cta_followup',force:false});}
   catch(e){delivery={sent:false,error:e.message,status:'failed'};}
   if(!delivery?.sent){
    const err=clean(delivery?.error||delivery?.status||'Não confirmado pelo fornecedor.',350);
    db.prepare("UPDATE prospect_cta_followup_sends SET status='failed',error=?,updated_at=datetime('now') WHERE user_id=? AND campaign_hash=?").run(err,id,c.hash);
    return res.status(502).json({error:'Email não enviado: '+err});
   }
   db.transaction(()=>{
    db.prepare("UPDATE prospect_cta_followup_sends SET status='sent',resend_id=?,sent_at=datetime('now'),updated_at=datetime('now') WHERE user_id=? AND campaign_hash=?")
     .run(delivery.id||null,id,c.hash);
    db.prepare("INSERT INTO prospect_cta_followups(user_id,stage,last_followup_at,last_campaign_hash,last_subject,last_send_status,last_resend_id,next_contact_at) "+
     "VALUES (?,'aguardar',datetime('now'),?,?,?,?,date('now','+7 days')) "+
     "ON CONFLICT(user_id) DO UPDATE SET stage=CASE WHEN stage IN ('por_analisar','prioritario','contactar') THEN 'aguardar' ELSE stage END,"+
     "last_followup_at=datetime('now'),last_campaign_hash=excluded.last_campaign_hash,"+
     "last_subject=excluded.last_subject,last_send_status=excluded.last_send_status,last_resend_id=excluded.last_resend_id,"+
     "next_contact_at=COALESCE(prospect_cta_followups.next_contact_at,date('now','+7 days')),updated_at=datetime('now')")
     .run(id,c.hash,final.subject,delivery.status||'sent',delivery.id||null);
   })();
   res.json({ok:true,id,status:delivery.status||'sent',sent_at:new Date().toISOString(),limit:limits()});
  }catch(e){console.error('[cta-interest] send-one:',e.code||'',e.message);
   res.status(e.http||500).json({error:e.http?e.message:'Falha no envio. Confirme o histórico antes de repetir.'});}
 });
};
