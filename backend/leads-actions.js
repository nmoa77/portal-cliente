const db=require('./db');
const {requireAdmin}=require('./auth');

// A lista e o contador usam exatamente a mesma definição de lead.
const leadRowsSql=`
      SELECT u.id user_id,u.name,u.company,u.email,u.phone,u.prospect_portal_active,u.prospect_portal_activated_at,
             lp.title landing_page,lp.slug landing_page_slug,ll.id landing_lead_id,
             rr.status lp_resend_status,rr.sent_at lp_resend_sent_at,rr.opened_at lp_resend_opened_at,rr.clicked_at lp_resend_clicked_at,
             ll.created_at lead_at,ll.utm_source,ll.utm_medium,ll.utm_campaign,ll.source_type,ll.message lead_message,ll.plan lead_plan,
             di.design_requested_at,di.design_confirmed_at,di.design_offer_accepted_at,
             ll.design_email_status,ll.design_email_sent_at,ll.design_email_opened_at,ll.design_email_clicked_at,
             CASE WHEN ll.design_email_tracking_token IS NOT NULL THEN 1 ELSE 0 END design_email_tracking_available,
             c.recommended_plan,c.monthly_value,c.notes,c.landing_page_id,
             c.email_first_sent_at,c.email_sent_at,c.email_first_opened_at,c.email_last_opened_at,
             COALESCE(c.email_open_count,0) email_open_count,
             c.proposal_first_viewed_at,c.proposal_last_viewed_at,COALESCE(c.proposal_view_count,0) proposal_view_count,
             c.outreach_response,c.outreach_response_reason,c.outreach_responded_at,c.outreach_question,c.outreach_question_at,
             (SELECT f.conversion_service FROM prospect_cta_followup_sends f WHERE f.user_id=u.id AND f.converted_at IS NOT NULL ORDER BY f.id DESC LIMIT 1) cta_conversion_service,
             (SELECT MAX(f.converted_at) FROM prospect_cta_followup_sends f WHERE f.user_id=u.id) cta_converted_at,
             COALESCE(ls.status,'novo') lead_state,ls.read_at,
             COALESCE(lc.stage,'novo') contact_stage,lc.next_contact_at,
             (SELECT COUNT(*) FROM crm_lead_messages lm WHERE lm.user_id=u.id AND lm.kind='email') contact_messages,
             (SELECT COUNT(*) FROM crm_lead_messages lm WHERE lm.user_id=u.id AND lm.kind='email' AND lm.state='accepted') contact_sent_count,
             cm.id contact_last_id,cm.state contact_last_state,cm.provider_event contact_last_event,cm.created_at contact_last_at,cm.checked_at contact_last_checked_at,
             (SELECT COUNT(*) FROM prospect_portal_messages pm WHERE pm.user_id=u.id AND pm.sender='prospect' AND pm.read_by_admin_at IS NULL) unread_messages,
             CASE WHEN ll.id IS NOT NULL THEN 'formulario'
                  WHEN c.outreach_response_reason LIKE 'Resposta ao seguimento CTA%' THEN 'resposta_cta'
                  WHEN EXISTS (SELECT 1 FROM prospect_cta_followup_sends f WHERE f.user_id=u.id AND f.converted_at IS NOT NULL AND COALESCE(f.conversion_service,'')<>'duit_design_offer') THEN 'pedido_cta'
                  WHEN COALESCE(c.outreach_question,'')<>'' THEN 'mensagem'
                  WHEN COALESCE(c.outreach_response,'')<>'' THEN 'resposta'
                  ELSE 'contacto' END lead_type
      FROM users u
      LEFT JOIN prospect_crm c ON c.user_id=u.id
      LEFT JOIN landing_page_leads ll ON ll.id=(SELECT x.id FROM landing_page_leads x JOIN landing_pages xp ON xp.id=x.landing_page_id WHERE x.user_id=u.id AND COALESCE(xp.slug,'')<>'duit-start' AND COALESCE(x.source_type,'')<>'cta_offer_followup' ORDER BY datetime(x.created_at) DESC,x.id DESC LIMIT 1)
      LEFT JOIN landing_pages lp ON lp.id=COALESCE(ll.landing_page_id,c.landing_page_id)
      LEFT JOIN (
        SELECT dl.user_id,MAX(dl.created_at) design_requested_at,MAX(dl.continued_at) design_confirmed_at,MAX(dl.design_offer_accepted_at) design_offer_accepted_at
        FROM landing_page_leads dl
        JOIN landing_pages dp ON dp.id=dl.landing_page_id
        WHERE dp.slug='duit-design' AND dl.user_id IS NOT NULL
        GROUP BY dl.user_id
      ) di ON di.user_id=u.id
      LEFT JOIN crm_lead_email_resends rr ON rr.id=(SELECT r.id FROM crm_lead_email_resends r WHERE r.lead_id=ll.id ORDER BY r.id DESC LIMIT 1)
      LEFT JOIN crm_lead_state ls ON ls.user_id=u.id
      LEFT JOIN crm_lead_contact lc ON lc.user_id=u.id
      LEFT JOIN crm_lead_messages cm ON cm.rowid=(SELECT m.rowid FROM crm_lead_messages m WHERE m.user_id=u.id AND m.kind='email' ORDER BY m.created_at DESC,m.rowid DESC LIMIT 1)
      WHERE (
        ll.id IS NOT NULL
        OR (u.role='client' AND u.is_prospect=1 AND c.outreach_response_reason LIKE 'Resposta ao seguimento CTA%')
        OR (
          u.role='client' AND u.is_prospect=1
          AND (COALESCE(c.outreach_question,'')<>'' OR COALESCE(c.outreach_response,'')<>'')
          AND COALESCE(lp.slug,'')<>'duit-start'
        )
      )
`;
const leadOrder=`
      ORDER BY MAX(COALESCE(datetime(di.design_confirmed_at),''),COALESCE(datetime(COALESCE(ll.created_at,c.outreach_question_at,c.outreach_responded_at,c.updated_at)),'')) DESC,u.id DESC
`;
function countUnreadLeads(){
  return db.prepare("SELECT COUNT(DISTINCT user_id) c FROM ("+leadRowsSql+") WHERE lead_state='novo'").get().c;
}

