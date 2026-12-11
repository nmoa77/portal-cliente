'use strict';
// A conversão exige uma resposta recebida e confirmada pelo administrador.
// Cliques e aberturas NUNCA criam Leads automaticamente.
const db=require('./db');
const {requireAdmin}=require('./auth');

module.exports=function(app){
 app.post('/api/crm/cta-interest/:id/register-reply',requireAdmin,(req,res)=>{
  const id=Number(req.params.id);
  const service=String(req.body?.service||'').trim().slice(0,80);
  const reply=String(req.body?.reply||'').trim().slice(0,1600);
  if(!Number.isSafeInteger(id)||id<1||service.length<2||reply.length<10||
     req.body?.real_reply_confirmed!==true)
   return res.status(400).json({error:'Indique a área, a resposta realmente recebida e confirme o registo.'});
  try{
   const row=db.prepare(
    "SELECT c.user_id,c.lead_status,c.outreach_response,c.outreach_question,u.is_prospect "+
    "FROM prospect_crm c JOIN users u ON u.id=c.user_id "+
    "WHERE c.user_id=? AND COALESCE(c.cta_click_count,0)>0"
   ).get(id);
   if(!row||!row.is_prospect)return res.status(404).json({error:'Contacto CTA não encontrado.'});
   if(row.lead_status==='sem_interesse')return res.status(409).json({error:'Contacto marcado sem interesse.'});
   if(String(row.outreach_response||'').trim()||String(row.outreach_question||'').trim())
    return res.status(409).json({error:'Este contacto já respondeu ou está na área Leads.'});
   const result=db.transaction(()=>{
    const update=db.prepare(
     "UPDATE prospect_crm SET outreach_response='interessado',outreach_response_reason=?,"+
     "outreach_responded_at=datetime('now'),lead_status='respondeu',updated_at=datetime('now') "+
     "WHERE user_id=? AND COALESCE(outreach_response,'')='' AND COALESCE(outreach_question,'')=''"
    ).run('Resposta ao seguimento CTA · '+service+' · '+reply,id);
    if(!update.changes)return false;
    db.prepare(
     "INSERT INTO prospect_cta_followups(user_id,stage,notes,next_contact_at) VALUES (?,'em_conversa',?,date('now')) "+
     "ON CONFLICT(user_id) DO UPDATE SET stage='em_conversa',notes=excluded.notes,"+
     "next_contact_at=excluded.next_contact_at,updated_at=datetime('now')"
    ).run(id,reply);
    db.exec("CREATE TABLE IF NOT EXISTS crm_lead_state(user_id INTEGER PRIMARY KEY,"+
     "status TEXT NOT NULL DEFAULT 'novo',read_at TEXT,updated_at TEXT DEFAULT(datetime('now')))");
    db.prepare("INSERT OR IGNORE INTO crm_lead_state(user_id,status) VALUES (?,'novo')").run(id);
    return true;
   })();
   if(!result)return res.status(409).json({error:'Contacto já registado.'});
   res.json({ok:true,id,lead_created:true});
  }catch(e){
   console.error('[cta-interest] registar resposta:',e.code||'',e.message);
   res.status(500).json({error:'Não foi possível registar a resposta.'});
  }
 });
};
