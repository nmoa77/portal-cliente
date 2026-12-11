'use strict';
/* DUIT Design: acesso à página FINAL para contactos que já clicaram no CTA inicial.
 * Nunca cria um lead por abertura de email ou visita à página.
 * Só a confirmação explícita da oferta faz avançar o contacto para Leads.
 */
const db=require('./db');
const {deliver}=require('./email');

const OFFER_VERSION='duit-design-30-first-month-2-months-v1';
const OFFER_TERMS='Aceito a oferta de 30% de desconto no primeiro mês (84 € + IVA), com compromisso mínimo de dois meses de serviço após a adesão. O segundo mês e os seguintes têm o valor de 120 €/mês + IVA.';
const validToken=t=>/^[a-f0-9]{48}$/.test(String(t||''));

function getOffer(token){
 if(!validToken(token))return null;
 return db.prepare(
  "SELECT s.id send_id,s.user_id,s.converted_at,s.conversion_service,s.conversion_message,"+
  "u.name,u.company,u.email,u.phone,u.is_active,u.is_prospect,"+
  "c.lead_status,c.outreach_response,c.outreach_question,c.priority,"+
  "p.id landing_page_id "+
  "FROM prospect_cta_followup_sends s "+
  "JOIN users u ON u.id=s.user_id "+
  "JOIN prospect_crm c ON c.user_id=u.id "+
  "JOIN landing_pages p ON p.slug='duit-design' AND p.is_active=1 "+
  "WHERE s.conversion_token=? AND s.status='sent' AND u.is_active=1 AND u.is_prospect=1 LIMIT 1"
 ).get(token)||null;
}

function status(token){
 const p=getOffer(token);
 if(!p||p.lead_status==='sem_interesse')return null;
 return {confirmed:Boolean(p.converted_at),offerAccepted:Boolean(p.converted_at),
  offerVersion:p.converted_at?OFFER_VERSION:null};
}

async function notify(p){
 const adminUrl=(process.env.PORTAL_URL||'https://cliente.duit.pt').replace(/\/+$/,'')+'/admin.html';
 const subject='Interesse confirmado — DUIT Design · '+String(p.company||p.name||'').replace(/[\r\n]/g,' ');
 const body=[
  'O contacto confirmou interesse diretamente na página final DUIT Design, após o email de seguimento CTA.',
  '',
  'Oferta aceite: 84 € + IVA no primeiro mês, compromisso mínimo de dois meses e 120 €/mês + IVA a partir do segundo mês.',
  '',
  'Nome: '+(p.name||'—'),
  'Empresa: '+(p.company||'—'),
  'Email: '+(p.email||'—'),
  'Telefone: '+(p.phone||'—'),
  '',
  'Passou para Leads. Contactar para formalizar; não foi criada subscrição nem efetuado pagamento.',
  'Abrir backoffice: '+adminUrl
 ].join('\n');
 try{await deliver(db,{to:'info@duit.pt',subject,body,kind:'duit_design_cta_interest_confirmed',force:true});}
 catch(e){console.warn('[cta-final-offer] email interno:',e.message);}
}

function confirm(token,body){
 if(body?.confirm!==true)return {http:400,error:'Confirme o seu interesse.'};
 if(body?.acceptCommitment!==true||body?.offerVersion!==OFFER_VERSION)
  return {http:400,error:'Aceite as condições da oferta e o compromisso mínimo de dois meses.'};
 try{
  const result=db.transaction(()=>{
   const p=getOffer(token);
   if(!p||p.lead_status==='sem_interesse')return {http:404,error:'Ligação indisponível.'};
   if(p.converted_at)return {http:200,ok:true,confirmed:true,offerAccepted:true,changed:false};
   // Um contacto que já avançou por outra via não pode criar outro lead artificial.
   if(p.outreach_response||p.outreach_question||
      db.prepare('SELECT 1 FROM landing_page_leads WHERE user_id=? LIMIT 1').get(p.user_id))
    return {http:409,error:'Este contacto já foi recebido pela DUIT. Entraremos em contacto consigo.'};
   const upd=db.prepare(
    "UPDATE prospect_cta_followup_sends SET converted_at=datetime('now'),"+
    "conversion_service='duit_design_offer',conversion_message=?,updated_at=datetime('now') "+
    "WHERE id=? AND status='sent' AND converted_at IS NULL"
   ).run(OFFER_TERMS,p.send_id);
   if(!upd.changes)return {http:409,error:'Esta oferta já foi confirmada.'};
   const msg='Confirmação direta da oferta DUIT Design através do seguimento CTA. '+OFFER_TERMS;
   db.prepare(
    "INSERT INTO landing_page_leads(landing_page_id,name,company,email,phone,utm_source,utm_medium,"+
    "utm_campaign,user_id,source_type,source_prospect_user_id,message,plan,tracking_token,"+
    "continued_at,design_offer_accepted_at,design_offer_version,design_offer_terms) "+
    "VALUES (?,?,?,?,?,'email','cta_followup','duit_design_cta_final',?,"+
    "'cta_offer_followup',?,?,?,?,datetime('now'),datetime('now'),?,?)"
   ).run(p.landing_page_id,p.name||p.company||'Contacto',p.company||'',
    p.email,p.phone||'',p.user_id,p.user_id,msg,'DUIT Design',token,OFFER_VERSION,OFFER_TERMS);
   const note='['+db.prepare("SELECT strftime('%d/%m/%Y %H:%M','now','localtime') d").get().d+
    '] DUIT Design · Oferta final confirmada pelo contacto após o CTA. '+
    '84 € + IVA no primeiro mês, 120 €/mês + IVA seguintes; compromisso mínimo dois meses. '+
    'Contactar para formalizar. Sem pagamento ou adesão automática.';
   db.prepare(
    "UPDATE prospect_crm SET lead_status='interessado',priority='atacar',"+
    "notes=CASE WHEN notes IS NULL OR notes='' THEN ? ELSE notes||char(10)||? END,"+
    "updated_at=datetime('now') WHERE user_id=?"
   ).run(note,note,p.user_id);
   db.prepare(
    "INSERT INTO prospect_cta_followups(user_id,stage,notes,next_contact_at) "+
    "VALUES (?,'em_conversa','Oferta DUIT Design confirmada',date('now')) "+
    "ON CONFLICT(user_id) DO UPDATE SET stage='em_conversa',next_contact_at=date('now'),updated_at=datetime('now')"
   ).run(p.user_id);
   db.prepare("INSERT OR IGNORE INTO crm_lead_state(user_id,status) VALUES (?,'novo')").run(p.user_id);
   db.prepare(
    "INSERT INTO landing_page_events(landing_page_id,event,utm_source,utm_medium,utm_campaign) "+
    "VALUES (?,'design_interest_confirmed','email','cta_followup','duit_design_cta_final')"
   ).run(p.landing_page_id);
   return {http:200,ok:true,confirmed:true,offerAccepted:true,changed:true,contact:p};
  })();
  if(result.changed)Promise.resolve().then(()=>notify(result.contact)).catch(e=>console.warn('[cta-final-offer] aviso:',e.message));
  return result;
 }catch(e){
  console.error('[cta-final-offer] confirmar:',e.code||'',e.message);
  return {http:500,error:'Não foi possível confirmar o interesse. Tente novamente.'};
 }
}

module.exports={getOffer,status,confirm,OFFER_VERSION,OFFER_TERMS};
