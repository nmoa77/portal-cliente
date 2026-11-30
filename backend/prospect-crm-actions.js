const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('./db');
const { requireAdmin } = require('./auth');
const { deliver, T, listResendEmails } = require('./email');
const { resolveProspectEmail, resolveProspectApproach } = require('./prospect-email-resolver');

module.exports = function installProspectCrmActions(app) {
  const cols = db.prepare(`PRAGMA table_info(prospect_crm)`).all().map(c => c.name);
  const add = (name, sql) => { if (!cols.includes(name)) db.exec(`ALTER TABLE prospect_crm ADD COLUMN ${name} ${sql}`); };
  add('email_tracking_token', 'TEXT'); add('resend_email_id','TEXT'); add('resend_status','TEXT'); add('resend_status_at','TEXT'); add('resend_error','TEXT'); add('resend_detail_type','TEXT'); add('resend_detail_subtype','TEXT'); add('resend_detail_message','TEXT'); add('email_sent_at', 'TEXT'); add('email_first_sent_at', 'TEXT'); add('email_send_count', 'INTEGER DEFAULT 0'); add('email_first_opened_at', 'TEXT');
  // Prospects anteriores a esta coluna: a data que já existia era o primeiro envio.
  db.prepare(`UPDATE prospect_crm SET email_first_sent_at=email_sent_at WHERE email_first_sent_at IS NULL AND email_sent_at IS NOT NULL`).run();
  db.prepare(`UPDATE prospect_crm SET email_send_count=1 WHERE email_sent_at IS NOT NULL AND COALESCE(email_send_count,0)=0`).run(); add('email_last_opened_at', 'TEXT'); add('email_open_count', 'INTEGER DEFAULT 0'); add('proposal_first_viewed_at', 'TEXT'); add('proposal_last_viewed_at', 'TEXT'); add('proposal_view_count', 'INTEGER DEFAULT 0'); add('guide_first_opened_at', 'TEXT'); add('guide_last_opened_at', 'TEXT'); add('guide_open_count', 'INTEGER DEFAULT 0'); add('outreach_response', 'TEXT'); add('outreach_response_reason', 'TEXT'); add('outreach_responded_at', 'TEXT'); add('ebook_page_id', 'INTEGER'); add('outreach_question', 'TEXT'); add('outreach_question_at', 'TEXT'); add('landing_page_id', 'INTEGER'); add('email_template_id', 'INTEGER'); add('cta_first_clicked_at','TEXT'); add('cta_last_clicked_at','TEXT'); add('cta_click_count','INTEGER DEFAULT 0'); add('cta_target_url','TEXT');

  // A Landing Page deve permanecer associada também antes do primeiro envio.
  // A atribuição é feita pela área comercial no crm-server e não deve ser limpa aqui.

  db.exec(`
    CREATE TABLE IF NOT EXISTS prospect_email_sends (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      tracking_token TEXT NOT NULL UNIQUE,
      resend_email_id TEXT,
      resend_status TEXT,
      sent_at TEXT NOT NULL DEFAULT (datetime('now')),
      first_opened_at TEXT,
      last_opened_at TEXT,
      open_count INTEGER NOT NULL DEFAULT 0,
      landing_page_id INTEGER,
      email_template_id INTEGER,
      cta_target_url TEXT,
      cta_first_clicked_at TEXT,
      cta_last_clicked_at TEXT,
      cta_click_count INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_prospect_email_sends_user ON prospect_email_sends(user_id,sent_at);
    CREATE INDEX IF NOT EXISTS idx_prospect_email_sends_resend ON prospect_email_sends(resend_email_id);
  `);

  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot',"'":'&#39;'}[c]));
  const portal = (process.env.PORTAL_URL || 'https://cliente.duit.pt').replace(/\/+$/, '');
  const guideTarget = process.env.DUIT_GUIDE_URL || `${portal}/ebook-duit.pdf`;
  const DAILY_LIMIT=100, MONTHLY_LIMIT=3000;
  const WARN_AT=.80, CRITICAL_AT=.90;

  function favoritePage(){ try{return db.prepare(`SELECT * FROM ebook_pages WHERE active=1 ORDER BY is_favorite DESC,id ASC LIMIT 1`).get();}catch(_){return null;} }
  function resolvedPage(explicitId){ try{if(explicitId){const p=db.prepare(`SELECT * FROM ebook_pages WHERE id=? AND active=1`).get(Number(explicitId));if(p)return p;}return favoritePage();}catch(_){return null;} }
  function sendingState(){
    const today=Number(db.prepare(`SELECT COUNT(*) n FROM prospect_crm WHERE email_sent_at IS NOT NULL AND date(email_sent_at,'localtime')=date('now','localtime')`).get().n||0);
    const month=Number(db.prepare(`SELECT COUNT(*) n FROM prospect_crm WHERE email_sent_at IS NOT NULL AND strftime('%Y-%m',email_sent_at,'localtime')=strftime('%Y-%m','now','localtime')`).get().n||0);
    const dailyPct=DAILY_LIMIT?today/DAILY_LIMIT:0,monthlyPct=MONTHLY_LIMIT?month/MONTHLY_LIMIT:0;
    let nextAt=0,reason='';
    if(month>=MONTHLY_LIMIT){
      const d=new Date();d.setMonth(d.getMonth()+1,1);d.setHours(0,0,0,0);nextAt=d.getTime();reason='monthly';
    }else if(today>=DAILY_LIMIT){
      const d=new Date();d.setDate(d.getDate()+1);d.setHours(0,0,0,0);nextAt=d.getTime();reason='daily';
    }
    const level=Math.max(dailyPct,monthlyPct)>=CRITICAL_AT?'critical':Math.max(dailyPct,monthlyPct)>=WARN_AT?'warning':'ok';
    return {
      allowed:!nextAt,reason,next_at:nextAt?new Date(nextAt).toISOString():null,
      today,daily_limit:DAILY_LIMIT,daily_remaining:Math.max(0,DAILY_LIMIT-today),daily_percent:Math.round(dailyPct*100),
      month,monthly_limit:MONTHLY_LIMIT,monthly_remaining:Math.max(0,MONTHLY_LIMIT-month),monthly_percent:Math.round(monthlyPct*100),
      warning_level:level
    };
  }

  function emailHtml(text, token) {
    const clean=String(text||'').replace(/^Assunto:.*?(\r?\n){1,2}/i,'').trim();
    const responseUrl=`${portal}/proposta?token=${encodeURIComponent(token)}`;
    const cacheKey=Date.now();
    return `<!doctype html>
<html>
<body style="margin:0;background:#f3f1ed;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#111">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 14px;background:#f3f1ed">
    <tr><td align="center">
      <table role="presentation" width="640" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="width:100%;max-width:640px;background-color:#ffffff;border-radius:16px;overflow:hidden">
        <tr>
          <td style="padding:0 0 18px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#111;border-radius:16px 16px 0 0;border-bottom:3px solid #ffd60a">
              <tr>
                <td style="padding:20px 26px"><img src="${portal}/logo-branco.png?v=${cacheKey}" width="138" alt="DUIT" style="display:block;border:0"></td>
                <td align="right" style="padding:20px 26px;color:#b9b9b9;font-size:11px;letter-spacing:.12em;text-transform:uppercase">DUIT START</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr><td style="padding:10px 34px 28px;color:#2a2a2a;font-size:15px;line-height:1.7">
          ${clean?clean.replace(/\n{2,}/g,'</p><p style="margin:0 0 14px">').replace(/^/,'<p style="margin:0 0 14px">').replace(/$/,'</p>'):''}
        </td></tr>
        <tr><td>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#111;border:1px solid #ffd60a;border-radius:0 0 18px 18px;overflow:hidden">
            <tr><td style="padding:34px 34px 10px">
              <div style="color:#ffd60a;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;margin-bottom:10px">A forma mais simples de começar</div>
              <div style="font-size:36px;line-height:1.05;font-weight:800;color:#fff;margin-bottom:16px">Experimente primeiro.</div>
              <div style="font-size:16px;line-height:1.6;color:#cfcfcf">Antes de assumir uma mensalidade, veja como a DUIT pode trabalhar a comunicação da sua empresa.</div>
            </td></tr>
            <tr><td style="padding:14px 34px 10px">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="50%" valign="top" style="padding:8px 8px 8px 0">
                    <div style="border:1px solid #333;border-radius:14px;padding:18px">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px"><tr><td align="center" valign="middle" width="40" height="40" bgcolor="#ffd60a" style="width:40px;height:40px;background:#ffd60a;border-radius:9px;color:#111;font-size:21px;font-weight:800;line-height:40px">▦</td></tr></table>
                      <div style="color:#fff;font-size:16px;font-weight:700;margin-bottom:6px">3 conteúdos completos</div>
                      <div style="color:#9e9e9e;font-size:13px;line-height:1.5">Três peças pensadas para mostrar como a sua marca pode comunicar.</div>
                    </div>
                  </td>
                  <td width="50%" valign="top" style="padding:8px 0 8px 8px">
                    <div style="border:1px solid #333;border-radius:14px;padding:18px">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px"><tr><td align="center" valign="middle" width="40" height="40" bgcolor="#ffd60a" style="width:40px;height:40px;background:#ffd60a;border-radius:9px;color:#111;font-size:21px;font-weight:800;line-height:40px">✎</td></tr></table>
                      <div style="color:#fff;font-size:16px;font-weight:700;margin-bottom:6px">Design + texto</div>
                      <div style="color:#9e9e9e;font-size:13px;line-height:1.5">Visual e mensagem trabalhados em conjunto, prontos para comunicar.</div>
                    </div>
                  </td>
                </tr>
                <tr>
                  <td width="50%" valign="top" style="padding:8px 8px 8px 0">
                    <div style="border:1px solid #333;border-radius:14px;padding:18px">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px"><tr><td align="center" valign="middle" width="40" height="40" bgcolor="#ffd60a" style="width:40px;height:40px;background:#ffd60a;border-radius:9px;color:#111;font-size:21px;font-weight:800;line-height:40px">⌂</td></tr></table>
                      <div style="color:#fff;font-size:16px;font-weight:700;margin-bottom:6px">Feito para a sua empresa</div>
                      <div style="color:#9e9e9e;font-size:13px;line-height:1.5">Nada de modelos genéricos: criamos a partir do seu negócio e objetivos.</div>
                    </div>
                  </td>
                  <td width="50%" valign="top" style="padding:8px 0 8px 8px">
                    <div style="border:1px solid #333;border-radius:14px;padding:18px">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px"><tr><td align="center" valign="middle" width="40" height="40" bgcolor="#ffd60a" style="width:40px;height:40px;background:#ffd60a;border-radius:9px;color:#111;font-size:21px;font-weight:800;line-height:40px">↻</td></tr></table>
                      <div style="color:#fff;font-size:16px;font-weight:700;margin-bottom:6px">Sem fidelização</div>
                      <div style="color:#9e9e9e;font-size:13px;line-height:1.5">Experimente por 9,99 €. Depois decide se quer continuar connosco.</div>
                    </div>
                  </td>
                </tr>
              </table>
            </td></tr>
            <tr><td style="padding:22px 34px 30px">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td valign="middle">
                    <div style="color:#fff;font-size:42px;font-weight:800;line-height:1">9,99 €</div>
                    <div style="color:#9d9d9d;font-size:10px;letter-spacing:.13em;text-transform:uppercase;margin-top:6px">Pagamento único</div>
                  </td>
                  <td align="right" valign="middle">
                    <a href="${responseUrl}" style="display:inline-block;background:#ffd60a;color:#111;text-decoration:none;font-weight:800;font-size:15px;padding:15px 24px;border-radius:10px">Quero experimentar →</a>
                  </td>
                </tr>
              </table>
              <div style="margin-top:16px;color:#9e9e9e;font-size:12px;line-height:1.5">Se depois avançar para um plano mensal, recebe 10 € de crédito na primeira mensalidade.</div>
            </td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:18px 6px 0">
          <div style="padding-top:4px"><img src="${portal}/assinatura-email.png?v=${cacheKey}" width="360" alt="Nuno Alho — DUIT" style="display:block;width:100%;max-width:360px;height:auto;border:0"></div>
        </td></tr>
      </table>
      <img src="${portal}/api/crm/prospects/email-open/${encodeURIComponent(token)}.png" width="1" height="1" alt="">
    </td></tr>
  </table>
</body>
</html>`;
  }

  app.get('/proposta', (req,res)=>res.sendFile(require('path').join(__dirname,'..','public','prospect-response.html')));
  app.get('/api/crm/prospects/email-status',requireAdmin,async(req,res)=>{
    const rows=db.prepare(`SELECT c.user_id,u.email,email_template_id,resend_email_id,resend_status,resend_status_at,resend_error,resend_detail_type,resend_detail_subtype,resend_detail_message,email_sent_at,email_first_sent_at,COALESCE(email_send_count,0) email_send_count,email_first_opened_at,email_last_opened_at,COALESCE(email_open_count,0) email_open_count,proposal_first_viewed_at,proposal_last_viewed_at,COALESCE(proposal_view_count,0) proposal_view_count,guide_first_opened_at,guide_last_opened_at,COALESCE(guide_open_count,0) guide_open_count,cta_first_clicked_at,cta_last_clicked_at,COALESCE(cta_click_count,0) cta_click_count,cta_target_url,outreach_response,outreach_response_reason,outreach_responded_at,outreach_question,outreach_question_at FROM prospect_crm c JOIN users u ON u.id=c.user_id`).all();
    try{
      const recent=await listResendEmails(500);
      const byId=new Map(recent.map(x=>[String(x.id),x]));
      const byEmail=new Map();
      for(const msg of recent){
        for(const addr of (Array.isArray(msg.to)?msg.to:[])){
          const key=String(addr||'').trim().toLowerCase();
          if(!key)continue;
          if(!byEmail.has(key))byEmail.set(key,[]);
          byEmail.get(key).push(msg);
        }
      }
      const ts=v=>{const n=Date.parse(String(v||'').replace(' ','T'));return Number.isFinite(n)?n:0};
      for(const row of rows){
        let remote=row.resend_email_id?byId.get(String(row.resend_email_id)):null;
        if(!remote&&row.email&&row.email_sent_at){
          const sentAt=ts(row.email_sent_at);
          const matches=byEmail.get(String(row.email).toLowerCase())||[];
          remote=matches.map(m=>({m,d:Math.abs(ts(m.created_at)-sentAt)})).sort((a,b)=>a.d-b.d)[0]?.m||null;
          if(remote?.id){
            row.resend_email_id=String(remote.id);
            db.prepare(`UPDATE prospect_crm SET resend_email_id=? WHERE user_id=?`).run(row.resend_email_id,row.user_id);
          }
        }
        if(remote?.last_event){
          const next=String(remote.last_event);
          row.resend_status=next;
          row.resend_status_at=String(remote.created_at||new Date().toISOString());
          db.prepare(`UPDATE prospect_crm SET resend_status=?,resend_status_at=datetime('now'),resend_error=NULL WHERE user_id=?`).run(next,row.user_id);
        }
      }
    }catch(e){console.warn('[crm] resend status:',e.message);}
    let sendHistory=new Map();
    try{
      const sent=db.prepare(`
        SELECT user_id,
               MIN(sent_at) first_sent_at,
               MAX(sent_at) last_sent_at,
               COUNT(*) send_count,
               MIN(first_opened_at) first_opened_at,
               MAX(last_opened_at) last_opened_at,
               COALESCE(SUM(open_count),0) open_count,
               MIN(cta_first_clicked_at) cta_first_clicked_at,
               MAX(cta_last_clicked_at) cta_last_clicked_at,
               COALESCE(SUM(cta_click_count),0) cta_click_count
        FROM prospect_email_sends
        GROUP BY user_id
      `).all();
      sendHistory=new Map(sent.map(x=>[Number(x.user_id),x]));
    }catch(_){}

    let legacyHistory=new Map();
    try{
      const sent=db.prepare(`SELECT user_id,MIN(created_at) first_sent_at,MAX(created_at) last_sent_at,COUNT(*) send_count FROM notifications WHERE kind='prospect_outreach' AND user_id IS NOT NULL AND subject NOT LIKE '[SUPRIMIDO] %' GROUP BY user_id`).all();
      legacyHistory=new Map(sent.map(x=>[Number(x.user_id),x]));
    }catch(_){}

    res.json(rows.map(r=>{
      const h=sendHistory.get(Number(r.user_id));
      if(h){
        return {
          ...r,
          email_first_sent_at:h.first_sent_at||r.email_first_sent_at||r.email_sent_at,
          email_sent_at:h.last_sent_at||r.email_sent_at,
          email_send_count:Number(h.send_count||0),
          email_first_opened_at:h.first_opened_at||r.email_first_opened_at,
          email_last_opened_at:h.last_opened_at||r.email_last_opened_at,
          email_open_count:Number(h.open_count||0),
          cta_first_clicked_at:h.cta_first_clicked_at||r.cta_first_clicked_at,
          cta_last_clicked_at:h.cta_last_clicked_at||r.cta_last_clicked_at,
          cta_click_count:Number(h.cta_click_count||0)
        };
      }
      const legacy=legacyHistory.get(Number(r.user_id));
      if(!legacy)return r;
      return {
        ...r,
        email_first_sent_at:legacy.first_sent_at||r.email_first_sent_at||r.email_sent_at,
        email_sent_at:legacy.last_sent_at||r.email_sent_at,
        email_send_count:Number(legacy.send_count||0)
      };
    }));
  });
  app.post('/api/public/resend-webhook',(req,res)=>{
    try{
      const evt=req.body||{},type=String(evt.type||''),data=evt.data||{};
      const emailId=String(data.email_id||data.id||'');
      if(!emailId)return res.status(200).json({ok:true,ignored:true});
      const status=type.startsWith('email.')?type.slice(6):type;
      const bounce=data.bounce||{};
      db.prepare(`UPDATE prospect_email_sends
        SET resend_status=?
        WHERE resend_email_id=?`).run(status||null,emailId);
      db.prepare(`UPDATE prospect_crm
        SET resend_status=?,
            resend_status_at=datetime('now'),
            resend_detail_type=?,
            resend_detail_subtype=?,
            resend_detail_message=?,
            resend_error=NULL
        WHERE resend_email_id=?`)
        .run(
          status||null,
          bounce.type?String(bounce.type):null,
          bounce.subType?String(bounce.subType):null,
          bounce.message?String(bounce.message):null,
          emailId
        );
      res.json({ok:true});
    }catch(e){
      console.warn('[crm] resend webhook:',e.message);
      res.status(200).json({ok:false});
    }
  });

  app.get('/api/crm/prospects/send-limit',requireAdmin,(req,res)=>res.json(sendingState()));
  app.get('/api/crm/prospects/email-open/:token.png',(req,res)=>{
    try{
      const token=String(req.params.token||'');
      if(token){
        const send=db.prepare('SELECT id,user_id FROM prospect_email_sends WHERE tracking_token=?').get(token);
        if(send){
          db.prepare(`UPDATE prospect_email_sends
            SET first_opened_at=COALESCE(first_opened_at,datetime('now')),
                last_opened_at=datetime('now'),
                open_count=COALESCE(open_count,0)+1
            WHERE id=?`).run(send.id);
          const agg=db.prepare(`SELECT MIN(first_opened_at) first_opened_at,MAX(last_opened_at) last_opened_at,SUM(open_count) open_count
            FROM prospect_email_sends WHERE user_id=?`).get(send.user_id);
          db.prepare(`UPDATE prospect_crm SET
            email_first_opened_at=?,
            email_last_opened_at=?,
            email_open_count=?
            WHERE user_id=?`).run(agg?.first_opened_at||null,agg?.last_opened_at||null,Number(agg?.open_count||0),send.user_id);
        }else{
          db.prepare(`UPDATE prospect_crm SET email_first_opened_at=COALESCE(email_first_opened_at,datetime('now')),email_last_opened_at=datetime('now'),email_open_count=COALESCE(email_open_count,0)+1 WHERE email_tracking_token=?`).run(token);
        }
      }
    }catch(e){console.warn('[crm] tracking email:',e.message);}
    res.set('Content-Type','image/png');
    res.set('Cache-Control','no-store, no-cache, must-revalidate, private');
    res.send(pixel);
  });
  app.post('/api/public/prospect-outreach/:token/view',(req,res)=>{const token=String(req.params.token||'');const p=db.prepare(`SELECT user_id FROM prospect_crm WHERE email_tracking_token=?`).get(token);if(!p)return res.status(404).json({error:'Ligação inválida ou expirada.'});db.prepare(`UPDATE prospect_crm SET proposal_first_viewed_at=COALESCE(proposal_first_viewed_at,datetime('now')),proposal_last_viewed_at=datetime('now'),proposal_view_count=COALESCE(proposal_view_count,0)+1,updated_at=datetime('now') WHERE email_tracking_token=?`).run(token);res.json({ok:true});});
  app.get('/api/public/prospect-cta/:token',(req,res)=>{
    const token=String(req.params.token||'');
    const send=db.prepare('SELECT id,user_id,cta_target_url FROM prospect_email_sends WHERE tracking_token=?').get(token);
    if(send&&send.cta_target_url){
      db.prepare(`UPDATE prospect_email_sends SET cta_first_clicked_at=COALESCE(cta_first_clicked_at,datetime('now')),cta_last_clicked_at=datetime('now'),cta_click_count=COALESCE(cta_click_count,0)+1 WHERE id=?`).run(send.id);
      const agg=db.prepare(`SELECT MIN(cta_first_clicked_at) first_clicked_at,MAX(cta_last_clicked_at) last_clicked_at,SUM(cta_click_count) click_count FROM prospect_email_sends WHERE user_id=?`).get(send.user_id);
      db.prepare(`UPDATE prospect_crm SET cta_first_clicked_at=?,cta_last_clicked_at=?,cta_click_count=?,updated_at=datetime('now') WHERE user_id=?`).run(agg?.first_clicked_at||null,agg?.last_clicked_at||null,Number(agg?.click_count||0),send.user_id);
      res.set('Cache-Control','no-store');
      return res.redirect(302,send.cta_target_url);
    }
    const p=db.prepare(`SELECT cta_target_url FROM prospect_crm WHERE email_tracking_token=?`).get(token);
    if(!p||!p.cta_target_url)return res.status(404).send('Ligação inválida ou expirada.');
    db.prepare(`UPDATE prospect_crm SET cta_first_clicked_at=COALESCE(cta_first_clicked_at,datetime('now')),cta_last_clicked_at=datetime('now'),cta_click_count=COALESCE(cta_click_count,0)+1,updated_at=datetime('now') WHERE email_tracking_token=?`).run(token);
    res.set('Cache-Control','no-store');
    res.redirect(302,p.cta_target_url);
  });
  app.get('/api/public/prospect-guide/:token',(req,res)=>{const token=String(req.params.token||'');const p=db.prepare(`SELECT user_id,ebook_page_id FROM prospect_crm WHERE email_tracking_token=?`).get(token);if(!p)return res.status(404).send('Ligação inválida ou expirada.');db.prepare(`UPDATE prospect_crm SET guide_first_opened_at=COALESCE(guide_first_opened_at,datetime('now')),guide_last_opened_at=datetime('now'),guide_open_count=COALESCE(guide_open_count,0)+1,updated_at=datetime('now') WHERE email_tracking_token=?`).run(token);const page=resolvedPage(p.ebook_page_id);res.set('Cache-Control','no-store');res.redirect(302,page?.pdf_path||guideTarget);});
  app.get('/api/public/prospect-outreach/:token',(req,res)=>{const p=db.prepare(`SELECT u.name,u.company,c.recommended_plan,c.monthly_value,c.offer_value,c.outreach_response,c.outreach_response_reason,c.outreach_responded_at,c.outreach_question,c.outreach_question_at,c.ebook_page_id,e.title ebook_title FROM prospect_crm c JOIN users u ON u.id=c.user_id LEFT JOIN ebook_pages e ON e.id=c.ebook_page_id WHERE c.email_tracking_token=? AND u.is_prospect=1`).get(String(req.params.token||''));if(!p)return res.status(404).json({error:'Ligação inválida ou expirada.'});res.json(p);});
  app.post('/api/public/prospect-outreach/:token/respond',(req,res)=>{const token=String(req.params.token||''),status=String(req.body?.status||''),reason=String(req.body?.reason||'').trim();if(!['accepted','rejected'].includes(status))return res.status(400).json({error:'Resposta inválida.'});const p=db.prepare(`SELECT c.user_id,u.name,u.company,u.email FROM prospect_crm c JOIN users u ON u.id=c.user_id WHERE c.email_tracking_token=? AND u.is_prospect=1`).get(token);if(!p)return res.status(404).json({error:'Ligação inválida ou expirada.'});db.prepare(`UPDATE prospect_crm SET outreach_response=?,outreach_response_reason=?,outreach_responded_at=datetime('now'),lead_status=?,updated_at=datetime('now') WHERE email_tracking_token=?`).run(status,reason,status==='accepted'?'interessado':'sem_interesse',token);if(status==='accepted'){try{const message=reason||'Sem mensagem.';deliver(db,{to:'info@duit.pt',subject:`Novo interesse — DUIT First · ${p.company||p.name||'Prospect'}`,body:`Nome: ${p.name||'—'}\nEmpresa: ${p.company||'—'}\nEmail: ${p.email||'—'}\n\nMensagem:\n${message}`,html:`<div style="font-family:Arial,sans-serif;color:#222;line-height:1.6"><h2 style="margin:0 0 18px">Novo interesse — DUIT First</h2><p><strong>Nome:</strong> ${esc(p.name||'—')}<br><strong>Empresa:</strong> ${esc(p.company||'—')}<br><strong>Email:</strong> ${esc(p.email||'—')}</p><div style="margin-top:18px"><strong>Mensagem:</strong><div style="margin-top:8px;padding:16px;border-left:4px solid #ffd60a;background:#f7f7f4;white-space:pre-wrap">${esc(message)}</div></div></div>`,user_id:p.user_id,kind:'duit_first_interest',force:true});}catch(e){console.warn('[crm] notify DUIT First interest:',e.message);}}res.json({ok:true,status});});
  app.post('/api/public/prospect-outreach/:token/question',(req,res)=>{const token=String(req.params.token||''),message=String(req.body?.message||'').trim();if(message.length<3)return res.status(400).json({error:'Escreva a sua dúvida antes de enviar.'});if(message.length>2000)return res.status(400).json({error:'A mensagem é demasiado longa.'});const p=db.prepare(`SELECT c.user_id,u.name,u.company,u.email FROM prospect_crm c JOIN users u ON u.id=c.user_id WHERE c.email_tracking_token=? AND u.is_prospect=1`).get(token);if(!p)return res.status(404).json({error:'Ligação inválida ou expirada.'});db.prepare(`UPDATE prospect_crm SET outreach_question=?,outreach_question_at=datetime('now'),lead_status='respondeu',updated_at=datetime('now') WHERE email_tracking_token=?`).run(message,token);try{const admins=db.prepare(`SELECT id,name,email FROM users WHERE role='admin' AND email IS NOT NULL AND TRIM(email)!=''`).all();const who=p.company||p.name||'Prospect';for(const a of admins){deliver(db,{to:a.email,subject:`Dúvida sobre proposta — ${who}`,body:`${who}${p.email?` (${p.email})`:''} enviou uma dúvida através da proposta:\n\n${message}\n\nAbra o CRM de Prospects para acompanhar este contacto.`,html:`<div style="font-family:Arial,sans-serif;color:#222;line-height:1.6"><h2 style="margin:0 0 14px">Nova dúvida sobre uma proposta</h2><p><strong>${esc(who)}</strong>${p.email?` · ${esc(p.email)}`:''}</p><div style="padding:16px;border-left:4px solid #ffd60a;background:#f7f7f4;white-space:pre-wrap">${esc(message)}</div><p style="color:#666;font-size:13px">A dúvida ficou guardada no CRM de Prospects.</p></div>`,user_id:a.id,kind:'prospect_question',force:true});}}catch(e){console.warn('[crm] notify prospect question:',e.message);}res.json({ok:true});});

  function normalizeVisualEmailHtml(html){
    let out=String(html||'');

    // Imagens de área são opcionais. Se uma origem ficou vazia, remove o <img>
    // em vez de gerar HTML inválido e bloquear a validação do envio.
    out=out.replace(/<img\b[^>]*\bsrc=(["'])\s*\1[^>]*>/gi,'');

    // Links opcionais vazios também não devem invalidar todo o email.
    // Mantém o conteúdo visual, removendo apenas a âncora sem destino.
    out=out.replace(/<a\b([^>]*?)\bhref=(["'])\s*\2([^>]*)>([\s\S]*?)<\/a>/gi,'$4');

    // DUIT: apenas preto + amarelo no bloco visual.
    out=out
      .replace(/background:#16B3B1/gi,'background:#FFD200')
      .replace(/background:#DDF7F6/gi,'background:#FFD200')
      .replace(/background:#FFF1A8/gi,'background:#FFD200')
      .replace(/color:#16B3B1/gi,'color:#FFD200');

    const titles=['Mais pedidos de marcação','Mais confiança','Mais visibilidade local','Mais diferenciação'];
    for(const title of titles){
      const escaped=title.replace(/[.*+?^$()|[\]\\]/g,'\\  function composeProspectEmail(resolved,approach,token,includeTracking=true){');
      const re=new RegExp('(<div[^>]*style=")([^"]*)(">\\s*'+escaped+'\\s*<\\/div>)','i');
      out=out.replace(re,(m,a,style,b)=>{
        const cleanStyle=style
          .replace(/text-align:[^;"]+;?/gi,'')
          .replace(/min-height:[^;"]+;?/gi,'')
          .replace(/margin:[^;"]+;?/gi,'');
        return a+cleanStyle+'text-align:center;min-height:0;margin:0 0 5px;'+b;
      });
    }

    const texts=[
      'Ajude novos pacientes a perceber rapidamente como pode ajudá-los.',
      'Mostre equipa, espaço, especializações e experiência profissional.',
      'Reforce a presença junto de pessoas que procuram estes serviços na sua zona.',
      'Comunique de forma clara porque devem escolher a sua clínica.'
    ];
    for(const txt of texts){
      const escaped=txt.replace(/[.*+?^$()|[\]\\]/g,'\\  function composeProspectEmail(resolved,approach,token,includeTracking=true){');
      const re=new RegExp('(<div[^>]*style=")([^"]*)(">\\s*'+escaped+'\\s*<\\/div>)','i');
      out=out.replace(re,(m,a,style,b)=>{
        const cleanStyle=style.replace(/text-align:[^;"]+;?/gi,'');
        return a+cleanStyle+'text-align:center;'+b;
      });
    }

    // Normaliza a grelha das 4 imagens de apoio.
    // Pequeno zoom evita linhas/brancos existentes nas extremidades de algumas imagens.
    out=out.replace(/<img([^>]*?)src="([^"]+)"([^>]*?)>/gi,(m,a,src,b)=>{
      if(!/prospect-sector|sector-image|\/api\/crm\/prospect-sectors|\/api\/crm\/prospect-sector/i.test(src)) return m;
      let attrs=(a+b)
        .replace(/\swidth="[^"]*"/gi,'')
        .replace(/\sheight="[^"]*"/gi,'')
        .replace(/\sstyle="[^"]*"/gi,'');
      return '<img'+attrs+' src="'+src+'" width="272" height="220" style="display:block;width:100%;max-width:100%;height:220px;object-fit:cover;object-position:center;border:0;border-radius:12px;margin:0;">';
    });

    return out;
  }

  function composeProspectEmail(resolved,approach,token,includeTracking=true){
    const p=resolved.prospect;
    const subject=resolved.subject;
    const body=resolved.body;
    const lp=resolved.landing_page;
    const lpUrl=lp?portal+'/'+encodeURIComponent(lp.public_key):null;
    const areaLpUrl=p.sector_landing_page_key?portal+'/'+encodeURIComponent(p.sector_landing_page_key):null;
    const targetUrl=lpUrl||areaLpUrl;
    const ctaTrackUrl=includeTracking&&targetUrl?`${portal}/api/public/prospect-cta/${encodeURIComponent(token)}`:null;
    const useCustomHtml=Boolean(resolved.email_format==='html'&&String(resolved.email_html||'').trim());
    const withLpUrl=value=>String(value||'').replace(/\{lp_url\}/gi,targetUrl||'').replace(/\{landing_page_url\}/gi,targetUrl||'');
    const trackingPixel=includeTracking?`<img src="${portal}/api/crm/prospects/email-open/${encodeURIComponent(token)}.png" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">`:'';
    const linkBlock=lp&&!useCustomHtml
      ?`<tr><td style="padding:0 34px 32px"><a href="${ctaTrackUrl||lpUrl}" style="display:inline-block;background:#ffd60a;color:#111;text-decoration:none;font-weight:800;padding:14px 22px;border-radius:9px">Ver ${esc(lp.title)} →</a></td></tr><tr><td style="padding:0 34px 18px;color:#999;font-size:11px">Se o botão não abrir, copie este endereço: ${esc(lpUrl)}</td></tr>`
      :'';
    const signatureBlock=`<tr><td style="padding:8px 34px 30px;color:#2a2a2a;font-size:15px;line-height:1.5"><img src="${portal}/assinatura-email.png?v=${Date.now()}" width="320" alt="Nuno Alho — DUIT" style="display:block;width:100%;max-width:320px;height:auto;border:0;margin-top:10px"></td></tr>`;

    let html;
    if(useCustomHtml){
      let custom=normalizeVisualEmailHtml(withLpUrl(resolved.email_html).trim());
      if(targetUrl&&ctaTrackUrl)custom=custom.split(targetUrl).join(ctaTrackUrl);

      // O HTML configurado na Landing Page representa apenas o conteúdo interno
      // do email. A estrutura exterior, alinhamento, assinatura e tracking
      // continuam a ser controlados pelo template comum de outreach.
      // Se existir HTML completo antigo, aproveitamos apenas o conteúdo do <body>.
      const bodyMatch=custom.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      if(bodyMatch)custom=bodyMatch[1].trim();

      html=`<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style>
    @media only screen and (max-width:600px){
      .duit-gallery-row{display:block!important;width:100%!important}
      .duit-gallery-cell{display:block!important;width:100%!important;padding:0 0 12px!important}
      .duit-gallery-cell img{display:block!important;width:100%!important;max-width:100%!important;height:220px!important;object-fit:cover!important;margin:0!important}
    }
  </style>
</head>
<body style="margin:0;background:#f3f1ed;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#111">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="padding:28px 14px;background:#f3f1ed">
    <tr>
      <td align="center">
        <table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:640px;background:#ffffff;border-radius:16px;overflow:hidden">
          <tr>
            <td style="padding:0">
              ${custom}
            </td>
          </tr>
          ${signatureBlock}
        </table>
        ${trackingPixel}
      </td>
    </tr>
  </table>
</body>
</html>`;
    }else{
      html=`<!doctype html><html><body style="margin:0;background:#f3f1ed;font-family:Arial,sans-serif;color:#111"><table width="100%" cellpadding="0" cellspacing="0" style="padding:28px 14px"><tr><td align="center"><table width="640" style="width:100%;max-width:640px;background:#fff;border-radius:16px;overflow:hidden"><tr><td style="background:#111;padding:20px 28px;border-bottom:3px solid #ffd60a"><img src="${portal}/logo-branco.png" width="138" alt="DUIT"></td></tr><tr><td style="padding:30px 34px;font-size:15px;line-height:1.7">${esc(body).split(/\n\s*\n/).map(par=>`<p style="margin:0 0 18px">${par.replace(/\n/g,'<br>')}</p>`).join('')}</td></tr>${linkBlock}${signatureBlock}</table>${trackingPixel}</td></tr></table></body></html>`;
    }

    const htmlText=useCustomHtml?withLpUrl(resolved.email_html).replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim():'';
    const text=useCustomHtml?(body.trim()||htmlText)+(targetUrl&&!/\{lp_url\}|\{landing_page_url\}/i.test(String(resolved.email_html||''))?'\n\n'+targetUrl:''):body+(targetUrl?'\n\n'+targetUrl:'');
    return {p,subject,body,lp,targetUrl,html,text};
  }

  function currentCampaign(){
    const template=db.prepare('SELECT id,name FROM prospect_email_templates WHERE is_default=1 AND is_active=1 ORDER BY id LIMIT 1').get();
    const lp=db.prepare("SELECT id,title FROM landing_pages WHERE is_default=1 AND is_active=1 AND slug<>'site-duit' LIMIT 1").get();
    return template&&lp?{email_template_id:template.id,email_template_name:template.name,landing_page_id:lp.id,landing_page_title:lp.title}:null;
  }

  function validateProspectSend(id,selectedLpId=0,selectedTemplateId=0,allowResend=false){
    const current=db.prepare(`SELECT u.id,u.email,u.company,c.email_sent_at,c.lead_status
      FROM users u JOIN prospect_crm c ON c.user_id=u.id
      WHERE u.id=? AND u.is_prospect=1`).get(Number(id));
    if(!current)return {ok:false,error:'Prospect não encontrado.'};
    if(current.email_sent_at&&!allowResend)return {ok:false,error:'Este prospect já recebeu um email.'};
    if(String(current.lead_status||'')==='sem_interesse')return {ok:false,error:'Prospect marcado como sem interesse.'};
    if(!String(current.email||'').trim())return {ok:false,error:'Prospect sem email.'};

    try{
      const unsub=db.prepare(`SELECT 1 FROM email_unsubscribes WHERE lower(trim(email))=lower(trim(?)) LIMIT 1`).get(current.email);
      if(unsub)return {ok:false,error:'Contacto com unsubscribe ativo.'};
    }catch(_){}
    try{
      const blocked=db.prepare(`SELECT 1 FROM deleted_prospects WHERE lower(trim(email))=lower(trim(?)) LIMIT 1`).get(current.email);
      if(blocked)return {ok:false,error:'Contacto marcado como não contactar.'};
    }catch(_){}

    const effectiveLpId=selectedLpId;
    const resolved=resolveProspectEmail(Number(id),Number(effectiveLpId||0),Number(selectedTemplateId||0));
    const approach=resolveProspectApproach(Number(id),Number(selectedTemplateId||0));
    if(!resolved)return {ok:false,error:'Não foi possível gerar o email.'};
    if(resolved.error)return {ok:false,error:resolved.error};

    const composed=composeProspectEmail(resolved,approach,'validation',false);
    const subject=String(composed.subject||'').trim();
    const text=String(composed.text||'').trim();
    const html=String(composed.html||'').trim();
    if(!subject)return {ok:false,error:'Assunto vazio.'};
    if(!text&&!html)return {ok:false,error:'Conteúdo do email vazio.'};

    const source=[subject,String(resolved.body||''),String(resolved.email_html||'')].join('\n');
    const unresolved=source.match(/\{(?:empresa|nome|observacao|oportunidade|problema|ideia|setor|area_email|sector_[a-z0-9_]+|hero|imagem_[1-4]|vantagem_[1-4](?:_texto)?|lp_url|landing_page_url)\}/i);
    if(unresolved)return {ok:false,error:'Campo por preencher: '+unresolved[0]};

    if(/(?:^|[\s>])(undefined|null)(?:[\s<.,;:]|$)/i.test(source))return {ok:false,error:'O email contém um valor inválido (undefined/null).'};
    if(/src=["']\s*["']/i.test(html))return {ok:false,error:'Existe uma imagem sem origem definida.'};
    if(/href=["']\s*["']/i.test(html))return {ok:false,error:'Existe uma ligação vazia.'};

    return {ok:true,resolved,approach,composed};
  }

  app.post('/api/crm/prospects/validate-pending',requireAdmin,(req,res)=>{
    const campaign=currentCampaign();
    if(!campaign)return res.status(409).json({error:'Defina uma abordagem e uma Landing Page predefinidas ativas antes de enviar.'});
    const rows=db.prepare(`SELECT u.id,u.company,u.email,c.landing_page_id,c.email_template_id
      FROM users u JOIN prospect_crm c ON c.user_id=u.id
      WHERE u.is_prospect=1
        AND c.email_sent_at IS NULL AND c.email_first_sent_at IS NULL AND COALESCE(c.email_send_count,0)=0
        AND c.lead_status='por_contactar'
        AND u.email IS NOT NULL AND TRIM(u.email)<>''
      ORDER BY u.id ASC`).all();
    const ready=[],errors=[];
    for(const row of rows){
      const check=validateProspectSend(row.id,campaign.landing_page_id,campaign.email_template_id,false);
      if(check.ok)ready.push({id:row.id,company:row.company,email:row.email,landing_page_id:campaign.landing_page_id,email_template_id:campaign.email_template_id});
      else errors.push({id:row.id,company:row.company,email:row.email,error:check.error});
    }
    res.json({ok:true,campaign,total:rows.length,ready_count:ready.length,error_count:errors.length,ready,errors});
  });

  app.post('/api/crm/prospects/:id/email-preview-final',requireAdmin,(req,res)=>{
    const id=Number(req.params.id);
    const selectedLpId=Number(req.body?.landing_page_id||0);
    const selectedTemplateId=Number(req.body?.email_template_id||0);

    // O preview usa exatamente o mesmo pipeline do envio:
    // LP efetiva -> resolução -> abordagem -> normalização -> validação -> composição final.
    // allowResend=true apenas evita bloquear o preview de contactos já enviados.
    const check=validateProspectSend(id,selectedLpId,selectedTemplateId,true);
    if(!check.ok)return res.status(400).json({error:check.error});

    const composed=check.composed;
    res.json({
      subject:composed.subject,
      html:composed.html,
      landing_page_id:composed.lp?.id||null,
      landing_page_title:composed.lp?.title||null,
      target_url:composed.targetUrl||null
    });
  });

  app.post('/api/crm/prospects/:id/send-email',requireAdmin,async(req,res)=>{
    const limit=sendingState();
    if(!limit.allowed){
      const mins=Math.max(1,Math.ceil((new Date(limit.next_at).getTime()-Date.now())/60000));
      const msg=limit.reason==='monthly'
        ?`Limite mensal de ${MONTHLY_LIMIT} emails atingido. Novos envios ficam disponíveis no próximo mês.`
        :`Limite diário de ${DAILY_LIMIT} emails atingido. Novos envios ficam disponíveis amanhã.`;
      return res.status(429).json({error:msg,send_limit:limit});
    }

    const id=Number(req.params.id);
    const selectedLpId=Number(req.body?.landing_page_id||0);
    const selectedTemplateId=Number(req.body?.email_template_id||0);
    const allowResend=Boolean(req.body?.allow_resend);
    if(req.body?.use_current_defaults===true){
      const campaign=currentCampaign();
      if(!campaign||campaign.email_template_id!==selectedTemplateId||campaign.landing_page_id!==selectedLpId)return res.status(409).json({error:'As predefinições mudaram. Valide o lote novamente.'});
      const pending=db.prepare("SELECT 1 FROM prospect_crm WHERE user_id=? AND lead_status='por_contactar' AND email_sent_at IS NULL AND email_first_sent_at IS NULL AND COALESCE(email_send_count,0)=0").get(id);
      if(!pending||allowResend)return res.status(409).json({error:'O prospect já não está pendente sem envio.'});
    }
    const check=validateProspectSend(id,selectedLpId,selectedTemplateId,allowResend);
    if(check.ok&&req.body?.use_current_defaults===true&&(Number(check.resolved.template?.id)!==selectedTemplateId||Number(check.resolved.landing_page?.id)!==selectedLpId))return res.status(409).json({error:'A campanha resolvida não corresponde às predefinições. Envio bloqueado.'});
    if(!check.ok)return res.status(400).json({error:check.error});
    const resolved=check.resolved;
    const approach=check.approach;
    const p=resolved.prospect;

    const token=crypto.randomBytes(24).toString('hex');
    const composed=composeProspectEmail(resolved,approach,token,true);
    const {subject,body,lp,targetUrl,html,text}=composed;
    const delivery=await deliver(db,{to:p.email,subject,body:text,html,user_id:id,kind:'prospect_outreach',force:true});
    if(delivery?.sent){
      db.prepare(`INSERT INTO prospect_email_sends(user_id,tracking_token,resend_email_id,resend_status,landing_page_id,email_template_id,cta_target_url)
        VALUES(?,?,?,?,?,?,?)`).run(id,token,delivery?.id||null,delivery?.status||'sent',lp?lp.id:null,approach?.template?.id||resolved.template?.id||null,targetUrl);
      db.prepare(`UPDATE prospect_crm SET landing_page_id=?,email_template_id=?,email_tracking_token=?,email_first_sent_at=COALESCE(email_first_sent_at,datetime('now')),email_sent_at=datetime('now'),email_send_count=COALESCE(email_send_count,0)+1,cta_target_url=?,lead_status='contactado',first_contact_at=COALESCE(first_contact_at,date('now')),resend_email_id=?,resend_status=?,resend_status_at=datetime('now'),resend_error=NULL,updated_at=datetime('now') WHERE user_id=?`)
        .run(lp?lp.id:null,approach?.template?.id||resolved.template?.id||null,token,targetUrl,delivery?.id||null,delivery?.status||'sent',id);
    }else{
      db.prepare(`UPDATE prospect_crm SET resend_email_id=?,resend_status=?,resend_status_at=datetime('now'),resend_error=?,updated_at=datetime('now') WHERE user_id=?`)
        .run(delivery?.id||null,delivery?.status||'failed',delivery?.error||null,id);
    }
    res.json({ok:true,landing_page_id:lp?lp.id:null,email_template_id:approach?.template?.id||resolved.template?.id||null,email_source:resolved.source_type,email_source_name:resolved.source_name,resend_status:delivery?.status||'unknown',send_limit:sendingState()});
  });

  app.post('/api/crm/prospects/:id/convert',requireAdmin,(req,res)=>{const id=Number(req.params.id),u=db.prepare(`SELECT * FROM users WHERE id=? AND role='client' AND is_prospect=1`).get(id);if(!u)return res.status(404).json({error:'Prospect não encontrado ou já convertido.'});const tempPassword=crypto.randomBytes(8).toString('base64url').slice(0,12),hash=bcrypt.hashSync(tempPassword,10);db.prepare(`UPDATE users SET password_hash=?,is_prospect=0,is_active=1 WHERE id=?`).run(hash,id);try{const tpl=T.welcome(u.name,u.email,tempPassword);deliver(db,{to:u.email,subject:tpl.subject,body:tpl.body,html:tpl.html,user_id:id,kind:'welcome_after_conversion',force:true});}catch(e){console.warn('[crm] welcome convert:',e.message);}res.json({ok:true});});
};