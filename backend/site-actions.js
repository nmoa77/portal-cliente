const db=require('./db');
const crypto=require('crypto');
const bcrypt=require('bcryptjs');
const {deliver,T}=require('./email');

module.exports=function(app){
  function clean(v,max=2000){return String(v??'').trim().slice(0,max)}
  function ensureWebsitePage(){
    let p=db.prepare("SELECT id FROM landing_pages WHERE slug='site-duit' LIMIT 1").get();
    if(p)return p.id;
    const key=crypto.randomBytes(9).toString('base64url');
    const x=db.prepare(`INSERT INTO landing_pages(title,slug,public_key,eyebrow,headline,intro,price_cents,credit_cents,is_active)
      VALUES(?,?,?,?,?,?,?,?,1)`).run(
        'Site DUIT','site-duit',key,'Website DUIT','Contacto através do site','Lead recebido através de duit.pt',0,0
      );
    return Number(x.lastInsertRowid);
  }

  app.post('/api/public/site-event',(req,res)=>{
    try{
      const landingPageId=ensureWebsitePage();
      const b=req.body||{};
      const event=clean(b.event||'view',30);
      const sessionId=clean(b.session_id,80);
      const referrer=clean(b.referrer,500);
      const utmSource=clean(b.utm_source,100);
      const utmMedium=clean(b.utm_medium,100);
      const utmCampaign=clean(b.utm_campaign,150);
      db.prepare(`INSERT INTO landing_page_events(
        landing_page_id,event,session_id,referrer,utm_source,utm_medium,utm_campaign
      ) VALUES(?,?,?,?,?,?,?)`).run(
        landingPageId,event,sessionId,referrer,utmSource,utmMedium,utmCampaign
      );
      res.json({ok:true});
    }catch(e){
      console.error('[site] event:',e);
      res.status(500).json({erro:'Não foi possível registar o evento.'});
    }
  });


  // Proteção específica do formulário de Contactos (não afeta as landing pages).
  const attempts = new Map(), duplicates = new Map();
  const urlPattern = /(?:https?:\/\/|www\.|[a-z0-9-]+\.(?:click|top|xyz|shop|site|online)\b)/i;
  const ipOf = req => String(req.ip || req.socket?.remoteAddress || 'unknown');
  function limitContact(req) {
    const now=Date.now(), ip=ipOf(req);
    // Janela móvel: máximo de 5 submissões por IP em 10 minutos.
    if(attempts.size>5000) for(const [k,v] of attempts) if(now-v.last>600000) attempts.delete(k);
    const previous=attempts.get(ip)||{times:[],last:now};
    previous.times=previous.times.filter(t=>now-t<600000);
    previous.times.push(now); previous.last=now; attempts.set(ip,previous);
    return previous.times.length<=5;
  }
  function duplicateContact(name,email,phone,message) {
    const now=Date.now();
    if(duplicates.size>5000) for(const [k,v] of duplicates) if(now-v>600000) duplicates.delete(k);
    const fingerprint=crypto.createHash('sha256').update([name,email,phone,message].join('|').toLowerCase()).digest('hex');
    const old=duplicates.get(fingerprint);duplicates.set(fingerprint,now);
    return !!old && now-old<600000;
  }
  app.get('/api/public/site-contact-config',(_req,res)=>{
    res.set('Cache-Control','no-store');
    res.json({turnstileSiteKey:process.env.TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY ? process.env.TURNSTILE_SITE_KEY : null});
  });
  async function checkTurnstile(req) {
    const secret=process.env.TURNSTILE_SECRET_KEY,siteKey=process.env.TURNSTILE_SITE_KEY;
    if(!secret || !siteKey) return true; // ativar ambas as variáveis em conjunto no Railway
    const token=String(req.body?.['cf-turnstile-response']||'');
    if(!token || token.length>2048) return false;
    try {
      const body=new URLSearchParams({secret,response:token,remoteip:ipOf(req)});
      const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
        method:'POST',body,signal:AbortSignal.timeout(5000)
      });
      if(!response.ok)return false;
      const result=await response.json();
      return result.success===true &&
        (!result.hostname || ['duit.pt','www.duit.pt'].includes(result.hostname));
    } catch {return false;}
  }

  app.post('/api/public/site-lead',async(req,res)=>{
    const b=req.body||{};
    const name=clean(b.nome||b.name,150);
    const company=clean(b.empresa||b.company,150);
    const email=clean(b.email,240).toLowerCase();
    const phone=clean(b.telefone||b.phone,80);
    const area=clean(b.area,120);
    const message=clean(b.mensagem||b.message,4000);
    if(!name||!email.includes('@')||!phone||!area)return res.status(400).json({erro:'Indique nome, email, telefone e área de interesse.'});
    // Evita pedidos automatizados e links escondidos em campos de identificação.
    if(b.website || b.site_url || urlPattern.test(name) || urlPattern.test(company))
      return res.status(400).json({erro:'Não foi possível validar o contacto.'});
    if(!limitContact(req))return res.status(429).json({erro:'Demasiados pedidos. Tente mais tarde.'});
    if(duplicateContact(name,email,phone,message))return res.status(429).json({erro:'Este pedido já foi recebido.'});
    if(!(await checkTurnstile(req)))return res.status(400).json({erro:'A verificação de segurança falhou. Atualize a página e tente novamente.'});

    try{
      const landingPageId=ensureWebsitePage();
      let u=db.prepare('SELECT * FROM users WHERE lower(email)=lower(?)').get(email);
      let uid;
      if(u){
        // Um formulário público nunca deve substituir dados de um cliente existente.
        uid=u.id;
      }else{
        const hash=bcrypt.hashSync(crypto.randomBytes(18).toString('base64url'),10);
        uid=Number(db.prepare(`INSERT INTO users(name,email,password_hash,role,company,phone,is_prospect,is_active)
          VALUES(?,?,?,?,?,?,1,1)`).run(name,email,hash,'client',company,phone).lastInsertRowid);
      }

      const note='Lead recebido através de duit.pt · Área: '+area+(message?' · '+message:'');
      if(!u) db.prepare(`INSERT INTO prospect_crm(user_id,lead_status,priority,notes,landing_page_id,updated_at)
        VALUES(?,'interessado','atacar',?,?,datetime('now'))
        ON CONFLICT(user_id) DO UPDATE SET
          lead_status='interessado',
          priority='atacar',
          landing_page_id=excluded.landing_page_id,
          notes=CASE WHEN prospect_crm.notes IS NULL OR prospect_crm.notes='' THEN excluded.notes ELSE prospect_crm.notes||char(10)||excluded.notes END,
          updated_at=datetime('now')`).run(uid,note,landingPageId);

      db.prepare(`INSERT INTO landing_page_leads(
        landing_page_id,name,company,email,phone,user_id,source_type,message,plan
      ) VALUES(?,?,?,?,?,?,?,?,?)`).run(
        landingPageId,name,company,email,phone,uid,'website',message,area
      );

      try{
        const adminUrl=(process.env.PORTAL_URL||'https://cliente.duit.pt').replace(/\/+$/,'')+'/admin.html';
        const subject='Novo lead do site DUIT — '+(company||name);
        const body=['Novo contacto através de duit.pt.','','Nome: '+name,'Empresa: '+(company||'—'),'Email: '+email,'Telefone: '+phone,'Área: '+area,'Mensagem: '+(message||'—'),'','Abrir Leads: '+adminUrl].join('\n');
        deliver(db,{to:'info@duit.pt',subject,body,kind:'duit_site_new_lead',force:true});
      }catch(e){console.warn('[site] email admin:',e.message)}

      try{
        const tpl=T.siteLeadConfirmation(name,area);
        deliver(db,{to:email,subject:tpl.subject,body:tpl.body,html:tpl.html,user_id:uid,kind:'duit_site_lead_confirmation',force:true});
      }catch(e){console.warn('[site] confirmação cliente:',e.message)}

      res.json({ok:true});
    }catch(e){
      console.error('[site] lead:',e);
      res.status(500).json({erro:'Não foi possível enviar o pedido.'});
    }
  });
};
