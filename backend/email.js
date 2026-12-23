// Email DUIT — em dev regista na consola + tabela `notifications`.
// Em produção, se existir RESEND_API_KEY, envia via Resend (HTML + texto).
const crypto = require('crypto');

const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const EMAIL_FROM = process.env.EMAIL_FROM || 'DUIT <info@duit.pt>';
const PORTAL_URL = (process.env.PORTAL_URL || 'https://cliente.duit.pt').replace(/\/+$/, '');
const LOGO_URL = `${PORTAL_URL}/logo-branco.png`;
const SIGNATURE_URL = `${PORTAL_URL}/assinatura-email.png`;

const UNSUBSCRIBE_SECRET = process.env.EMAIL_UNSUBSCRIBE_SECRET || process.env.JWT_SECRET || RESEND_API_KEY || 'duit-local-unsubscribe';

function makeUnsubscribeToken(email) {
  const normalized = String(email || '').trim().toLowerCase();
  const payload = Buffer.from(normalized, 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', UNSUBSCRIBE_SECRET).update(payload).digest('base64url');
  return payload + '.' + sig;
}

function verifyUnsubscribeToken(token) {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', UNSUBSCRIBE_SECRET).update(payload).digest('base64url');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  } catch (_) { return null; }
  try {
    const email = Buffer.from(payload, 'base64url').toString('utf8').trim().toLowerCase();
    return email && email.includes('@') ? email : null;
  } catch (_) { return null; }
}

function addUnsubscribe(to, body, html) {
  const email = String(to || '').trim().toLowerCase();
  if (!email) return { body, html };
  const url = `${PORTAL_URL}/unsubscribe?token=${encodeURIComponent(makeUnsubscribeToken(email))}`;
  const textNote = `\n\n—\nSe não pretende receber mais comunicações da DUIT, pode cancelar a subscrição aqui: ${url}`;
  const htmlNote = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin:14px auto 0;">
      <tr><td align="center" style="font-size:9px;line-height:1.45;color:#aaa59d;padding:0 16px 8px;">
        Não pretende receber mais comunicações da DUIT?
        <a href="${url}" style="color:#7d7871;text-decoration:underline;">Cancelar subscrição</a>
      </td></tr>
    </table>`;
  const nextBody = String(body || '') + textNote;
  let nextHtml = String(html || '');
  if (nextHtml) {
    nextHtml = nextHtml.includes('</body>') ? nextHtml.replace('</body>', htmlNote + '\n</body>') : nextHtml + htmlNote;
  }
  return { body: nextBody, html: nextHtml };
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => (
    { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]
  ));
}

/* ---------- Layout partilhado (tabelas + inline CSS, para clientes de email) ---------- */
function layout({ eyebrow, title, greeting, paragraphs = [], ctaLabel, ctaUrl }) {
  const paraRows = paragraphs.map(p =>
    `<tr><td style="padding:0 0 16px 0; color:#2a2a2a; font-size:15px; line-height:1.65;">${p}</td></tr>`
  ).join('');

  const cta = (ctaLabel && ctaUrl) ? `
    <tr><td style="padding:12px 0 4px 0;">
      <a href="${ctaUrl}" style="display:inline-block; background:#ffd60a; color:#0a0a0a; font-weight:700; text-decoration:none; padding:14px 28px; border-radius:10px; font-size:15px; letter-spacing:-0.01em;">${escapeHtml(ctaLabel)}</a>
    </td></tr>` : '';

  const signature = `
    <tr><td style="padding:28px 0 0 0; color:#2a2a2a; font-size:15px; line-height:1.5;">Cumprimentos,</td></tr>
    <tr><td style="padding:10px 0 0 0;">
      <img src="${SIGNATURE_URL}" alt="Nuno Alho — DUIT" width="400" style="display:block; width:100%; max-width:400px; height:auto; border:0; outline:none; text-decoration:none;">
    </td></tr>`;

  const greetRow = greeting ? `
    <tr><td style="padding:0 0 14px 0; color:#0a0a0a; font-size:15px;">${escapeHtml(greeting)}</td></tr>` : '';

  const eyebrowRow = eyebrow ? `
    <tr><td style="padding:0 0 10px 0; font-size:11px; text-transform:uppercase; letter-spacing:0.14em; color:#8b8680;">${escapeHtml(eyebrow)}</td></tr>` : '';

  return `<!doctype html>
<html lang="pt">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0; padding:0; background:#f5f3ef; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Space Grotesk',Helvetica,Arial,sans-serif; -webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f3ef; padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px; background:#ffffff; border-radius:16px; overflow:hidden; box-shadow:0 1px 3px rgba(10,10,10,0.06);">

        <!-- Header preto com logo (HTML/CSS para funcionar em qualquer cliente de email) -->
        <tr><td style="background:#0a0a0a; padding:28px 40px;" align="left">
          <a href="${PORTAL_URL}" style="text-decoration:none; display:inline-block;">
            <img src="${LOGO_URL}" alt="DUIT" width="135" style="display:block;width:135px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none;">
          </a>
        </td></tr>

        <!-- Barra amarela -->
        <tr><td style="background:#ffd60a; height:5px; font-size:0; line-height:0;">&nbsp;</td></tr>

        <!-- Conteúdo -->
        <tr><td style="padding:40px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            ${eyebrowRow}
            <tr><td style="padding:0 0 22px 0; font-family:'Clash Display',-apple-system,sans-serif; font-size:26px; font-weight:700; color:#0a0a0a; letter-spacing:-0.025em; line-height:1.2;">${escapeHtml(title)}</td></tr>
            ${greetRow}
            ${paraRows}
            ${cta}
            ${signature}
          </table>
        </td></tr>

        <!-- Footer -->
        <tr><td style="background:#fafaf8; padding:22px 40px; border-top:1px solid #ece9e2;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr><td style="font-size:12px; color:#8b8680; line-height:1.6;">
              <strong style="color:#0a0a0a; font-weight:600;">DUIT</strong> — Design com método<br>
              <a href="${PORTAL_URL}" style="color:#8b8680; text-decoration:none;">${escapeHtml(PORTAL_URL.replace(/^https?:\/\//, ''))}</a>
              &middot;
              <a href="mailto:info@duit.pt" style="color:#8b8680; text-decoration:none;">info@duit.pt</a>
            </td></tr>
          </table>
        </td></tr>

      </table>

      <!-- Aviso fora do cartão -->
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px; margin-top:16px;">
        <tr><td align="center" style="font-size:11px; color:#a39e96;">
          Este email foi enviado a partir do portal DUIT.
        </td></tr>
      </table>

    </td></tr>
  </table>
</body>
</html>`;
}

function inlineRemoteImages(html){
  let source=String(html||'');
  if(!source)return {html:source,attachments:[]};

  const seen=new Map();
  const attachments=[];
  let n=0;

  const next=source.replace(/<img\b([^>]*?)\bsrc=(["'])(https?:\/\/[^"']+)\2([^>]*)>/gi,(full,before,quote,url,after)=>{
    // O pixel de tracking tem de continuar remoto para registar a abertura.
    if(/\/api\/crm\/prospects\/email-open\//i.test(url))return full;

    let cid=seen.get(url);
    if(!cid){
      cid='duit-inline-'+(++n);
      seen.set(url,cid);
      let filename='imagem-'+n+'.jpg';
      try{
        const u=new URL(url);
        const base=decodeURIComponent((u.pathname.split('/').pop()||'').trim());
        if(base&&/\.[a-z0-9]{2,5}$/i.test(base))filename=base;
        else if(/logo/i.test(u.pathname))filename='duit-logo.png';
        else if(/assinatura/i.test(u.pathname))filename='duit-assinatura.png';
      }catch(_){}
      attachments.push({path:url,filename,content_id:cid});
    }
    return '<img'+before+' src="cid:'+cid+'"'+after+'>';
  });

  return {html:next,attachments};
}

/* ---------- Entrega ---------- */
async function sendViaResend({ to, subject, text, html, attachments = [], idempotencyKey, replyTo }) {
  if (!RESEND_API_KEY) return { sent:false, status:'not_configured', id:null, error:'RESEND_API_KEY em falta' };
  const payload = { from: EMAIL_FROM, to: [to], subject };
  if (replyTo) payload.reply_to = replyTo;
  if (text) payload.text = text;
  if (html) payload.html = html;
  if (Array.isArray(attachments) && attachments.length) payload.attachments = attachments;
  try {
    const r=await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify(payload),
    });
    const raw=await r.text().catch(()=>'');
    let data={}; try{data=raw?JSON.parse(raw):{}}catch(_){}
    if (!r.ok) {
      console.warn(`[email] Resend falhou (${r.status}): ${raw}`);
      return { sent:false, status:'failed', id:null, error:data?.message||raw||`HTTP ${r.status}` };
    }
    return { sent:true, status:'sent', id:data?.id||null, error:null };
  } catch (e) {
    console.warn('[email] Resend erro:', e.message);
    return { sent:false, status:'failed', id:null, error:e.message };
  }
}

async function listResendEmails(limit=500) {
  const readKey=process.env.RESEND_READ_API_KEY||RESEND_API_KEY;
  if (!readKey) return [];
  const wanted=Math.max(1,Math.min(500,Number(limit)||500)),all=[];
  let after='';
  try {
    while(all.length<wanted){
      const pageSize=Math.min(100,wanted-all.length);
      const url='https://api.resend.com/emails?limit='+pageSize+(after?'&after='+encodeURIComponent(after):'');
      const r=await fetch(url,{headers:{'Authorization':'Bearer '+readKey},signal:AbortSignal.timeout(6000)});
      if(!r.ok)break;
      const data=await r.json().catch(()=>null);
      const rows=Array.isArray(data?.data)?data.data:[];
      if(!rows.length)break;
      all.push(...rows);
      if(!data?.has_more)break;
      after=String(rows[rows.length-1]?.id||'');
      if(!after)break;
    }
    return all;
  } catch(e) {
    console.warn('[email] Resend list erro:',e.message);
    return all;
  }
}

async function deliver(db, { to, subject, body, html, user_id = null, kind = 'generic', force = false, fileAttachments = [], idempotencyKey, replyTo }) {
  const withUnsubscribe = addUnsubscribe(to, body, html);
  body = withUnsubscribe.body;
  html = withUnsubscribe.html;
  const line = `[EMAIL → ${to}] ${subject}`;
  console.log('\n' + '━'.repeat(Math.min(line.length, 80)));
  console.log(line);
  if (body) console.log(body.split('\n').map(l => '  ' + l).join('\n'));
  console.log('━'.repeat(Math.min(line.length, 80)) + '\n');

  // Respeita unsubscribe e preferência de notificações.
  // Emails críticos de conta/segurança continuam disponíveis mesmo após unsubscribe.
  let suppressed = false;
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS email_unsubscribes (
      email TEXT PRIMARY KEY COLLATE NOCASE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
    const unsubscribed = db.prepare(
      `SELECT 1 FROM email_unsubscribes WHERE lower(trim(email))=lower(trim(?)) LIMIT 1`
    ).get(String(to || '').trim());
    const criticalKinds = new Set(['password_reset','welcome','prospect_opt_out_confirmation']);
    if (unsubscribed && !criticalKinds.has(String(kind || ''))) suppressed = true;
  } catch (e) { /* não bloquear envio por erro de leitura da preferência */ }
  if (!force && user_id) {
    try {
      const u = db.prepare(`SELECT notifications_enabled FROM users WHERE id=?`).get(user_id);
      if (u && u.notifications_enabled === 0) suppressed = true;
    } catch (e) { /* coluna pode não existir antes da migração */ }
  }

  try {
    db.prepare(
      `INSERT INTO notifications (user_id, kind, to_email, subject, body)
       VALUES (?, ?, ?, ?, ?)`
    ).run(user_id, kind, to, (suppressed ? '[SUPRIMIDO] ' : '') + subject, body || '');
  } catch (e) { /* tabela pode não existir na 1ª boot */ }

  if (suppressed) {
    console.log(`[email] suprimido (utilizador desativou notificações): ${to}`);
    return {sent:false,status:'suppressed',id:null,error:null};
  }

  let attachments=Array.isArray(fileAttachments)?fileAttachments:[];
  if(String(kind||'')==='prospect_outreach'&&html){
    const inlined=inlineRemoteImages(html);
    html=inlined.html;
    attachments=attachments.concat(inlined.attachments);
  }

  return await sendViaResend({ to, subject, text: body || '', html: html || '', attachments, idempotencyKey, replyTo });
}

/* ---------- Templates (tratamento formal — você) ---------- */
const T = {
  announcement: ({subject, content}) => {
    const title = String(subject || '').trim();
    const text = String(content || '').trim();
    return {
      subject: title,
      body: text + '\n\nCumprimentos,\nNuno Alho — DUIT',
      html: layout({eyebrow:'Comunicação',title,paragraphs:text.split(/\r?\n\s*\r?\n/).map(p=>escapeHtml(p).replace(/\r?\n/g,'<br>'))})
    };
  },
  fizDocument: ({kind,number,sandbox=false,name}) => {
    const labels={INVOICE:'Fatura',RECEIPT:'Recibo',CREDIT_NOTE:'Nota de crédito',INVOICE_RECEIPT:'Fatura-recibo'};
    const type=Object.hasOwn(labels,kind)?labels[kind]:'Documento';
    const reference=String(number||'').replace(/[\r\n]+/g,' ').trim();
    const title=type+(reference?' '+reference:'');
    const subject=(sandbox?'[TESTE FIZ] ':'')+title+' — DUIT';
    const greeting=name&&!sandbox?'Olá '+String(name).trim()+',':'Olá,';
    const intro=sandbox?'Segue em anexo o documento de teste da DUIT, gerado no FIZ. Este documento não tem validade fiscal.':'Segue em anexo o seu documento de faturação da DUIT, em formato PDF.';
    const body=[greeting,'',intro,'',title,'','Cumprimentos,'].join('\n');
    const html=layout({
      eyebrow:sandbox?'Faturação · Teste':'Faturação',
      title,greeting,
      paragraphs:[escapeHtml(intro),'Documento: <strong>'+escapeHtml(title)+'</strong>.']
    });
    return {subject,body,html};
  },

  designPriceConfirmation: (name, interestToken = '', emailTrackingToken = '', options = {}) => {
    const followup=options?.variant==='cta_followup';
    const first = String(name || '').trim().split(/\s+/)[0] || '';
    const greeting = 'Olá' + (first ? ' ' + first : '') + ',';
    const subject = followup ? String(options.subject||'DUIT Design — quer dar o próximo passo?').trim() : 'DUIT Design — 30% de desconto no primeiro mês';
    const trackPriceEmail = /^[a-f0-9]{48}$/.test(interestToken) && /^[a-f0-9]{48}$/.test(emailTrackingToken);
    const ctaUrl = (followup&&options.ctaUrl) ? String(options.ctaUrl) : (trackPriceEmail ? PORTAL_URL + '/api/public/duit-design-email-click/' + encodeURIComponent(emailTrackingToken) : (/^[a-f0-9]{48}$/.test(interestToken) ? PORTAL_URL + '/duit-design-interesse.html?token=' + encodeURIComponent(interestToken) : 'mailto:info@duit.pt?subject=' + encodeURIComponent('Quero avançar com DUIT Design')));
    const benefits = [
      ['Um único valor mensal', 'Sem packs de horas, orçamentos individuais ou pagamentos por cada trabalho abrangido pelo acompanhamento.'],
      ['Um designer que conhece a sua marca', 'Contacto direto comigo e continuidade na sua comunicação visual.'],
      ['Design para o dia a dia da empresa', 'Publicações, flyers, cartazes, banners e outros materiais gráficos para digital e impressão.'],
      ['Das suas ideias ao trabalho final', 'Criação de raiz ou melhoria dos materiais que já produz, incluindo com IA ou Canva.'],
      ['Tudo organizado num só lugar', 'Pedidos, acompanhamento, aprovações e ficheiros no portal DUIT.']
    ];
    const scope = 'O serviço destina-se às necessidades gráficas correntes da empresa. Os prazos são acordados em cada pedido; projetos de grande dimensão ou fora do âmbito habitual são avaliados antes de avançar.';
    const intro = followup ? String(options.message||'Já teve oportunidade de visitar a nossa página DUIT Design. Quer avançar com o seu designer por um valor mensal? A oferta de adesão continua disponível.').trim() : 'Obrigado pelo interesse na DUIT Design. Ter um designer para a sua empresa é mais simples do que imagina.';
    const close = followup ? 'Quer avançar? Veja as condições da oferta e confirme a adesão no botão abaixo.' : (/^[a-f0-9]{48}$/.test(interestToken) ? 'Está pronto para ter o seu designer? Na página seguinte pode confirmar o interesse e aceitar as condições da oferta ou esclarecer dúvidas.' : 'Quer avançar ou esclarecer alguma dúvida? Entre em contacto comigo, sem compromisso.');
    const body = [
      greeting, '', intro, '',
      'Oferta de adesão: 30% de desconto no primeiro mês.',
      'Primeiro mês: 84 € + IVA (em vez de 120 €).',
      'Compromisso mínimo de dois meses. Segundo mês e seguintes: 120 €/mês + IVA.',
      ...(followup ? [] : [
        'O que está incluído:', '',
        ...benefits.map(([heading, detail]) => '✓ ' + heading + '\n' + detail),
        '', scope, ''
      ]),
      close, '', (followup ? 'Ver a oferta e confirmar interesse: ' : 'Quero ter o meu designer: ') + ctaUrl, '',
      ...(followup ? [] : ['Tem um negócio para gerir. Do design trato eu.', '']),
      'Cumprimentos,', 'Nuno · DUIT', 'info@duit.pt'
    ].join('\n');
    const priceCard = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFD200" style="background:#FFD200;border-radius:12px;">
      <tr><td style="padding:24px;color:#0a0a0a;">
        <div style="font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;">Oferta de adesão · 30% de desconto</div>
        <div style="font-family:Montserrat,Arial,Helvetica,sans-serif;font-size:52px;font-weight:800;line-height:1.15;margin:7px 0;">84 € <span style="font-size:16px;font-weight:600;">no primeiro mês</span></div>
        <div style="font-size:15px;margin-bottom:8px;"><s>120 €</s></div>
        <div style="font-size:14px;line-height:1.5;margin:0 0 8px;"><strong>Compromisso mínimo de dois meses.</strong> A partir do segundo mês: 120 €/mês.</div>
        <div style="font-size:12px;line-height:1.5;margin:0 0 8px;">Todos os valores acrescem de IVA à taxa legal em vigor.</div>
        <div style="font-size:14px;line-height:1.5;">Sem contar horas. Sem pedir orçamentos para cada trabalho incluído.</div>
      </td></tr></table>`;
    const benefitRows = benefits.map(([heading, detail]) =>
      `<tr><td width="24" valign="top" style="padding:11px 8px 11px 0;color:#8b7200;font-weight:800;font-size:17px;">✓</td><td valign="top" style="padding:11px 0;border-bottom:1px solid #ece9e2;font-size:14px;line-height:1.5;color:#555;"><strong style="display:block;color:#111;font-size:15px;margin-bottom:3px;">${escapeHtml(heading)}</strong>${escapeHtml(detail)}</td></tr>`
    ).join('');
    const baseHtml = layout({
      eyebrow: 'DUIT Design',
      title: followup ? subject : 'Tem um negócio para gerir. Do design trato eu.',
      greeting,
      paragraphs: [
        followup ? escapeHtml(intro).replace(/\r?\n/g,'<br>') : intro,
        priceCard,
        ...(followup ? [] : [
          '<strong style="font-family:Montserrat,Arial,Helvetica,sans-serif;font-size:20px;color:#111;">O que ganha com a DUIT Design?</strong><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' + benefitRows + '</table>',
          '<span style="font-size:12px;color:#6b6761;line-height:1.5;">' + escapeHtml(scope) + '</span>'
        ]),
        close
      ],
      ctaLabel: followup ? 'QUERO AVANÇAR COM A OFERTA →' : 'Quero ter o meu designer →',
      ctaUrl
    });
    // Brand only this auto-response, preserving other emails.
    const html = baseHtml
      .replace('</head>', "<link rel=\"preconnect\" href=\"https://fonts.googleapis.com\"><link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin><link href=\"https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800;900&amp;family=Poppins:wght@400;500;600;700;800;900&amp;display=swap\" rel=\"stylesheet\"><style>@media only screen and (max-width:620px){.duit-email-content{padding:24px 20px!important}.duit-email-title{font-size:28px!important}.duit-email-shell{width:100%!important}}</style></head>")
      .replace("font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Space Grotesk',Helvetica,Arial,sans-serif", "font-family:Poppins,Arial,Helvetica,sans-serif")
      .replace("font-family:'Clash Display',-apple-system,sans-serif; font-size:26px; font-weight:700", "font-family:Montserrat,Arial,Helvetica,sans-serif; font-size:34px; font-weight:800")
      .replace('style="padding:0 0 22px 0; font-family:', 'class="duit-email-title" style="padding:0 0 22px 0; font-family:')
      .replace('width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px; background:#ffffff', 'class="duit-email-shell" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px; background:#ffffff')
      .replace('style="padding:40px;"', 'class="duit-email-content" style="padding:40px;"')
      .replace('background:#0a0a0a; padding:28px 40px;', 'background:#ffffff; padding:28px 40px;')
      .replace(LOGO_URL, PORTAL_URL+'/logo-proposta.png')
      .replaceAll('#ffd60a','#FFD200')
      .replaceAll('#f5f3ef','#f7f7f7')
      .replace('font-weight:700; text-decoration:none; padding:14px 28px;', 'font-family:Montserrat,Arial,Helvetica,sans-serif; font-weight:700; text-decoration:none; padding:14px 28px;')
      .replace('DUIT</strong> — Design com método','DUIT</strong> — Design? We DUIT.');
    const pixel = trackPriceEmail ? '<img src="'+PORTAL_URL+'/api/public/duit-design-email-open/'+encodeURIComponent(emailTrackingToken)+'.gif" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">' : '';
    const trackedHtml = pixel ? (/<\/body>/i.test(html) ? html.replace(/<\/body>/i, pixel+'</body>') : html+pixel) : html;
    return { subject, body, html:trackedHtml };
  },

  designLeadConfirmation: (name, lpLabel='DUIT Design') => {
    const first=String(name||'').trim().split(/\s+/)[0]||'';
    const label=String(lpLabel||'DUIT Design').trim();
    const subject='Recebemos o seu pedido — '+label;
    const body=[
      'Olá'+(first?' '+first:'')+',',
      '',
      'Recebi o seu pedido.',
      'Vou analisar a informação enviada e entrarei em contacto consigo para perceber melhor o que precisa.',
      '',
      'Até breve,',
      'Nuno · DUIT'
    ].join('\n');
    const html=layout({
      eyebrow: label,
      title: 'Pedido recebido.',
      greeting: 'Olá'+(first?' '+first:'')+',',
      paragraphs: [
        'Recebi o seu pedido.',
        'Vou analisar a informação enviada e entrarei em contacto consigo para perceber melhor o que precisa.'
      ]
    });
    return {subject,body,html};
  },

  prospectOptOut: (name) => {
    const first = String(name || '').trim().split(/\s+/)[0] || '';
    const subject = 'Confirmação de remoção — DUIT';
    const body =
`Olá${first ? ' ' + first : ''},

Confirmamos a remoção do seu contacto da nossa lista de prospeção/comunicação.

Não receberá novas comunicações comerciais da DUIT.

Obrigado pela indicação.

Cumprimentos,`;
    const html = layout({
      eyebrow: 'Preferências de contacto',
      title: 'Contacto removido',
      greeting: `Olá${first ? ' ' + first : ''},`,
      paragraphs: [
        'Confirmamos a remoção do seu contacto da nossa lista de prospeção/comunicação.',
        'Não receberá novas comunicações comerciais da DUIT.',
        'Obrigado pela indicação.',
      ],
    });
    return { subject, body, html };
  },

  welcome: (name, email, password) => {
    const first = (name || '').split(' ')[0] || '';
    const subject = `Bem-vindo à DUIT — a sua conta foi criada`;
    const body =
`Caro(a) ${name},

A sua conta no portal DUIT encontra-se pronta.

Credenciais de acesso:
→ Email: ${email}
→ Palavra-passe: ${password}

Por favor, aceda ao portal em ${PORTAL_URL} e altere a palavra-passe no primeiro acesso, através da secção Perfil.

Para qualquer esclarecimento adicional, agradecemos que responda diretamente a este email.

Cumprimentos,`;
    const html = layout({
      eyebrow: 'Conta criada',
      title: `Bem-vindo à DUIT${first ? ', ' + first : ''}.`,
      greeting: `Caro(a) ${name},`,
      paragraphs: [
        'A sua conta no portal encontra-se pronta. A partir deste momento poderá acompanhar num só local as suas <strong>subscrições</strong>, <strong>projetos</strong>, <strong>calendário editorial</strong>, <strong>orçamentos</strong> e <strong>pedidos de suporte</strong>.',
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 8px 0; background:#fafaf8; border:1px solid #ece9e2; border-radius:10px;">
          <tr><td style="padding:14px 18px; font-size:14px; color:#0a0a0a;">
            <div style="color:#8b8680; font-size:11px; text-transform:uppercase; letter-spacing:0.12em; margin-bottom:6px;">Credenciais de acesso</div>
            <div style="line-height:1.9;">
              <strong style="display:inline-block; width:110px;">Email</strong> ${escapeHtml(email)}<br>
              <strong style="display:inline-block; width:110px;">Palavra-passe</strong> <code style="background:#ffd60a; padding:2px 8px; border-radius:4px; font-family:'SF Mono',Monaco,Consolas,monospace; font-size:13px; color:#0a0a0a;">${escapeHtml(password)}</code>
            </div>
          </td></tr>
        </table>`,
        'Aconselhamos a alterar a palavra-passe no primeiro acesso, na secção <em>Perfil</em>. Para qualquer esclarecimento adicional, agradecemos que responda diretamente a este email.',
      ],
      ctaLabel: 'Aceder ao portal →',
      ctaUrl: PORTAL_URL,
    });
    return { subject, body, html };
  },

  quoteFirstViewed: (adminName, clientLabel, title, number) => {
    const subject = `Orçamento aberto pelo prospect — ${title} (${number})`;
    const body =
`Caro(a) ${adminName},

O prospect ${clientLabel} acabou de abrir o orçamento "${title}" (referência ${number}) através do link público.

Pode confirmar o histórico de visualizações no painel de Prospects.

Cumprimentos,`;
    const html = layout({
      eyebrow: 'Orçamento aberto',
      title: `${clientLabel} abriu "${title}"`,
      greeting: `Caro(a) ${adminName},`,
      paragraphs: [
        `O prospect <strong>${escapeHtml(clientLabel)}</strong> acabou de abrir o orçamento <strong>${escapeHtml(title)}</strong> (referência ${escapeHtml(number)}) através do link público.`,
        'Pode confirmar o histórico de visualizações no painel de Prospects.',
      ],
      ctaLabel: 'Abrir painel →',
      ctaUrl: PORTAL_URL + '/admin.html',
    });
    return { subject, body, html };
  },

  quoteSentProspect: (name, title, number, subtotal, iva, total, validUntil, publicToken) => {
    const link = `${PORTAL_URL}/quote.html?token=${encodeURIComponent(publicToken)}`;
    const subject = `Orçamento DUIT — ${title} (Nº ${number})`;
    const body =
`Caro(a) ${name},

Apresentamos a proposta solicitada à DUIT — referência ${number}.

Título: ${title}${validUntil ? `
Válido até: ${validUntil}` : ''}

Para consultar o detalhe completo da proposta, valores e condições, e para aceitar ou rejeitar, aceda à ligação abaixo. A ligação é pessoal e está associada apenas a este orçamento.

${link}

Cumprimentos,`;
    const html = layout({
      eyebrow: 'Proposta DUIT',
      title: `${title}`,
      greeting: `Caro(a) ${name},`,
      paragraphs: [
        `Apresentamos a proposta solicitada à DUIT — referência <strong>${escapeHtml(number)}</strong>.`,
        ...(validUntil ? [`Proposta válida até <strong>${escapeHtml(validUntil)}</strong>.`] : []),
        'No link abaixo encontra o detalhe completo da proposta, os valores discriminados (com IVA à taxa de 23%) e os botões para aceitar ou rejeitar. A ligação é pessoal e dá-lhe acesso direto a este orçamento — sem necessidade de criar conta.',
      ],
      ctaLabel: 'Consultar orçamento →',
      ctaUrl: link,
    });
    return { subject, body, html };
  },

  quoteSent: (name, title, number, subtotal, iva, total, validUntil) => {
    const subject = `Novo orçamento — ${title} (Nº ${number})`;
    const body =
`Caro(a) ${name},

Encontra-se disponível para consulta um novo orçamento no seu portal DUIT.

Referência: ${number}
Título: ${title}${validUntil ? `
Válido até: ${validUntil}` : ''}

Para consultar o detalhe completo, valores e condições, e responder com aceitação ou rejeição, aceda ao seu portal em ${PORTAL_URL}

Cumprimentos,`;
    const html = layout({
      eyebrow: 'Novo orçamento',
      title: `${title}`,
      greeting: `Caro(a) ${name},`,
      paragraphs: [
        `Encontra-se disponível para consulta um novo orçamento no seu portal DUIT (referência <strong>${escapeHtml(number)}</strong>).`,
        ...(validUntil ? [`Proposta válida até <strong>${escapeHtml(validUntil)}</strong>.`] : []),
        'No portal encontra o detalhe completo da proposta, com os valores discriminados (IVA à taxa de 23% incluído), e poderá responder com aceitação ou rejeição. Caso opte por rejeitar, agradecemos que indique brevemente o motivo, para que possamos preparar uma alternativa adequada.',
      ],
      ctaLabel: 'Consultar orçamento →',
      ctaUrl: PORTAL_URL,
    });
    return { subject, body, html };
  },

  quoteResponded: (adminName, client, title, number, status, reason) => {
    const accepted = status === 'accepted';
    const subject = accepted
      ? `Orçamento aceite — ${title} (${number})`
      : `Orçamento rejeitado — ${title} (${number})`;
    const body =
`Caro(a) ${adminName},

${accepted
  ? `O cliente ${client} aceitou o orçamento "${title}" (referência ${number}).`
  : `O cliente ${client} rejeitou o orçamento "${title}" (referência ${number}).${reason ? `

Motivo indicado pelo cliente:
"${reason}"` : ''}`}

${accepted
  ? 'Pode avançar com a execução. O orçamento está marcado como aceite no portal.'
  : 'Poderá rever a proposta e reenviar uma nova versão a partir do portal.'}

Cumprimentos,`;
    const html = layout({
      eyebrow: accepted ? 'Orçamento aceite' : 'Orçamento rejeitado',
      title: accepted
        ? `${client} aceitou "${title}"`
        : `${client} rejeitou "${title}"`,
      greeting: `Caro(a) ${adminName},`,
      paragraphs: accepted
        ? [
            `O cliente <strong>${escapeHtml(client)}</strong> aceitou o orçamento <strong>${escapeHtml(title)}</strong> (referência ${escapeHtml(number)}).`,
            'Pode avançar com a execução. O orçamento está marcado como aceite no portal.',
          ]
        : [
            `O cliente <strong>${escapeHtml(client)}</strong> rejeitou o orçamento <strong>${escapeHtml(title)}</strong> (referência ${escapeHtml(number)}).`,
            ...(reason ? [`<div style="background:#fafaf8; border-left:3px solid #ff3b30; padding:14px 18px; border-radius:6px; color:#2a2a2a; font-style:italic; line-height:1.6;"><strong style="font-style:normal; color:#0a0a0a;">Motivo do cliente:</strong><br>${escapeHtml(reason)}</div>`] : []),
            'Poderá rever a proposta e reenviar uma nova versão a partir do portal.',
          ],
      ctaLabel: 'Abrir orçamento →',
      ctaUrl: PORTAL_URL,
    });
    return { subject, body, html };
  },

  quoteResent: (name, title, number, subtotal, iva, total, validUntil) => {
    const subject = `Orçamento revisto — ${title} (${number})`;
    const body =
`Caro(a) ${name},

Foi preparada uma nova versão do orçamento "${title}" (referência ${number}) com base no seu feedback.${validUntil ? `

Válido até: ${validUntil}` : ''}

Convidamo-lo(a) a consultar a nova proposta — com o detalhe completo e os valores atualizados — em ${PORTAL_URL}

Cumprimentos,`;
    const html = layout({
      eyebrow: 'Orçamento revisto',
      title: `${title} — nova versão`,
      greeting: `Caro(a) ${name},`,
      paragraphs: [
        `Foi preparada uma nova versão do orçamento <strong>${escapeHtml(title)}</strong> (referência ${escapeHtml(number)}) com base no feedback partilhado.`,
        ...(validUntil ? [`Nova validade: <strong>${escapeHtml(validUntil)}</strong>.`] : []),
        'No portal encontra a nova versão com os valores atualizados (IVA à taxa de 23% incluído) e poderá responder com aceitação ou rejeição.',
      ],
      ctaLabel: 'Consultar nova versão →',
      ctaUrl: PORTAL_URL,
    });
    return { subject, body, html };
  },

  projectCreated: (name, project, stage, deadline, description) => {
    const subject = `Novo projeto criado — "${project}"`;
    const body =
`Caro(a) ${name},

Foi criado um novo projeto no seu portal DUIT: "${project}".

Fase inicial: ${stage}${deadline ? `
Entrega prevista: ${deadline}` : ''}${description ? `

Descrição:
${description}` : ''}

Poderá acompanhar o estado do projeto, consultar ficheiros e mockups, e enviar notas em ${PORTAL_URL}

Cumprimentos,`;
    const html = layout({
      eyebrow: 'Novo projeto',
      title: `"${project}" — projeto criado`,
      greeting: `Caro(a) ${name},`,
      paragraphs: [
        `Informamos que foi criado um novo projeto no seu portal DUIT: <strong>${escapeHtml(project)}</strong>.`,
        `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 4px 0;">
          <tr><td style="padding:4px 14px 4px 0; color:#8b8680; font-size:13px; vertical-align:top;">Fase inicial</td>
              <td style="padding:4px 0; font-size:14px; color:#0a0a0a;"><strong>${escapeHtml(stage)}</strong></td></tr>
          ${deadline ? `<tr><td style="padding:4px 14px 4px 0; color:#8b8680; font-size:13px; vertical-align:top;">Entrega</td>
              <td style="padding:4px 0; font-size:14px; color:#0a0a0a;">${escapeHtml(deadline)}</td></tr>` : ''}
        </table>`,
        ...(description ? [`<div style="background:#fafaf8; border-left:3px solid #ffd60a; padding:14px 18px; border-radius:6px; color:#2a2a2a; font-style:italic; line-height:1.6;">${escapeHtml(description)}</div>`] : []),
        'No portal poderá acompanhar o estado do projeto, consultar ficheiros e mockups, e enviar notas para a equipa.',
      ],
      ctaLabel: 'Abrir projeto →',
      ctaUrl: PORTAL_URL,
    });
    return { subject, body, html };
  },

  projectStatus: (name, project, stage, msg) => {
    const subject = `Projeto "${project}" — agora em ${stage}`;
    const body =
`Caro(a) ${name},

Informamos que o seu projeto "${project}" mudou de fase: encontra-se agora em ${stage}.
${msg ? '\n' + msg + '\n' : ''}
Poderá consultar o andamento completo em ${PORTAL_URL}

Cumprimentos,`;
    const html = layout({
      eyebrow: 'Atualização de projeto',
      title: `"${project}" — ${stage}`,
      greeting: `Caro(a) ${name},`,
      paragraphs: [
        `Informamos que o seu projeto <strong>${escapeHtml(project)}</strong> mudou de fase. Encontra-se agora em <strong style="color:#0a0a0a; background:#ffd60a; padding:2px 8px; border-radius:4px;">${escapeHtml(stage)}</strong>.`,
        ...(msg ? [`<em style="color:#4a4a4a;">${escapeHtml(msg)}</em>`] : []),
        'Poderá consultar o andamento completo, mockups e ficheiros no portal.',
      ],
      ctaLabel: 'Consultar projeto →',
      ctaUrl: PORTAL_URL,
    });
    return { subject, body, html };
  },

  cancelRequest: (client, service) => {
    const subject = `Pedido de cancelamento recebido — ${service}`;
    const body =
`Confirmamos a receção do seu pedido de cancelamento referente a "${service}".

O pedido será analisado e receberá resposta no prazo de 48 horas úteis.
Durante este período, a subscrição mantém-se ativa e todos os serviços funcionam normalmente.

Poderá consultar o estado do pedido em ${PORTAL_URL}

Cumprimentos,`;
    const html = layout({
      eyebrow: 'Pedido recebido',
      title: 'Pedido de cancelamento recebido',
      paragraphs: [
        `Confirmamos a receção do seu pedido de cancelamento referente a <strong>${escapeHtml(service)}</strong>. O pedido será analisado e receberá resposta no prazo de <strong>48 horas úteis</strong>.`,
        'Durante este período, a subscrição mantém-se ativa e todos os serviços funcionam normalmente.',
      ],
      ctaLabel: 'Consultar estado →',
      ctaUrl: PORTAL_URL,
    });
    return { subject, body, html };
  },

  cancelDecision: (name, service, approved) => {
    const subject = approved
      ? `Cancelamento aprovado — ${service}`
      : `Cancelamento não aprovado — ${service}`;
    const body = approved
      ? `Caro(a) ${name},

Informamos que o seu pedido de cancelamento referente a "${service}" foi aprovado. A subscrição deixará de ser renovada.

Agradecemos a confiança depositada na DUIT. Caso volte a necessitar dos nossos serviços, estaremos ao seu inteiro dispor.

Cumprimentos,`
      : `Caro(a) ${name},

De momento não foi possível aprovar o cancelamento referente a "${service}". Entraremos em contacto brevemente para apresentar alternativas que possam ir ao encontro das suas necessidades.

Cumprimentos,`;
    const html = layout({
      eyebrow: approved ? 'Cancelamento aprovado' : 'Cancelamento não aprovado',
      title: approved
        ? `"${service}" foi cancelado`
        : `"${service}" — não foi possível cancelar`,
      greeting: `Caro(a) ${name},`,
      paragraphs: approved
        ? [
            `Informamos que o seu pedido de cancelamento referente a <strong>${escapeHtml(service)}</strong> foi aprovado. A subscrição deixará de ser renovada.`,
            'Agradecemos a confiança depositada na DUIT. Caso volte a necessitar dos nossos serviços, estaremos ao seu inteiro dispor.',
          ]
        : [
            `De momento não foi possível aprovar o cancelamento referente a <strong>${escapeHtml(service)}</strong>. Entraremos em contacto brevemente para apresentar alternativas que possam ir ao encontro das suas necessidades.`,
          ],
      ctaLabel: 'Aceder ao portal →',
      ctaUrl: PORTAL_URL,
    });
    return { subject, body, html };
  },

  mockupReady: (name, title) => {
    const subject = `Novo mockup para aprovação — ${title}`;
    const body =
`Caro(a) ${name},

Informamos que se encontra disponível uma nova versão de "${title}" para a sua aprovação.

Convidamo-lo(a) a aceder ao portal em ${PORTAL_URL} para visualizar a proposta e partilhar o seu feedback, ou aprovar a versão apresentada.

Cumprimentos,`;
    const html = layout({
      eyebrow: 'A aguardar aprovação',
      title: `Novo mockup: ${title}`,
      greeting: `Caro(a) ${name},`,
      paragraphs: [
        `Informamos que se encontra disponível uma nova versão de <strong>${escapeHtml(title)}</strong> para a sua aprovação.`,
        'Convidamo-lo(a) a aceder ao portal para visualizar a proposta e partilhar o seu feedback, ou aprovar a versão apresentada.',
      ],
      ctaLabel: 'Visualizar mockup →',
      ctaUrl: PORTAL_URL,
    });
    return { subject, body, html };
  },

  passwordReset: (name, resetUrl) => {
    const subject = `Recuperação da palavra-passe — Portal DUIT`;
    const body =
`Caro(a) ${name},

Recebemos um pedido de recuperação da palavra-passe associada à sua conta no portal DUIT.

Para definir uma nova palavra-passe, aceda à seguinte ligação:
${resetUrl}

A ligação é válida durante 1 hora e só pode ser utilizada uma vez.

Caso não tenha sido o(a) próprio(a) a solicitar esta alteração, ignore este email — a palavra-passe atual mantém-se inalterada.

Cumprimentos,`;
    const html = layout({
      eyebrow: 'Recuperação de acesso',
      title: 'Definir nova palavra-passe',
      greeting: `Caro(a) ${name},`,
      paragraphs: [
        'Recebemos um pedido de recuperação da palavra-passe associada à sua conta no portal DUIT.',
        'A ligação abaixo é válida durante <strong>1 hora</strong> e só pode ser utilizada uma vez.',
        'Caso não tenha sido o(a) próprio(a) a solicitar esta alteração, agradecemos que ignore este email — a palavra-passe atual mantém-se inalterada.',
      ],
      ctaLabel: 'Definir nova palavra-passe →',
      ctaUrl: resetUrl,
    });
    return { subject, body, html };
  },

  projectMessage: (recipientName, project, authorLabel, body) => {
    const isAdminAuthor = authorLabel === 'DUIT';
    const subject = isAdminAuthor
      ? `Nova nota da DUIT — projeto "${project}"`
      : `Nova nota do cliente — projeto "${project}"`;
    const txt =
`Caro(a) ${recipientName},

${isAdminAuthor ? 'A equipa DUIT' : `O cliente (${authorLabel})`} deixou uma nova nota no projeto "${project}":

"${body}"

Poderá consultar e responder no portal: ${PORTAL_URL}

Cumprimentos,`;
    const html = layout({
      eyebrow: 'Nota de projeto',
      title: `Nova nota — ${project}`,
      greeting: `Caro(a) ${recipientName},`,
      paragraphs: [
        isAdminAuthor
          ? `A equipa <strong>DUIT</strong> deixou uma nova nota no projeto <strong>${escapeHtml(project)}</strong>:`
          : `O cliente <strong>${escapeHtml(authorLabel)}</strong> deixou uma nova nota no projeto <strong>${escapeHtml(project)}</strong>:`,
        `<div style="background:#fafaf8; border-left:3px solid #ffd60a; padding:14px 18px; border-radius:6px; color:#2a2a2a; font-style:italic; line-height:1.6;">${escapeHtml(body)}</div>`,
        'Poderá consultar e responder no portal.',
      ],
      ctaLabel: 'Abrir projeto →',
      ctaUrl: PORTAL_URL,
    });
    return { subject, body: txt, html };
  },

  postsCleared: (name, month) => {
    const subject = `Calendário editorial de ${month} — atualização`;
    const body =
`Caro(a) ${name},

Informamos que o calendário editorial referente a ${month} foi redefinido. Encontramo-nos a preparar uma nova proposta alinhada com a conversa mais recente.

Assim que estiver pronta, receberá notificação para aprovação no portal.

Cumprimentos,`;
    const html = layout({
      eyebrow: 'Calendário editorial',
      title: `${month} — calendário redefinido`,
      greeting: `Caro(a) ${name},`,
      paragraphs: [
        `Informamos que o calendário editorial referente a <strong>${escapeHtml(month)}</strong> foi redefinido. Encontramo-nos a preparar uma nova proposta alinhada com a conversa mais recente.`,
        'Assim que estiver pronta, receberá notificação para aprovação no portal.',
      ],
      ctaLabel: 'Consultar calendário →',
      ctaUrl: PORTAL_URL,
    });
    return { subject, body, html };
  },

  duitStartMultibanco: (name, entity, reference, amount) => {
    const subject='DUIT Start — dados para pagamento';
    const body=`Olá ${name||''},

Recebemos o seu briefing DUIT Start. Para concluir, efetue o pagamento por Multibanco:

Entidade: ${entity}
Referência: ${reference}
Valor: ${amount} €

Assim que o pagamento for confirmado, começamos a preparar a sua apresentação.

Cumprimentos,`;
    const html=layout({eyebrow:'DUIT Start · Pagamento',title:'Dados para pagamento',greeting:`Olá ${name||''},`,paragraphs:[
      'Recebemos o seu briefing DUIT Start. Para concluir, efetue o pagamento através dos seguintes dados:',
      `<div style="background:#fafaf8;border:1px solid #ece9e2;border-radius:10px;padding:16px 18px;line-height:1.8"><span style="color:#8b8680;font-size:11px">ENTIDADE</span><br><strong style="font-size:19px">${escapeHtml(entity)}</strong><br><span style="color:#8b8680;font-size:11px">REFERÊNCIA</span><br><strong style="font-size:19px">${escapeHtml(reference)}</strong><br><span style="color:#8b8680;font-size:11px">VALOR</span><br><strong style="font-size:19px">${escapeHtml(amount)} €</strong></div>`,
      'Assim que o pagamento for confirmado, começamos a preparar a sua apresentação.'
    ]}); return {subject,body,html};
  },
  duitStartMonthlyMultibanco: (name, planName, entity, reference, amount) => {
    const subject='DUIT — dados de pagamento da primeira mensalidade';
    const body=`Olá ${name||''},

A sua adesão ao Plano ${planName} ficou registada.

Para concluir a primeira mensalidade, utilize os seguintes dados Multibanco:

Entidade: ${entity}
Referência: ${reference}
Valor: ${amount} €

Assim que o pagamento for confirmado, a adesão fica concluída e receberá os dados de acesso ao Portal DUIT.

Cumprimentos,`;
    const html=layout({eyebrow:'Adesão mensal · Pagamento',title:'Dados para pagamento',greeting:`Olá ${name||''},`,paragraphs:[
      `A sua adesão ao <strong>Plano ${escapeHtml(planName)}</strong> ficou registada. Para concluir a primeira mensalidade, utilize os seguintes dados Multibanco:`,
      `<div style="background:#fafaf8;border:1px solid #ece9e2;border-radius:10px;padding:16px 18px;line-height:1.8"><span style="color:#8b8680;font-size:11px">ENTIDADE</span><br><strong style="font-size:19px">${escapeHtml(entity)}</strong><br><span style="color:#8b8680;font-size:11px">REFERÊNCIA</span><br><strong style="font-size:19px">${escapeHtml(reference)}</strong><br><span style="color:#8b8680;font-size:11px">VALOR</span><br><strong style="font-size:19px">${escapeHtml(amount)} €</strong></div>`,
      'Assim que o pagamento for confirmado, a adesão fica concluída e receberá os dados de acesso ao Portal DUIT.'
    ]}); return {subject,body,html};
  },

  duitStartPaid: (name, amount) => {
    const subject='DUIT Start — pagamento confirmado';
    const body=`Olá ${name||''},

O pagamento de ${amount} € do seu DUIT Start foi confirmado.

Já temos o seu briefing e está tudo pronto para começarmos. A partir daqui, é connosco.

Assim que a sua apresentação estiver pronta, receberá um novo email.

Cumprimentos,`;
    const html=layout({eyebrow:'DUIT Start',title:'Pagamento confirmado ✓',greeting:`Olá ${name||''},`,paragraphs:[
      `O pagamento de <strong>${escapeHtml(amount)} €</strong> do seu DUIT Start foi confirmado.`,
      'Já temos o seu briefing e está tudo pronto para começarmos. <strong>A partir daqui, é connosco.</strong>',
      'Assim que a sua apresentação estiver pronta, receberá um novo email.'
    ]}); return {subject,body,html};
  },
  duitStartReady: (name, url) => {
    const subject='O seu DUIT Start está pronto';
    const body=`Olá ${name||''},

A sua apresentação DUIT Start está pronta.

Pode vê-la aqui: ${url}

Cumprimentos,`;
    const html=layout({eyebrow:'DUIT Start',title:'A sua apresentação está pronta.',greeting:`Olá ${name||''},`,paragraphs:[
      'A sua apresentação <strong>DUIT Start está pronta.</strong>',
      'Preparámos os três conteúdos com design e texto pensados para a sua empresa. Pode agora consultar a apresentação final.'
    ],ctaLabel:'Ver apresentação →',ctaUrl:url}); return {subject,body,html};
  },

  siteLeadConfirmation: (name, area) => {
    const first=(name||'').split(' ')[0]||'';
    const subject='Recebemos o seu contacto — DUIT';
    const body=`Olá ${first},

Recebemos o seu contacto através do site da DUIT${area?' sobre '+area:''}.

Vamos analisar o seu pedido e entraremos em contacto consigo brevemente.

Cumprimentos,`;
    const html=layout({
      eyebrow:'Contacto DUIT',
      title:'Recebemos o seu contacto.',
      greeting:`Olá ${first},`,
      paragraphs:[
        `Recebemos o seu contacto através do site da DUIT${area?' sobre <strong>'+escapeHtml(area)+'</strong>':''}.`,
        'Vamos analisar o seu pedido e entraremos em contacto consigo brevemente.'
      ]
    });
    return {subject,body,html};
  },

  duitStartLeadConfirmation: (name, url) => {
    const first=(name||'').split(' ')[0]||'';
    const subject='Recebemos o seu pedido — DUIT Start';
    const body=`Olá ${first},

Recebemos o seu pedido DUIT Start.

O próximo passo é indicar-nos o essencial sobre a comunicação da sua empresa para podermos começar.

Continuar: ${url}

Até já,
DUIT`;
    const html=layout({
      eyebrow:'DUIT Start',
      title:'Pedido recebido.',
      greeting:`Olá ${first},`,
      paragraphs:[
        'Recebemos o seu pedido <strong>DUIT Start</strong>.',
        'O próximo passo é indicar-nos o essencial sobre a comunicação da sua empresa para podermos começar.'
      ],
      ctaLabel:'Continuar DUIT Start →',
      ctaUrl:url
    });
    return {subject,body,html};
  },

  duitStartProposal: (name, url) => {
    const subject = 'As redes ficaram para depois?';
    const body = `Olá,

Já publicou com frequência, depois parou… ou vai publicando quando consegue?

Não se desgaste com mais uma tarefa que precisa de acompanhamento diário para dar resultados.

A DUIT ajuda a aliviar essa tarefa e trata das suas redes sociais por si.

Por isso criámos o DUIT Start: uma forma simples de experimentar primeiro e perceber como podemos trabalhar a comunicação da sua empresa.

Veja como podemos tornar isto mais simples para si. 🙂

3 conteúdos completos · Design + texto · Feito para a sua empresa · Sem fidelização
DUIT Start: 9,99 € — pagamento único
Se depois avançar para um plano mensal, recebe 10 € de crédito na primeira mensalidade.

${url}

Cumprimentos,`;

    const html = `<!doctype html>
<html lang="pt">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f5f3ef;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#111;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f3ef;padding:28px 14px;">
<tr><td align="center">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:640px;background-color:#ffffff;border-radius:18px;overflow:hidden;">
  <tr>
    <td style="background:#0a0a0a;padding:24px 30px;border-bottom:4px solid #ffd60a;">
      <img src="${LOGO_URL}" alt="DUIT" width="138" style="display:block;width:138px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none;">
    </td>
  </tr>
  <tr>
    <td style="padding:34px 34px 18px;">
      <div style="font-size:28px;font-weight:800;line-height:1.2;margin-bottom:24px;">As redes ficaram para depois?</div>
      <div style="font-size:15px;line-height:1.72;color:#2a2a2a;">
        <p style="margin:0 0 16px;">Olá,</p>
        <p style="margin:0 0 16px;">Já publicou com frequência, depois parou… ou vai publicando quando consegue?</p>
        <p style="margin:0 0 16px;">Não se desgaste com mais uma tarefa que precisa de acompanhamento diário para dar resultados.</p>
        <p style="margin:0 0 16px;">A DUIT ajuda a aliviar essa tarefa e trata das suas redes sociais por si.</p>
        <p style="margin:0 0 4px;">Por isso criámos o <strong>DUIT Start</strong>: uma forma simples de experimentar primeiro e perceber como podemos trabalhar a comunicação da sua empresa.</p>
      </div>
    </td>
  </tr>
  <tr>
    <td style="padding:8px 24px 26px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#0f0f0f;border:1px solid #ffd60a;border-radius:18px;">
        <tr><td style="padding:30px 30px 18px;">
          <div style="font-size:10px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#ffd60a;margin-bottom:8px;">A forma mais simples de começar</div>
          <div style="font-size:30px;font-weight:800;color:#fff;line-height:1.15;margin-bottom:10px;">Experimente primeiro.</div>
          <div style="font-size:14px;line-height:1.6;color:#bdbdbd;">Antes de assumir uma mensalidade, veja como a DUIT pode trabalhar a comunicação da sua empresa.</div>
        </td></tr>
        <tr><td style="padding:0 22px 10px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td width="50%" valign="top" style="padding:7px;">
                <div style="border:1px solid #333;border-radius:12px;padding:16px;min-height:108px;">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;"><tr><td align="center" valign="middle" width="40" height="40" bgcolor="#ffd60a" style="width:40px;height:40px;background:#ffd60a;border-radius:9px;color:#111;font-size:21px;font-weight:800;line-height:40px;">▦</td></tr></table>
                  <div style="color:#fff;font-weight:700;font-size:15px;margin-bottom:5px;">3 conteúdos completos</div>
                  <div style="color:#969696;font-size:12px;line-height:1.5;">Três peças pensadas para mostrar como a sua marca pode comunicar.</div>
                </div>
              </td>
              <td width="50%" valign="top" style="padding:7px;">
                <div style="border:1px solid #333;border-radius:12px;padding:16px;min-height:108px;">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;"><tr><td align="center" valign="middle" width="40" height="40" bgcolor="#ffd60a" style="width:40px;height:40px;background:#ffd60a;border-radius:9px;color:#111;font-size:21px;font-weight:800;line-height:40px;">✎</td></tr></table>
                  <div style="color:#fff;font-weight:700;font-size:15px;margin-bottom:5px;">Design + texto</div>
                  <div style="color:#969696;font-size:12px;line-height:1.5;">Visual e mensagem trabalhados em conjunto, prontos para comunicar.</div>
                </div>
              </td>
            </tr>
            <tr>
              <td width="50%" valign="top" style="padding:7px;">
                <div style="border:1px solid #333;border-radius:12px;padding:16px;min-height:108px;">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;"><tr><td align="center" valign="middle" width="40" height="40" bgcolor="#ffd60a" style="width:40px;height:40px;background:#ffd60a;border-radius:9px;color:#111;font-size:21px;font-weight:800;line-height:40px;">⌂</td></tr></table>
                  <div style="color:#fff;font-weight:700;font-size:15px;margin-bottom:5px;">Feito para a sua empresa</div>
                  <div style="color:#969696;font-size:12px;line-height:1.5;">Nada de modelos genéricos: criamos a partir do seu negócio e objetivos.</div>
                </div>
              </td>
              <td width="50%" valign="top" style="padding:7px;">
                <div style="border:1px solid #333;border-radius:12px;padding:16px;min-height:108px;">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;"><tr><td align="center" valign="middle" width="40" height="40" bgcolor="#ffd60a" style="width:40px;height:40px;background:#ffd60a;border-radius:9px;color:#111;font-size:21px;font-weight:800;line-height:40px;">↻</td></tr></table>
                  <div style="color:#fff;font-weight:700;font-size:15px;margin-bottom:5px;">Sem fidelização</div>
                  <div style="color:#969696;font-size:12px;line-height:1.5;">Experimente por 9,99 €. Depois decide se quer continuar connosco.</div>
                </div>
              </td>
            </tr>
          </table>
        </td></tr>
        <tr><td style="padding:18px 30px 30px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td valign="middle">
                <div style="font-size:39px;font-weight:900;color:#fff;line-height:1;">9,99 €</div>
                <div style="font-size:10px;letter-spacing:.13em;text-transform:uppercase;color:#8d8d8d;margin-top:5px;">Pagamento único</div>
              </td>
              <td align="right" valign="middle">
                <a href="${url}" style="display:inline-block;background:#ffd60a;color:#111;text-decoration:none;font-weight:800;font-size:15px;padding:15px 22px;border-radius:10px;">Quero experimentar →</a>
              </td>
            </tr>
          </table>
          <div style="font-size:11px;color:#8f8f8f;line-height:1.5;margin-top:15px;">Se depois avançar para um plano mensal, recebe 10 € de crédito na primeira mensalidade.</div>
        </td></tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:0 34px 30px;font-size:15px;line-height:1.65;color:#2a2a2a;">
      <p style="margin:0 0 18px;">Veja como podemos tornar isto mais simples para si. 🙂</p>
      <p style="margin:0 0 10px;">Cumprimentos,</p>
      <img src="${SIGNATURE_URL}" alt="Nuno Alho — DUIT" width="360" style="display:block;width:100%;max-width:360px;height:auto;border:0;">
    </td>
  </tr>
  <tr><td style="background:#fafaf8;padding:18px 34px;border-top:1px solid #ece9e2;font-size:12px;color:#8b8680;line-height:1.6;"><strong style="color:#111;">DUIT</strong> — Design com método<br>cliente.duit.pt · info@duit.pt</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
    return { subject, body, html };
  }
};

module.exports = { deliver, T, listResendEmails, makeUnsubscribeToken, verifyUnsubscribeToken };