module.exports=function(app){
  db.exec(`CREATE TABLE IF NOT EXISTS crm_lead_state(
    user_id INTEGER PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'novo',
    read_at TEXT,
    updated_at TEXT DEFAULT(datetime('now'))
  )`);


  db.exec("CREATE TABLE IF NOT EXISTS crm_lead_email_resends(id INTEGER PRIMARY KEY,lead_id INTEGER NOT NULL,token TEXT NOT NULL UNIQUE,target_url TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',created_at TEXT DEFAULT(datetime('now')),sent_at TEXT,opened_at TEXT,clicked_at TEXT)");
  require('./lead-contact')(app,{db,requireAdmin,leadRowsSql,...require('./email')});
  const resendBusy=new Set();
  app.post('/api/crm/leads/:id/resend-email',requireAdmin,async(req,res)=>{
    const id=Number(req.params.id);
    if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'Lead inválido.'});
    if(resendBusy.has(id))return res.status(409).json({error:'Envio já em curso.'});
    resendBusy.add(id);
    try{
      const lead=db.prepare("SELECT l.id,l.name,l.company,l.email,p.id lp_id,p.title,p.public_key,p.is_active,p.email_subject,p.email_body,p.email_html,p.email_format FROM landing_page_leads l JOIN landing_pages p ON p.id=l.landing_page_id WHERE l.user_id=? AND p.slug<>'duit-start' ORDER BY datetime(l.created_at) DESC,l.id DESC LIMIT 1").get(id);
      if(!lead)return res.status(404).json({error:'Lead sem Landing Page de origem.'});
      if(!lead.is_active||!lead.public_key)return res.status(409).json({error:'Landing Page de origem indisponível.'});
      if(!lead.email||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(lead.email))return res.status(400).json({error:'Email do lead inválido.'});
      const blocked=db.prepare("SELECT 1 FROM prospect_crm WHERE user_id=? AND lead_status='sem_interesse'").get(id)||db.prepare("SELECT 1 FROM crm_lead_contact WHERE user_id=? AND stage='sem_interesse'").get(id);
      if(blocked)return res.status(409).json({error:'Contacto marcado como sem interesse.'});
      const deletedTable=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='deleted_prospects'").get();
      if(deletedTable&&db.prepare("SELECT 1 FROM deleted_prospects WHERE lower(trim(email))=lower(trim(?)) LIMIT 1").get(lead.email))return res.status(409).json({error:'Contacto marcado como não contactar.'});
      const portal=(process.env.PORTAL_URL||'https://cliente.duit.pt').replace(/\/+$/,'');
      const target=portal+'/'+encodeURIComponent(lead.public_key);
      const token=require('crypto').randomBytes(24).toString('hex');
      const click=portal+'/api/public/lead-email-click/'+token;
      const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
      const values={nome:lead.name||'',empresa:lead.company||lead.name||'',lp_url:target,landing_page_url:target};
      const fill=(s,html=false)=>String(s||'').replace(/\{(nome|empresa|lp_url|landing_page_url)\}/gi,(_,k)=>html?esc(values[k.toLowerCase()]):values[k.toLowerCase()]);
      const subject=fill(lead.email_subject).trim(),body=fill(lead.email_body).trim();
      const custom=lead.email_format==='html';
      let html=custom?fill(lead.email_html,true).trim():'';
      if(!subject||!(custom?html:body))return res.status(409).json({error:'Configure primeiro o modelo de email desta Landing Page.'});
      if(/\{[a-z][a-z0-9_]*\}/i.test(subject+'\n'+body+'\n'+html))return res.status(409).json({error:'O modelo da Landing Page contém campos por preencher.'});
      if(custom){
        html=html.split(target).join(click);
      }else{
        html='<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;color:#111"><img src="'+portal+'/logo-email.png" width="130" alt="DUIT"><p style="white-space:pre-wrap">'+esc(body)+'</p><p><a href="'+click+'" style="background:#ffd200;color:#111;padding:12px 20px;text-decoration:none;border-radius:8px">Ver '+esc(lead.title)+'</a></p><img src="'+portal+'/assinatura-email.png" width="320" alt="DUIT"></div>';
      }
      const pixel='<img src="'+portal+'/api/public/lead-email-open/'+token+'.gif" width="1" height="1" alt="" style="border:0">';
      html=/<\/body>/i.test(html)?html.replace(/<\/body>/i,pixel+'</body>'):html+pixel;
      db.prepare("INSERT INTO crm_lead_email_resends(lead_id,token,target_url) VALUES(?,?,?)").run(lead.id,token,target);
      const {deliver}=require('./email');
      let delivery;
      try{delivery=await deliver(db,{to:lead.email,subject,body:body||html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim(),html,user_id:id,kind:'lead_lp_resend',force:true});}
      catch(e){db.prepare("UPDATE crm_lead_email_resends SET status='failed' WHERE token=?").run(token);throw e;}
      db.prepare("UPDATE crm_lead_email_resends SET status=?,sent_at=CASE WHEN ?=1 THEN datetime('now') ELSE NULL END WHERE token=?").run(delivery?.status||(delivery?.sent?'sent':'failed'),delivery?.sent?1:0,token);
      if(!delivery?.sent)return res.status(409).json({error:delivery?.status==='suppressed'?'Envio bloqueado: contacto cancelou a receção de emails.':'Email não enviado ('+(delivery?.status||'falha')+').'});
      res.json({ok:true});
    }catch(e){console.error('[lead resend]',e);res.status(500).json({error:'Não foi possível reenviar o email.'});}
    finally{resendBusy.delete(id);}
  });
  app.get('/api/public/lead-email-open/:token.gif',(req,res)=>{
    if(req.method==='GET'&&/^[a-f0-9]{48}$/.test(req.params.token))db.prepare("UPDATE crm_lead_email_resends SET opened_at=COALESCE(opened_at,datetime('now')) WHERE token=?").run(req.params.token);
    res.set('Cache-Control','no-store').type('gif').send(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64'));
  });
  app.get('/api/public/lead-email-click/:token',(req,res)=>{
    const row=/^[a-f0-9]{48}$/.test(req.params.token)&&db.prepare('SELECT target_url FROM crm_lead_email_resends WHERE token=?').get(req.params.token);
    if(!row)return res.status(404).send('Ligação indisponível.');
    if(req.method==='GET')db.prepare("UPDATE crm_lead_email_resends SET clicked_at=COALESCE(clicked_at,datetime('now')) WHERE token=?").run(req.params.token);
    res.set('Cache-Control','no-store').redirect(302,row.target_url);
  });

  app.get('/api/crm/leads',requireAdmin,(req,res)=>{
    const rows=db.prepare(leadRowsSql+leadOrder).all();
    res.json(rows);
  });


  app.post('/api/crm/leads/:id/activate-area',requireAdmin,(req,res)=>{
    const id=Number(req.params.id),u=db.prepare("SELECT id,name,email,company,is_prospect,prospect_portal_active FROM users WHERE id=?").get(id);
    if(!u||+u.is_prospect!==1)return res.status(404).json({error:'Lead não encontrado.'});
    if(+u.prospect_portal_active===1)return res.json({ok:true,already_active:true});
    const crypto=require('crypto'),bcrypt=require('bcryptjs'),{deliver}=require('./email');
    const password=crypto.randomBytes(6).toString('base64url').slice(0,10);
    db.prepare("UPDATE users SET password_hash=?,is_active=1,prospect_portal_active=1,prospect_portal_activated_at=datetime('now') WHERE id=?").run(bcrypt.hashSync(password,10),id);
    const portal=(process.env.PORTAL_URL||'https://cliente.duit.pt').replace(/\/+$/,'');
    const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
    const body='A DUIT criou uma área reservada para acompanhar o seu contacto connosco, consultar os planos e falar diretamente com a nossa equipa.\n\nEmail: '+u.email+'\nPalavra-passe temporária: '+password;
    const html='<div style="font-family:Arial,sans-serif;color:#111;max-width:600px;margin:auto"><h2>A sua Área DUIT está pronta</h2><p>Olá '+esc(u.name||'')+',</p><p>A DUIT criou uma área reservada para acompanhar o seu contacto connosco, consultar os planos e falar diretamente com a nossa equipa.</p><div style="padding:14px;background:#faf8f1;border-radius:10px"><strong>Email:</strong> '+esc(u.email)+'<br><strong>Palavra-passe temporária:</strong> '+esc(password)+'</div><p><a href="'+portal+'/prospect.html" style="display:inline-block;background:#ffd60a;color:#111;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:9px">Aceder à sua Área DUIT →</a></p></div>';
    deliver(db,{to:u.email,subject:'A sua Área DUIT está pronta',body,html,user_id:id,kind:'prospect_portal_activation',force:true});
    res.json({ok:true});
  });

  app.post('/api/crm/leads/:id/read',requireAdmin,(req,res)=>{
    const id=Number(req.params.id);
    db.prepare(`INSERT INTO crm_lead_state(user_id,status,read_at,updated_at) VALUES(?,'lido',datetime('now'),datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET read_at=COALESCE(crm_lead_state.read_at,datetime('now')),
      status=CASE WHEN crm_lead_state.status='novo' THEN 'lido' ELSE crm_lead_state.status END,updated_at=datetime('now')`).run(id);
    res.json({ok:true});
  });

  app.delete('/api/crm/leads/:id',requireAdmin,(req,res)=>{
    const id=Number(req.params.id);
    if(!Number.isFinite(id)||id<=0)return res.status(400).json({error:'Lead inválido.'});
    const exists=db.prepare('SELECT id FROM users WHERE id=?').get(id);
    if(!exists)return res.status(404).json({error:'Lead não encontrado.'});
    const tx=db.transaction(()=>{
      db.prepare('DELETE FROM landing_page_leads WHERE user_id=?').run(id);
      db.prepare('DELETE FROM crm_lead_state WHERE user_id=?').run(id);
      db.prepare('DELETE FROM crm_lead_contact WHERE user_id=?').run(id);
      db.prepare('DELETE FROM crm_lead_messages WHERE user_id=?').run(id);
    });
    tx();
    res.json({ok:true});
  });

  app.patch('/api/crm/leads/:id',requireAdmin,(req,res)=>{
    const id=Number(req.params.id),status=String(req.body?.status||'');
    if(!['novo','lido','em_contacto','convertido'].includes(status))return res.status(400).json({error:'Estado inválido.'});
    db.prepare(`INSERT INTO crm_lead_state(user_id,status,read_at,updated_at) VALUES(?,?,CASE WHEN ?='novo' THEN NULL ELSE datetime('now') END,datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET status=excluded.status,read_at=CASE WHEN excluded.status='novo' THEN crm_lead_state.read_at ELSE COALESCE(crm_lead_state.read_at,datetime('now')) END,updated_at=datetime('now')`).run(id,status,status);
    res.json({ok:true});
  });
};
module.exports.countUnreadLeads=countUnreadLeads;
