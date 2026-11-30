const db=require('./db');
const PORTAL_URL=(process.env.PORTAL_URL||'https://cliente.duit.pt').replace(/\/+$/,'');

const DEFAULT_EMAIL_BODY='Olá,\n\nSou o Nuno, da DUIT.\n\nEstive a conhecer melhor a {empresa} e reparei numa oportunidade concreta: {oportunidade}.\n\nA forma como eu abordaria isto seria simples: {ideia}.\n\nSe fizer sentido para si, responda a este email e explico-lhe como aplicaria isto à comunicação da {empresa}.';
const DEFAULT_DM_BODY='Olá 👋 Sou o Nuno, da DUIT.\n\nEstive a ver a {empresa} e reparei numa oportunidade concreta: {oportunidade}.\n\nEu abordaria isto assim: {ideia}';

function ensureTable(){
  db.exec(`
    CREATE TABLE IF NOT EXISTS prospect_email_templates(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      dm_body TEXT,
      is_default INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT(datetime('now')),
      updated_at TEXT DEFAULT(datetime('now'))
    );
  `);
  const cols=db.prepare('PRAGMA table_info(prospect_email_templates)').all().map(c=>c.name);
  if(!cols.includes('description'))db.exec('ALTER TABLE prospect_email_templates ADD COLUMN description TEXT');
  if(!cols.includes('dm_body'))db.exec('ALTER TABLE prospect_email_templates ADD COLUMN dm_body TEXT');
  if(!cols.includes('html_body'))db.exec('ALTER TABLE prospect_email_templates ADD COLUMN html_body TEXT');

  const has=db.prepare('SELECT id FROM prospect_email_templates LIMIT 1').get();
  if(!has){
    db.prepare(`INSERT INTO prospect_email_templates(name,description,subject,body,dm_body,is_default,is_active)
      VALUES(?,?,?,?,?,1,1)`).run(
        'Oportunidade concreta',
        'Parte de um problema real do negócio e apresenta logo um caminho simples para o melhorar.',
        '{empresa} — reparei numa oportunidade',
        DEFAULT_EMAIL_BODY,
        DEFAULT_DM_BODY
      );
  }

  // Migra apenas o antigo modelo predefinido da DUIT; modelos personalizados ficam intactos.
  try{
    const rows=db.prepare('SELECT id,name,body,dm_body,description,is_default FROM prospect_email_templates').all();
    const upd=db.prepare("UPDATE prospect_email_templates SET body=?,dm_body=?,description=COALESCE(NULLIF(description,''),?),updated_at=datetime('now') WHERE id=?");
    for(const row of rows){
      const old1='Estive a conhecer melhor a {empresa} e reparei que {observacao}.';
      const old2='Estive a ver a presença digital da {empresa} e notei {observacao}.';
      let body=String(row.body||'');
      if(Number(row.is_default)===1&&(body.includes(old1)||body.includes(old2))){
        body=DEFAULT_EMAIL_BODY;
      }
      const dm=String(row.dm_body||'').trim()||DEFAULT_DM_BODY;
      if(body!==String(row.body||'')||dm!==String(row.dm_body||'')||!String(row.description||'').trim()){
        upd.run(body,dm,'Abordagem reutilizável para email e Instagram, personalizada com os dados do prospect.',row.id);
      }
    }
  }catch(_){}

  /* DUIT_APPROACH_LIBRARY_20261013 — biblioteca inicial; nunca duplica nomes já existentes. */
  try{
    const starters=[
      {
        name:'Valor do trabalho',
        description:'Para empresas com bom portfólio/produto em que a comunicação ainda não transmite todo o valor do que fazem.',
        subject:'{empresa} — o trabalho merece ser mostrado melhor',
        body:'Olá,\n\nSou o Nuno, da DUIT.\n\nEstive a conhecer melhor a {empresa} e há um ponto que me chamou a atenção: {oportunidade}.\n\nO trabalho já existe. O que eu mudaria seria a forma de o transformar em comunicação: {ideia}.\n\nSe fizer sentido, responda a este email e explico-lhe como começaria.',
        dm:'Olá 👋 Sou o Nuno, da DUIT.\n\nEstive a ver a {empresa} e achei que há trabalho aí que podia estar a ser mostrado com mais força.\n\nO ponto que me chamou a atenção foi este: {oportunidade}.\n\nEu começaria por {ideia}.'
      },
      {
        name:'Tempo e consistência',
        description:'Para negócios em que o principal ganho é retirar à equipa o peso de preparar e manter a comunicação regular.',
        subject:'{empresa} — tornar a comunicação mais simples',
        body:'Olá,\n\nSou o Nuno, da DUIT.\n\nAo conhecer melhor a {empresa}, reparei nesta oportunidade: {oportunidade}.\n\nA ideia não é criar mais trabalho para a equipa. Pelo contrário: eu estruturaria isto de forma simples — {ideia}.\n\nÉ este tipo de acompanhamento que faço na DUIT para a comunicação não ficar sempre para depois.',
        dm:'Olá 👋 Sou o Nuno, da DUIT.\n\nEstive a conhecer a {empresa} e reparei numa oportunidade: {oportunidade}.\n\nA minha ideia seria simplificar isso, não acrescentar trabalho: {ideia}.'
      },
      {
        name:'Direta e curta',
        description:'Primeiro contacto curto para empresas em que existe uma oportunidade clara e não é preciso explicar demasiado.',
        subject:'{empresa} — uma ideia concreta',
        body:'Olá,\n\nSou o Nuno, da DUIT.\n\nReparei nisto na {empresa}: {oportunidade}.\n\nEu faria uma alteração simples: {ideia}.\n\nSe este ponto fizer sentido para si, estou disponível.',
        dm:'Olá 👋 Sou o Nuno, da DUIT.\n\nReparei numa coisa na {empresa}: {oportunidade}.\n\nEu começaria por {ideia}.'
      }
    ];
    const exists=db.prepare('SELECT id FROM prospect_email_templates WHERE lower(name)=lower(?) LIMIT 1');
    const ins=db.prepare(`INSERT INTO prospect_email_templates(name,description,subject,body,dm_body,is_default,is_active) VALUES(?,?,?,?,?,0,1)`);
    for(const x of starters)if(!exists.get(x.name))ins.run(x.name,x.description,x.subject,x.body,x.dm);
  }catch(_){}

  // A campanha DUIT Design substitui a antiga atribuição automática por sector.

  /* DUIT_RENAME_VISUAL_EMAIL_CTA */
  try{
    const rows=db.prepare("SELECT id,html_body FROM prospect_email_templates WHERE html_body IS NOT NULL AND TRIM(html_body)!=''").all();
    const upd=db.prepare("UPDATE prospect_email_templates SET html_body=?,updated_at=datetime('now') WHERE id=?");
    for(const row of rows){
      const html=String(row.html_body||'');
      const next=html
        .replace(/>\s*Ver proposta\s*→\s*</gi,'>Saber mais →<')
        .replace(/>\s*Ver proposta\s*</gi,'>Saber mais<');
      if(next!==html)upd.run(next,row.id);
    }
  }catch(_){}

  /* DUIT_TUNE_SECTOR_VISUAL_EMAIL — remove área, troca marcadores por ícones e CTA para LP */
  try{
    const rows=db.prepare("SELECT id,name,html_body FROM prospect_email_templates WHERE html_body IS NOT NULL AND TRIM(html_body)!=''").all();
    const upd=db.prepare("UPDATE prospect_email_templates SET html_body=?,updated_at=datetime('now') WHERE id=?");
    for(const row of rows){
      let html=String(row.html_body||'');
      if(!html)continue;

      // Remove o rótulo da área/setor no topo.
      html=html.replace(/<div[^>]*>\s*\{setor\}\s*<\/div>/i,'');

      // Substitui os traços coloridos dos quatro benefícios por ícones simples.
      html=html
        .replace(/<div style="width:32px;height:4px;background:#FFD200;margin-bottom:14px;"><\/div>/g,
          '<div style="width:34px;height:34px;border-radius:50%;background:#FFF4B8;color:#111111;font-size:18px;line-height:34px;text-align:center;margin-bottom:14px;">✓</div>')
        .replace(/<div style="width:32px;height:4px;background:#FFD200;margin-bottom:14px;"><\/div>/g,
          '<div style="width:34px;height:34px;border-radius:50%;background:#FFD200;color:#111111;font-size:18px;line-height:34px;text-align:center;margin-bottom:14px;">✓</div>');

      // Fecho passa a CTA direto para a landing page.
      html=html.replace(
        /<h2[^>]*>\s*Faz sentido para a \{empresa\}\?\s*<\/h2>[\s\S]*?<p[^>]*>\s*Responda a este email e explico-lhe como aplicaria esta abordagem ao seu negócio\.\s*<\/p>/i,
        '<h2 style="font-size:24px;line-height:1.25;margin:0 0 14px;color:#111111;">Veja como isto pode funcionar na {empresa}.</h2><a href="{lp_url}" style="display:inline-block;background:#FFD200;color:#111111;text-decoration:none;font-weight:800;font-size:15px;padding:15px 24px;border-radius:10px;">Ver proposta →</a>'
      );

      upd.run(html,row.id);
    }
  }catch(_){}

  /* DUIT_REMOVE_OPPORTUNITY_BLOCK_FROM_VISUAL_EMAIL — oportunidade interna não deve ser exposta no email visual */
  try{
    const rows=db.prepare("SELECT id,html_body FROM prospect_email_templates WHERE html_body IS NOT NULL AND TRIM(html_body)!=''").all();
    const upd=db.prepare("UPDATE prospect_email_templates SET html_body=?,updated_at=datetime('now') WHERE id=?");
    for(const row of rows){
      let html=String(row.html_body||'');
      let cleaned=html
        .replace(/<!--\s*OPORTUNIDADE\s*-->[\s\S]*?<!--\s*VANTAGENS\s*-->/i,'<!-- VANTAGENS -->')
        .replace(/<!--\s*PERSONALIZAÇÃO\s*-->[\s\S]*?<!--\s*VANTAGENS\s*-->/i,'<!-- VANTAGENS -->');
      if(cleaned!==html)upd.run(cleaned,row.id);
    }
  }catch(_){}

  /* DUIT_REMOVE_INTERNAL_IDEA_BLOCK — o ângulo comercial é interno e não deve aparecer no email visual */
  try{
    const rows=db.prepare("SELECT id,html_body FROM prospect_email_templates WHERE html_body IS NOT NULL AND TRIM(html_body)!=''").all();
    const upd=db.prepare("UPDATE prospect_email_templates SET html_body=?,updated_at=datetime('now') WHERE id=?");
    for(const row of rows){
      let html=String(row.html_body||'');
      const cleaned=html.replace(/<!--\s*IDEIA PARA A EMPRESA\s*-->[\s\S]*?<!--\s*GALERIA\s*-->/i,'<!-- GALERIA -->');
      if(cleaned!==html)upd.run(cleaned,row.id);
    }
  }catch(_){}

  /* DUIT_UNIFORM_SUPPORT_IMAGES — 4 imagens de apoio com dimensão visual consistente */
  try{
    const rows=db.prepare("SELECT id,html_body FROM prospect_email_templates WHERE html_body IS NOT NULL AND TRIM(html_body)!=''").all();
    const upd=db.prepare("UPDATE prospect_email_templates SET html_body=?,updated_at=datetime('now') WHERE id=?");
    for(const row of rows){
      let html=String(row.html_body||'');
      const next=html.replace(
        /<img([^>]*?)src=["']\{imagem_([1-4])\}["']([^>]*?)>/gi,
        (m,a,n,b)=>{
          let attrs=(a+b)
            .replace(/\swidth=["'][^"']*["']/gi,'')
            .replace(/\sheight=["'][^"']*["']/gi,'')
            .replace(/\sstyle=["'][^"']*["']/gi,'');
          return '<img'+attrs+' src="{imagem_'+n+'}" width="260" height="220" style="display:block;width:100%;height:220px;object-fit:cover;border:0;border-radius:12px;">';
        }
      );
      if(next!==html)upd.run(next,row.id);
    }
  }catch(_){}

  /* DUIT_CENTERED_BENEFITS_ICONS — vantagens centradas com cores DUIT e ícones distintos */
  try{
    const rows=db.prepare("SELECT id,html_body FROM prospect_email_templates WHERE html_body IS NOT NULL AND TRIM(html_body)!=''").all();
    const upd=db.prepare("UPDATE prospect_email_templates SET html_body=?,updated_at=datetime('now') WHERE id=?");
    for(const row of rows){
      let html=String(row.html_body||'');
      if(!html)continue;

      // Centro do título da secção.
      html=html
        .replace(/(<[^>]+style=["'][^"']*color:#16B3B1[^"']*)text-align:left;?/gi,'$1text-align:center;')
        .replace(/(<[^>]+style=["'][^"']*color:#111111[^"']*)text-align:left;?/gi,'$1text-align:center;');

      // Ícones DUIT diferentes para os quatro cartões.
      const icons=[
        {n:1,bg:'#FFF1A8',icon:'+'},
        {n:2,bg:'#DDF7F6',icon:'✓'},
        {n:3,bg:'#DDF7F6',icon:'⌖'},
        {n:4,bg:'#FFF1A8',icon:'★'}
      ];
      for(const x of icons){
        const re=new RegExp('<div style="width:34px;height:34px;border-radius:50%;background:[^;]+;color:#111111;font-size:18px;line-height:34px;text-align:center;margin-bottom:14px;">[^<]*<\\/div>','i');
        html=html.replace(re,`<div style="width:54px;height:54px;border-radius:50%;background:${x.bg};color:#111111;font-size:24px;line-height:54px;text-align:center;margin:0 auto 16px;">${x.icon}</div>`);
      }

      // Centra o conteúdo dentro dos cartões de vantagens.
      html=html
        .replace(/(<td[^>]*style=["'][^"']*padding:[^"']*)(["'])/gi,(m,a,q)=>{
          if(/vantagem_|Mais pedidos|Mais confiança|Mais visibilidade|Mais diferenciação/i.test(m))return m;
          return m;
        })
        .replace(/(<div style="font-size:18px;line-height:1\.3;font-weight:800;color:#111111;margin-bottom:10px;">)/g,
          '<div style="font-size:18px;line-height:1.3;font-weight:800;color:#111111;margin-bottom:10px;text-align:center;">')
        .replace(/(<div style="font-size:15px;line-height:1\.6;color:#5F5A54;">)/g,
          '<div style="font-size:15px;line-height:1.6;color:#5F5A54;text-align:center;">');

      // Fallback para títulos/textos que usam outras variações de inline CSS.
      html=html.replace(
        /(<[^>]+style=["'][^"']*)(font-weight:8\d\d;)([^"']*)(["'][^>]*>\s*\{vantagem_[1-4]\}\s*<\/[^>]+>)/gi,
        '$1$2$3text-align:center;$4'
      );
      html=html.replace(
        /(<[^>]+style=["'][^"']*)(color:#(?:5F5A54|666666|6B6B6B);)([^"']*)(["'][^>]*>\s*\{vantagem_[1-4]_texto\}\s*<\/[^>]+>)/gi,
        '$1$2$3text-align:center;$4'
      );

      if(html!==String(row.html_body||''))upd.run(html,row.id);
    }
  }catch(_){}

  /* DUIT_STRONG_COLORS_CENTER_SECTION */
  try{
    const rows=db.prepare("SELECT id,html_body FROM prospect_email_templates WHERE html_body IS NOT NULL AND TRIM(html_body)!=''").all();
    const upd=db.prepare("UPDATE prospect_email_templates SET html_body=?,updated_at=datetime('now') WHERE id=?");
    for(const row of rows){
      let html=String(row.html_body||'');
      if(!html)continue;

      html=html
        .replace(/background:#FFD200/gi,'background:#FFD200')
        .replace(/background:#FFD200/gi,'background:#FFD200');

      html=html.replace(
        /(<[^>]+style=["'][^"']*color:#16B3B1[^"']*)(["'][^>]*>\s*O QUE PODE GANHAR\s*<\/[^>]+>)/i,
        (m,a,b)=>a.replace(/text-align:[^;]+;?/i,'')+'text-align:center;'+b
      );

      html=html.replace(
        /(<[^>]+style=["'][^"']*font-size:2[4-9]px[^"']*)(["'][^>]*>\s*Uma comunicação pensada para o seu negócio\.\s*<\/[^>]+>)/i,
        (m,a,b)=>a.replace(/text-align:[^;]+;?/i,'')+'text-align:center;'+b
      );

      if(html!==String(row.html_body||''))upd.run(html,row.id);
    }
  }catch(_){}

  /* DUIT_RESTORE_SECTION_HEADINGS_LEFT */
  try{
    const rows=db.prepare("SELECT id,html_body FROM prospect_email_templates WHERE html_body IS NOT NULL AND TRIM(html_body)!=''").all();
    const upd=db.prepare("UPDATE prospect_email_templates SET html_body=?,updated_at=datetime('now') WHERE id=?");
    for(const row of rows){
      let html=String(row.html_body||'');
      if(!html)continue;

      html=html.replace(
        /(<[^>]+style=["'][^"']*color:#16B3B1[^"']*)text-align:center;([^"']*["'][^>]*>\s*O QUE PODE GANHAR\s*<\/[^>]+>)/i,
        '$1text-align:left;$2'
      );

      html=html.replace(
        /(<[^>]+style=["'][^"']*font-size:2[4-9]px[^"']*)text-align:center;([^"']*["'][^>]*>\s*Uma comunicação pensada para o seu negócio\.\s*<\/[^>]+>)/i,
        '$1text-align:left;$2'
      );

      if(html!==String(row.html_body||''))upd.run(html,row.id);
    }
  }catch(_){}

  /* DUIT_AREA_EMAIL_ALIGNED_WITH_LP_20261111
   * Atualiza apenas a abordagem "Email por sector".
   * Usa o mesmo conteúdo já definido para cada área/LP: headline, subtítulo e vantagens.
   * Não altera Landing Pages nem outras abordagens.
   */
  try{
    db.exec(`CREATE TABLE IF NOT EXISTS prospect_email_template_migrations(
      key TEXT PRIMARY KEY,
      applied_at TEXT DEFAULT(datetime('now'))
    )`);
    const migrationKey='20261111_area_email_aligned_with_lp_v1';
    const already=db.prepare('SELECT 1 FROM prospect_email_template_migrations WHERE key=?').get(migrationKey);
    const tpl=db.prepare("SELECT id FROM prospect_email_templates WHERE lower(TRIM(name))=lower('Email por sector') ORDER BY id ASC LIMIT 1").get();
    if(!already&&tpl){
      const subject='{empresa} — {sector_headline}';
      const body=[
        'Olá,',
        '',
        'Sou o Nuno, da DUIT.',
        '',
        '{sector_headline}',
        '',
        '{sector_subheadline}',
        '',
        '{vantagem_1}: {vantagem_1_texto}',
        '{vantagem_2}: {vantagem_2_texto}',
        '{vantagem_3}: {vantagem_3_texto}',
        '{vantagem_4}: {vantagem_4_texto}',
        '',
        'Veja a abordagem completa para este tipo de negócio:',
        '{lp_url}'
      ].join('\\n');

      const dm=[
        'Olá 👋 Sou o Nuno, da DUIT.',
        '',
        '{sector_headline}',
        '{sector_subheadline}',
        '',
        'Veja a abordagem: {lp_url}'
      ].join('\\n');

      const htmlBody=`
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;background:#ffffff">
  <tr>
    <td style="padding:38px 38px 18px">
      <div style="font-size:34px;line-height:1.08;font-weight:800;letter-spacing:-.035em;color:#111111;margin:0 0 16px">{sector_headline}</div>
      <div style="font-size:17px;line-height:1.6;color:#66615b;margin:0;max-width:540px">{sector_subheadline}</div>
    </td>
  </tr>

  <tr>
    <td style="padding:12px 28px 8px">
      <table role="presentation" width="100%" cellspacing="10" cellpadding="0" border="0" style="border-collapse:separate">
        <tr>
          <td width="50%" valign="top" style="padding:20px;background:#faf8f1;border-radius:14px">
            <div style="width:34px;height:34px;border-radius:50%;background:#FFF1A8;color:#111;font-size:18px;line-height:34px;text-align:center;margin-bottom:14px">+</div>
            <div style="font-size:17px;line-height:1.25;font-weight:800;color:#111;margin:0 0 8px">{vantagem_1}</div>
            <div style="font-size:14px;line-height:1.55;color:#66615b">{vantagem_1_texto}</div>
          </td>
          <td width="50%" valign="top" style="padding:20px;background:#faf8f1;border-radius:14px">
            <div style="width:34px;height:34px;border-radius:50%;background:#DDF7F6;color:#111;font-size:18px;line-height:34px;text-align:center;margin-bottom:14px">✓</div>
            <div style="font-size:17px;line-height:1.25;font-weight:800;color:#111;margin:0 0 8px">{vantagem_2}</div>
            <div style="font-size:14px;line-height:1.55;color:#66615b">{vantagem_2_texto}</div>
          </td>
        </tr>
        <tr>
          <td width="50%" valign="top" style="padding:20px;background:#faf8f1;border-radius:14px">
            <div style="width:34px;height:34px;border-radius:50%;background:#DDF7F6;color:#111;font-size:18px;line-height:34px;text-align:center;margin-bottom:14px">⌖</div>
            <div style="font-size:17px;line-height:1.25;font-weight:800;color:#111;margin:0 0 8px">{vantagem_3}</div>
            <div style="font-size:14px;line-height:1.55;color:#66615b">{vantagem_3_texto}</div>
          </td>
          <td width="50%" valign="top" style="padding:20px;background:#faf8f1;border-radius:14px">
            <div style="width:34px;height:34px;border-radius:50%;background:#FFF1A8;color:#111;font-size:18px;line-height:34px;text-align:center;margin-bottom:14px">★</div>
            <div style="font-size:17px;line-height:1.25;font-weight:800;color:#111;margin:0 0 8px">{vantagem_4}</div>
            <div style="font-size:14px;line-height:1.55;color:#66615b">{vantagem_4_texto}</div>
          </td>
        </tr>
      </table>
    </td>
  </tr>

  <tr>
    <td style="padding:24px 38px 38px">
      <div style="font-size:22px;line-height:1.3;font-weight:800;color:#111;margin:0 0 14px">Veja como esta abordagem pode funcionar na {empresa}.</div>
      <a href="{lp_url}" target="_blank" style="display:inline-block;background:#FFD200;color:#111;text-decoration:none;font-size:15px;font-weight:800;line-height:1;padding:15px 22px;border-radius:10px">Ver a abordagem →</a>
    </td>
  </tr>
</table>`;

      db.prepare(`
        UPDATE prospect_email_templates
           SET description=?,
               subject=?,
               body=?,
               dm_body=?,
               html_body=?,
               updated_at=datetime('now')
         WHERE id=?
      `).run(
        'Email visual por área, alinhado com o conteúdo da Landing Page correspondente.',
        subject,
        body,
        dm,
        htmlBody,
        tpl.id
      );
      db.prepare('INSERT INTO prospect_email_template_migrations(key) VALUES(?)').run(migrationKey);
    }
  }catch(e){
    console.warn('[crm] email por área alinhado com LP:',e.message);
  }

  /* DUIT_AREA_EMAIL_IMAGES_V2_20261111
   * Mantém o Email por Área alinhado com a LP e repõe as imagens que dão impacto:
   * hero + 4 imagens de apoio da própria área.
   * Não altera Landing Pages nem outras abordagens.
   */
  try{
    db.exec(`CREATE TABLE IF NOT EXISTS prospect_email_template_migrations(
      key TEXT PRIMARY KEY,
      applied_at TEXT DEFAULT(datetime('now'))
    )`);
    const migrationKey='20261111_area_email_images_v2';
    const already=db.prepare('SELECT 1 FROM prospect_email_template_migrations WHERE key=?').get(migrationKey);
    const tpl=db.prepare("SELECT id FROM prospect_email_templates WHERE lower(TRIM(name))=lower('Email por sector') ORDER BY id ASC LIMIT 1").get();

    if(!already&&tpl){
      const htmlBody=`
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;background:#ffffff">
  <tr>
    <td style="padding:0">
      <img src="{hero}" width="640" alt="" style="display:block;width:100%;max-width:640px;height:300px;object-fit:cover;border:0">
    </td>
  </tr>

  <tr>
    <td style="padding:34px 38px 18px">
      <div style="font-size:34px;line-height:1.08;font-weight:800;letter-spacing:-.035em;color:#111111;margin:0 0 16px">{sector_headline}</div>
      <div style="font-size:17px;line-height:1.6;color:#66615b;margin:0;max-width:540px">{sector_subheadline}</div>
    </td>
  </tr>

  <tr>
    <td style="padding:14px 28px 10px">
      <table role="presentation" width="100%" cellspacing="10" cellpadding="0" border="0" style="border-collapse:separate">
        <tr class="duit-gallery-row">
          <td class="duit-gallery-cell" width="50%" valign="top">
            <img src="{imagem_1}" width="270" height="190" alt="" style="display:block;width:100%;height:190px;object-fit:cover;border:0;border-radius:12px">
          </td>
          <td class="duit-gallery-cell" width="50%" valign="top">
            <img src="{imagem_2}" width="270" height="190" alt="" style="display:block;width:100%;height:190px;object-fit:cover;border:0;border-radius:12px">
          </td>
        </tr>
        <tr class="duit-gallery-row">
          <td class="duit-gallery-cell" width="50%" valign="top">
            <img src="{imagem_3}" width="270" height="190" alt="" style="display:block;width:100%;height:190px;object-fit:cover;border:0;border-radius:12px">
          </td>
          <td class="duit-gallery-cell" width="50%" valign="top">
            <img src="{imagem_4}" width="270" height="190" alt="" style="display:block;width:100%;height:190px;object-fit:cover;border:0;border-radius:12px">
          </td>
        </tr>
      </table>
    </td>
  </tr>

  <tr>
    <td style="padding:18px 28px 8px">
      <table role="presentation" width="100%" cellspacing="10" cellpadding="0" border="0" style="border-collapse:separate">
        <tr>
          <td width="50%" valign="top" style="padding:20px;background:#faf8f1;border-radius:14px">
            <div style="width:34px;height:34px;border-radius:50%;background:#FFF1A8;color:#111;font-size:18px;line-height:34px;text-align:center;margin-bottom:14px">+</div>
            <div style="font-size:17px;line-height:1.25;font-weight:800;color:#111;margin:0 0 8px">{vantagem_1}</div>
            <div style="font-size:14px;line-height:1.55;color:#66615b">{vantagem_1_texto}</div>
          </td>
          <td width="50%" valign="top" style="padding:20px;background:#faf8f1;border-radius:14px">
            <div style="width:34px;height:34px;border-radius:50%;background:#DDF7F6;color:#111;font-size:18px;line-height:34px;text-align:center;margin-bottom:14px">✓</div>
            <div style="font-size:17px;line-height:1.25;font-weight:800;color:#111;margin:0 0 8px">{vantagem_2}</div>
            <div style="font-size:14px;line-height:1.55;color:#66615b">{vantagem_2_texto}</div>
          </td>
        </tr>
        <tr>
          <td width="50%" valign="top" style="padding:20px;background:#faf8f1;border-radius:14px">
            <div style="width:34px;height:34px;border-radius:50%;background:#DDF7F6;color:#111;font-size:18px;line-height:34px;text-align:center;margin-bottom:14px">⌖</div>
            <div style="font-size:17px;line-height:1.25;font-weight:800;color:#111;margin:0 0 8px">{vantagem_3}</div>
            <div style="font-size:14px;line-height:1.55;color:#66615b">{vantagem_3_texto}</div>
          </td>
          <td width="50%" valign="top" style="padding:20px;background:#faf8f1;border-radius:14px">
            <div style="width:34px;height:34px;border-radius:50%;background:#FFF1A8;color:#111;font-size:18px;line-height:34px;text-align:center;margin-bottom:14px">★</div>
            <div style="font-size:17px;line-height:1.25;font-weight:800;color:#111;margin:0 0 8px">{vantagem_4}</div>
            <div style="font-size:14px;line-height:1.55;color:#66615b">{vantagem_4_texto}</div>
          </td>
        </tr>
      </table>
    </td>
  </tr>

  <tr>
    <td style="padding:24px 38px 38px">
      <div style="font-size:22px;line-height:1.3;font-weight:800;color:#111;margin:0 0 14px">Veja como esta abordagem pode funcionar na {empresa}.</div>
      <a href="{lp_url}" target="_blank" style="display:inline-block;background:#FFD200;color:#111;text-decoration:none;font-size:15px;font-weight:800;line-height:1;padding:15px 22px;border-radius:10px">Ver a abordagem →</a>
    </td>
  </tr>
</table>`;

      db.prepare(`
        UPDATE prospect_email_templates
           SET html_body=?,
               updated_at=datetime('now')
         WHERE id=?
      `).run(htmlBody,tpl.id);

      db.prepare('INSERT INTO prospect_email_template_migrations(key) VALUES(?)').run(migrationKey);
    }
  }catch(e){
    console.warn('[crm] imagens no email por área:',e.message);
  }

  /* DUIT_REMOVE_DUPLICATE_TEXT_SIGNATURE */
  try{
    const rows=db.prepare('SELECT id,body FROM prospect_email_templates').all();
    const upd=db.prepare("UPDATE prospect_email_templates SET body=?,updated_at=datetime('now') WHERE id=?");
    for(const row of rows){
      const clean=String(row.body||'').replace(/\n\s*Nuno\s*\n\s*DUIT\s*$/i,'').trimEnd();
      if(clean!==String(row.body||''))upd.run(clean,row.id);
    }
  }catch(_){}


  /* DUIT_DESIGNER_CAMPAIGN_20261126 — one-time switch for unsent prospects only. */
  try{
    db.exec("CREATE TABLE IF NOT EXISTS prospect_email_template_migrations(key TEXT PRIMARY KEY,applied_at TEXT DEFAULT(datetime('now')))");
    const migrationKey='20261126_designer_campaign_v1';
    const lp=db.prepare("SELECT id,public_key FROM landing_pages WHERE slug='duit-design' AND is_active=1").get();
    if(lp&&lp.public_key&&!db.prepare('SELECT 1 FROM prospect_email_template_migrations WHERE key=?').get(migrationKey)){
      const subject='E se tivesse um designer sempre que precisasse?';
      const body='Olá,\n\nTer um designer de confiança não tem de significar contratar alguém a tempo inteiro.\n\nSou o Nuno, designer gráfico da DUIT, e ajudo empresas a resolver as suas necessidades de comunicação visual, com acompanhamento direto, criatividade e flexibilidade.\n\nUm designer. Várias soluções. Uma relação de confiança.\n\nConheça como funciona: {lp_url}';
      const url='{lp_url}';
      const image=(path,alt,width)=>'<a href="'+url+'"><img src="'+PORTAL_URL+path+'" alt="'+alt+'" width="'+width+'" style="display:block;width:100%;max-width:'+width+'px;height:auto;border:0"></a>';
      const cta=(label)=>'<a href="'+url+'" style="display:inline-block;background:#FFD200;color:#111;text-decoration:none;font-weight:bold;padding:15px 22px;border-radius:8px">'+label+' →</a>';
      const html='<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:auto;background:#fff;font-family:Arial,sans-serif;color:#111"><tr><td style="padding:28px;background:#111;color:#fff"><div style="color:#FFD200;font-size:12px;font-weight:bold;letter-spacing:2px">O SEU PARCEIRO CRIATIVO</div><h1 style="font-size:38px;line-height:1.08;margin:15px 0;color:#fff">Está na hora de ter o seu designer.</h1><p style="font-size:19px;color:#eee">Sem precisar de contratar um.</p>'+cta('Conheça o seu designer')+'</td></tr><tr><td style="padding:28px;font-size:16px;line-height:1.6"><p>Olá,</p><p>Ter um designer de confiança não tem de significar contratar alguém a tempo inteiro.</p><p>Sou o Nuno, designer gráfico da DUIT, e ajudo empresas a resolver as suas necessidades de comunicação visual, com acompanhamento direto, criatividade e flexibilidade.</p><p>Desde uma simples peça gráfica até à comunicação visual de uma marca.</p></td></tr><tr><td style="padding:0 20px"><table role="presentation" width="100%" cellspacing="6" cellpadding="0"><tr><td width="33%" valign="top">'+image('/portfolio/dg2.webp','Design gráfico',190)+'</td><td width="33%" valign="top">'+image('/portfolio/web2.webp','Web design',190)+'</td><td width="33%" valign="top">'+image('/portfolio/banner_portfolio.webp','Comunicação visual',190)+'</td></tr></table></td></tr><tr><td style="padding:28px;font-size:17px;line-height:1.5"><strong>Um designer. Várias soluções. Uma relação de confiança.</strong><p>'+cta('Descobrir como funciona')+'</p></td></tr></table>';
      db.transaction(()=>{
        const existing=db.prepare("SELECT id FROM prospect_email_templates WHERE name=?").get('DUIT Design — O seu designer');
        let id=existing?.id;
        if(!id)id=db.prepare("INSERT INTO prospect_email_templates(name,description,subject,body,html_body,dm_body,is_default,is_active) VALUES(?,?,?,?,?,?,0,1)").run('DUIT Design — O seu designer','Campanha pessoal com fotografia e portefólio reais.',subject,body,html,'Olá, sou o Nuno, designer gráfico da DUIT. Conheça como trabalho: {lp_url}').lastInsertRowid;
        db.prepare('UPDATE prospect_email_templates SET is_default=CASE WHEN id=? THEN 1 ELSE 0 END').run(id);
        db.prepare("UPDATE landing_pages SET email_subject=?,email_body=?,email_html=?,email_format='html' WHERE id=?").run(subject,body,html,lp.id);
        const cols=new Set(db.prepare('PRAGMA table_info(prospect_crm)').all().map(x=>x.name));
        const guards=['email_sent_at','email_first_sent_at','email_send_count'].filter(k=>cols.has(k)).map(k=>k==='email_send_count'?'COALESCE(email_send_count,0)=0':k+' IS NULL');
        if(!guards.length)throw new Error('No email history guards available');
        db.prepare("UPDATE prospect_crm SET landing_page_id=?,email_template_id=?,updated_at=datetime('now') WHERE lead_status='por_contactar' AND "+guards.join(' AND ')).run(lp.id,id);
        db.prepare('INSERT INTO prospect_email_template_migrations(key) VALUES(?)').run(migrationKey);
      })();
    }
  }catch(e){console.warn('[crm] designer campaign:',e.message)}


  /* Apply the currently configured default to unsent pending prospects once. */
  try {
    const key='20261130_current_default_pending_v1';
    const lp=db.prepare("SELECT id FROM landing_pages WHERE slug='duit-design' AND is_active=1").get();
    const tpl=db.prepare("SELECT id FROM prospect_email_templates WHERE is_default=1 AND is_active=1 ORDER BY id LIMIT 1").get();
    if(lp&&tpl&&!db.prepare('SELECT 1 FROM prospect_email_template_migrations WHERE key=?').get(key)){
      const cols=new Set(db.prepare('PRAGMA table_info(prospect_crm)').all().map(x=>x.name));
      const guards=['email_sent_at','email_first_sent_at','email_send_count','resend_email_id'].filter(k=>cols.has(k)).map(k=>k==='email_send_count'?'COALESCE(email_send_count,0)=0':"COALESCE("+k+",'')=''");
      if(!cols.has('email_sent_at'))throw new Error('Email history unavailable');
      db.transaction(()=>{
        const result=db.prepare("UPDATE prospect_crm SET landing_page_id=?,email_template_id=?,updated_at=datetime('now') WHERE lead_status='por_contactar' AND user_id IN (SELECT id FROM users WHERE is_prospect=1) AND "+guards.join(' AND ')).run(lp.id,tpl.id);
        db.prepare('INSERT INTO prospect_email_template_migrations(key) VALUES(?)').run(key);
        console.log('[crm] Current default pending migration:',result.changes,'updated');
      })();
    }
  }catch(e){console.warn('[crm] Current default pending migration:',e.message)}

  /* Remove the portrait from the designer email only, including already migrated installations. */
  try{
    const stripPortrait=html=>String(html||'').replace(/<tr>\s*<td align="center" style="background:#f5f4ef;padding:12px 20px 0">\s*<a[^>]*>\s*<img[^>]*src="[^"]*\/nuno-hero\.png"[^>]*>\s*<\/a>\s*<\/td>\s*<\/tr>/gi,'');
    const tpl=db.prepare("SELECT id,html_body FROM prospect_email_templates WHERE name=?").get('DUIT Design — O seu designer');
    const lp=db.prepare("SELECT id,email_html FROM landing_pages WHERE slug='duit-design'").get();
    db.transaction(()=>{
      if(tpl){const next=stripPortrait(tpl.html_body);if(next!==String(tpl.html_body||''))db.prepare("UPDATE prospect_email_templates SET html_body=?,updated_at=datetime('now') WHERE id=?").run(next,tpl.id);}
      if(lp){const next=stripPortrait(lp.email_html);if(next!==String(lp.email_html||''))db.prepare("UPDATE landing_pages SET email_html=?,updated_at=datetime('now') WHERE id=?").run(next,lp.id);}
    })();
  }catch(e){console.warn('[crm] remove designer email portrait:',e.message)}


  /* DUIT_DESIGN_SAVINGS_20261130 — approved visual campaign; preserve sent prospect assignments. */
  try{
    db.exec("CREATE TABLE IF NOT EXISTS prospect_email_template_migrations(key TEXT PRIMARY KEY,applied_at TEXT DEFAULT(datetime('now')))");
    const migrationKey='20261130_design_savings_v1';
    const lp=db.prepare("SELECT id,public_key FROM landing_pages WHERE slug='duit-design' AND is_active=1").get();
    if(lp&&lp.public_key&&!db.prepare('SELECT 1 FROM prospect_email_template_migrations WHERE key=?').get(migrationKey)){
      const subject="Tenha um designer. Poupe mais de 90%.";
      const body="Ter um designer. Sem gastar uma fortuna.\n\nPode poupar mais de 90%* face à contratação de um designer a tempo inteiro.\n\nContratar um designer pode custar-lhe mais de 17.000€ por ano.\n\nA DUIT Design nasceu para mudar isso. Trabalhe diretamente comigo por um único valor mensal, acessível e fixo.\n\nSem contar horas.\nSem pedir orçamentos.\nSem pagar por cada trabalho.\n\nNum mês precisa de muito. Noutro, de pouco. O valor mantém-se.\n\nO seu designer. Quando precisa. Sem complicações.\n\nSaiba como funciona: {lp_url}\n\n* Poupança potencial face ao custo anual de contratação de 17.325€ (1.000€ brutos × 14 meses, mais 23,75% de contribuição patronal), se o custo anual DUIT for inferior a 10% desse montante. Comparação de custos, não de dedicação a tempo inteiro.";
      const html="<table role=\"presentation\" width=\"600\" style=\"width:100%;max-width:600px;background:#fff;border-collapse:collapse;margin:0 auto;font-family:Arial,sans-serif;color:#151515\" cellpadding=\"0\" cellspacing=\"0\"><tr><td style=\"background:#111;padding:32px 40px 35px;color:white\"><div style=\"font-size:13px;font-weight:700;letter-spacing:2px;color:#FFD200\">DUIT DESIGN</div><div style=\"font-size:34px;line-height:1.15;font-weight:600;margin-top:24px;letter-spacing:-.8px\">Ter um designer.<br>Sem gastar uma fortuna.</div><div style=\"font-size:17px;margin-top:25px;color:#ddd\">Pode poupar mais de</div><div style=\"font-size:96px;font-weight:700;letter-spacing:-5px;line-height:1.02;color:#FFD200\">90%<sup style=\"font-size:27px;vertical-align:top;letter-spacing:0\">*</sup></div><div style=\"font-size:17px;line-height:1.4;color:#ddd;margin-top:8px\">face à contratação de um designer a tempo inteiro.</div></td></tr><tr><td style=\"padding:30px 40px 24px\"><p style=\"margin:0;font-size:19px;line-height:1.5\">Contratar um designer pode custar-lhe mais de <strong>17.000€ por ano.</strong></p><p style=\"margin:16px 0 0;font-size:16px;line-height:1.6\">A DUIT Design nasceu para mudar isso.<br>Trabalhe diretamente comigo por um único valor mensal, acessível e fixo.</p><table role=\"presentation\" width=\"100%\" style=\"border-collapse:collapse;margin-top:24px;font-size:16px;line-height:1.4\"><tr><td style=\"border-top:1px solid #ddd;padding:10px 0\"><span style=\"color:#111;background:#FFD200;padding:1px 5px\">✓</span>&nbsp; Sem contar horas.</td></tr><tr><td style=\"border-top:1px solid #ddd;padding:10px 0\"><span style=\"color:#111;background:#FFD200;padding:1px 5px\">✓</span>&nbsp; Sem pedir orçamentos.</td></tr><tr><td style=\"border-top:1px solid #ddd;border-bottom:1px solid #ddd;padding:10px 0\"><span style=\"color:#111;background:#FFD200;padding:1px 5px\">✓</span>&nbsp; Sem pagar por cada trabalho.</td></tr></table><p style=\"font-size:16px;line-height:1.5;margin:18px 0 0\">Num mês precisa de muito. Noutro, de pouco.<br><strong>O valor mantém-se.</strong></p></td></tr><tr><td style=\"padding:0 34px 26px\"><table role=\"presentation\" width=\"100%\" style=\"border-collapse:collapse\" cellpadding=\"0\" cellspacing=\"0\"><tr><td width=\"33.33%\" valign=\"top\" style=\"padding:0 3px\"><a href=\"{lp_url}\"><img src=\"__PORTAL__/portfolio/dg2.webp\" alt=\"Brochura turística\" width=\"176\" style=\"display:block;width:100%;height:auto;border:0;border-radius:3px\"></a></td><td width=\"33.33%\" valign=\"top\" style=\"padding:0 3px\"><a href=\"{lp_url}\"><img src=\"__PORTAL__/portfolio/dg3.webp\" alt=\"Material editorial\" width=\"176\" style=\"display:block;width:100%;height:auto;border:0;border-radius:3px\"></a></td><td width=\"33.33%\" valign=\"top\" style=\"padding:0 3px\"><a href=\"{lp_url}\"><img src=\"__PORTAL__/portfolio/dg.webp\" alt=\"Campanha gráfica\" width=\"176\" style=\"display:block;width:100%;height:auto;border:0;border-radius:3px\"></a></td></tr></table></td></tr><tr><td style=\"background:#FFD200;padding:30px 40px 32px\"><div style=\"font-size:29px;line-height:1.15;font-weight:600;letter-spacing:-.5px\">O seu designer.<br>Quando precisa.</div><div style=\"font-size:17px;margin-top:10px\">Sem complicações.</div><a href=\"{lp_url}\" style=\"display:inline-block;margin-top:22px;background:#111;color:white;padding:15px 23px;font-size:16px;font-weight:700;text-decoration:none;border-radius:5px\">Saiba como funciona →</a></td></tr><tr><td style=\"padding:20px 40px 25px;color:#666;font-size:11px;line-height:1.5\">* Poupança potencial face a um custo anual de contratação de 17.325€ (1.000€ brutos × 14 meses, mais 23,75% de contribuição patronal), considerando um custo anual DUIT inferior a 10% desse montante. A comparação refere-se ao custo, não à dedicação a tempo inteiro.<br><br>DUIT · <a href=\"https://duit.pt\">duit.pt</a> · info@duit.pt</td></tr></table>".replace(/__PORTAL__/g,PORTAL_URL);
      const description='Campanha DUIT Design: valor mensal fixo e poupança potencial face a contratação a tempo inteiro.';
      const dm='Ter um designer não tem de sair caro. Um único valor mensal, sem contar horas nem pedir orçamentos. Saiba como funciona: {lp_url}';
      const name='DUIT Design — Poupe mais de 90%';
      db.transaction(()=>{
        const existing=db.prepare('SELECT id FROM prospect_email_templates WHERE name=? ORDER BY id LIMIT 1').get(name);
        let id;
        if(existing){
          id=existing.id;
          db.prepare("UPDATE prospect_email_templates SET description=?,subject=?,body=?,html_body=?,dm_body=?,is_active=1,updated_at=datetime('now') WHERE id=?").run(description,subject,body,html,dm,id);
        }else{
          id=db.prepare("INSERT INTO prospect_email_templates(name,description,subject,body,html_body,dm_body,is_default,is_active) VALUES(?,?,?,?,?,?,0,1)").run(name,description,subject,body,html,dm).lastInsertRowid;
        }
        db.prepare('UPDATE prospect_email_templates SET is_default=CASE WHEN id=? THEN 1 ELSE 0 END').run(id);
        db.prepare("UPDATE landing_pages SET email_subject=?,email_body=?,email_html=?,email_format='html',updated_at=datetime('now') WHERE id=?").run(subject,body,html,lp.id);
        const cols=new Set(db.prepare('PRAGMA table_info(prospect_crm)').all().map(x=>x.name));
        const guards=['email_sent_at','email_first_sent_at','email_send_count'].filter(k=>cols.has(k)).map(k=>k==='email_send_count'?'COALESCE(email_send_count,0)=0':k+' IS NULL');
        if(!guards.length)throw new Error('No email history guards available');
        const result=db.prepare("UPDATE prospect_crm SET landing_page_id=?,email_template_id=?,updated_at=datetime('now') WHERE lead_status='por_contactar' AND user_id IN (SELECT id FROM users WHERE is_prospect=1) AND "+guards.join(' AND ')).run(lp.id,id);
        db.prepare('INSERT INTO prospect_email_template_migrations(key) VALUES(?)').run(migrationKey);
        console.log('[crm] DUIT Design savings campaign:',result.changes,'unsent prospects updated');
      })();
    }
  }catch(e){console.warn('[crm] DUIT Design savings campaign:',e.message)}

  const def=db.prepare('SELECT id FROM prospect_email_templates WHERE is_default=1 AND is_active=1 ORDER BY id LIMIT 1').get();
  if(!def){
    const first=db.prepare('SELECT id FROM prospect_email_templates WHERE is_active=1 ORDER BY id LIMIT 1').get();
    if(first)db.prepare('UPDATE prospect_email_templates SET is_default=CASE WHEN id=? THEN 1 ELSE 0 END').run(first.id);
  }
}

function humanize(raw,fallback=''){
  let text=String(raw||'').trim().replace(/[.。!！?？]+$/,'').trim();
  if(!text)text=String(fallback||'').trim();
  if(!text)return '';
  text=text.replace(/^que\s+/i,'').trim();
  return text?text.charAt(0).toLocaleLowerCase('pt-PT')+text.slice(1):'';
}

function asset(value){
  const v=String(value||'').trim();
  if(!v)return '';
  if(/^https?:\/\//i.test(v))return v;
  return PORTAL_URL+(v.startsWith('/')?'':'/')+v;
}

/* Email clients may ignore object-fit. Keep sector photos at their natural aspect ratio. */
function naturalSectorEmailImages(html){
  return String(html||'').replace(/<img\b[^>]*>/gi,tag=>{
    if(!/\bsrc\s*=\s*["']\{(?:hero|imagem_[1-4])\}["']/i.test(tag))return tag;
    let next=tag
      .replace(/\sheight\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,'')
      .replace(/\sstyle\s*=\s*(["'])([\s\S]*?)\1/i,(all,quote,style)=>{
        const cleaned=style
          .replace(/(?:^|;)\s*height\s*:[^;]*/gi,'')
          .replace(/(?:^|;)\s*object-fit\s*:[^;]*/gi,'')
          .replace(/(?:^|;)\s*max-height\s*:[^;]*/gi,'')
          .trim()
          .replace(/^;+|;+$/g,'');
        return ' style='+quote+cleaned+';height:auto;'+quote;
      });
    if(!/\sstyle\s*=/i.test(next))next=next.replace(/\s*\/?\s*>$/,' style="height:auto;">');
    return next;
  });
}

function fill(text,p){
  const company=String(p?.company||p?.name||'').trim();
  const name=String(p?.name||'').trim();
  const observation=humanize(p?.email_observation,'há elementos interessantes na comunicação atual');
  const opportunity=humanize(p?.opportunity,p?.email_observation||'há espaço para tornar a comunicação mais clara e consistente');
  const idea=humanize(p?.idea,'começar por transformar esse ponto numa comunicação mais clara, regular e fácil de reconhecer');
  return naturalSectorEmailImages(text)
    .replace(/\{empresa\}/gi,company)
    .replace(/\{nome\}/gi,name)
    .replace(/\{observacao\}/gi,observation)
    .replace(/\{oportunidade\}/gi,opportunity)
    .replace(/\{problema\}/gi,opportunity)
    .replace(/\{ideia\}/gi,idea)
    .replace(/\{setor\}/gi,String(p?.sector||''))
    .replace(/\{area_email\}/gi,String(p?.email_area||''))
    .replace(/\{sector_headline\}/gi,String(p?.sector_headline||''))
    .replace(/\{sector_subheadline\}/gi,String(p?.sector_subheadline||''))
    .replace(/\{hero\}/gi,asset(p?.sector_hero))
    .replace(/\{imagem_1\}/gi,asset(p?.sector_image_1))
    .replace(/\{imagem_2\}/gi,asset(p?.sector_image_2))
    .replace(/\{imagem_3\}/gi,asset(p?.sector_image_3))
    .replace(/\{imagem_4\}/gi,asset(p?.sector_image_4))
    .replace(/\{vantagem_1\}/gi,String(p?.sector_advantage_1_title||''))
    .replace(/\{vantagem_1_texto\}/gi,String(p?.sector_advantage_1_text||''))
    .replace(/\{vantagem_2\}/gi,String(p?.sector_advantage_2_title||''))
    .replace(/\{vantagem_2_texto\}/gi,String(p?.sector_advantage_2_text||''))
    .replace(/\{vantagem_3\}/gi,String(p?.sector_advantage_3_title||''))
    .replace(/\{vantagem_3_texto\}/gi,String(p?.sector_advantage_3_text||''))
    .replace(/\{vantagem_4\}/gi,String(p?.sector_advantage_4_title||''))
    .replace(/\{vantagem_4_texto\}/gi,String(p?.sector_advantage_4_text||''))
    .replace(/\{lp_url\}/gi,p?.sector_landing_page_key?PORTAL_URL+'/'+encodeURIComponent(p.sector_landing_page_key):'')
    .replace(/\{landing_page_url\}/gi,p?.sector_landing_page_key?PORTAL_URL+'/'+encodeURIComponent(p.sector_landing_page_key):'');
}

function getTemplate(emailTemplateId){
  const tplId=Number(emailTemplateId||0);
  return tplId
    ?db.prepare('SELECT * FROM prospect_email_templates WHERE id=? AND is_active=1').get(tplId)
    :db.prepare('SELECT * FROM prospect_email_templates WHERE is_active=1 ORDER BY is_default DESC,id ASC LIMIT 1').get();
}

function prospectRow(userId){
  return db.prepare(`SELECT u.id,u.name,u.email,u.company,c.sector,c.email_area,c.email_observation,c.opportunity,c.idea,c.landing_page_id,c.email_template_id,
    s.headline sector_headline,s.subheadline sector_subheadline,s.hero_image sector_hero,
    s.image_1 sector_image_1,s.image_2 sector_image_2,s.image_3 sector_image_3,s.image_4 sector_image_4,
    s.advantage_1_title sector_advantage_1_title,s.advantage_1_text sector_advantage_1_text,
    s.advantage_2_title sector_advantage_2_title,s.advantage_2_text sector_advantage_2_text,
    s.advantage_3_title sector_advantage_3_title,s.advantage_3_text sector_advantage_3_text,
    s.advantage_4_title sector_advantage_4_title,s.advantage_4_text sector_advantage_4_text,
    s.landing_page_id sector_landing_page_id, alp.public_key sector_landing_page_key, alp.title sector_landing_page_title
    FROM users u LEFT JOIN prospect_crm c ON c.user_id=u.id
    LEFT JOIN prospect_sector_content s ON lower(TRIM(s.sector))=lower(TRIM(NULLIF(c.email_area,'')))
    LEFT JOIN landing_pages alp ON alp.id=s.landing_page_id AND alp.is_active=1
    WHERE u.id=? AND u.is_prospect=1`).get(Number(userId));
}

function resolveProspectApproach(userId,emailTemplateId){
  ensureTable();
  const p=prospectRow(userId);
  if(!p)return null;
  const tpl=getTemplate(emailTemplateId||p.email_template_id);
  if(!tpl)return {error:'Não existe nenhuma abordagem ativa.',prospect:p};
  return {
    prospect:p,
    template:tpl,
    source_name:tpl.name,
    subject:fill(tpl.subject,p),
    body:fill(tpl.body,p),
    dm_body:fill(tpl.dm_body||DEFAULT_DM_BODY,p),
    email_html:fill(tpl.html_body||'',p),
    email_format:String(tpl.html_body||'').trim()?'html':'text'
  };
}

function resolveProspectEmail(userId,landingPageId,emailTemplateId){
  ensureTable();
  const p=prospectRow(userId);
  if(!p)return null;

  const lpId=Number(landingPageId||p.landing_page_id||0);
  const selectedTemplateId=Number(emailTemplateId||p.email_template_id||0);
  const hasEmailArea=Boolean(String(p.email_area||'').trim());

  // Regra DUIT:
  // sem Área do email definida, a Landing Page associada é a fonte principal
  // do preview e do envio. Não se tenta inferir conteúdo pelo setor.
  if(!hasEmailArea&&lpId){
    const lp=db.prepare('SELECT * FROM landing_pages WHERE id=? AND is_active=1').get(lpId);
    if(!lp)return {error:'Landing Page não encontrada ou inativa.'};

    const pForLp={...p,sector_landing_page_key:lp.public_key,sector_landing_page_title:lp.title,sector_landing_page_id:lp.id};
    const subject=fill(lp.email_subject,pForLp)||('DUIT — '+lp.title);
    const body=fill(lp.email_body,pForLp);
    const emailHtml=fill(lp.email_html,pForLp);
    const emailFormat=String(lp.email_format||'text')==='html'&&emailHtml.trim()?'html':'text';

    if(emailFormat==='html'&&!emailHtml.trim())return {error:'A Landing Page associada está em modo HTML mas ainda não tem HTML configurado.'};
    if(emailFormat==='text'&&!body.trim())return {error:'A Landing Page associada ainda não tem texto de email configurado.'};

    return {
      prospect:pForLp,
      source_type:'landing_page_no_area',
      source_name:lp.title,
      landing_page:lp,
      template:null,
      subject,
      body,
      email_html:emailHtml,
      email_format:emailFormat
    };
  }

  // Quando existe Área do email, a abordagem selecionada pode definir o conteúdo
  // e a Landing Page funciona como destino do CTA.
  if(selectedTemplateId){
    const tpl=getTemplate(selectedTemplateId);
    if(!tpl)return {error:'A abordagem selecionada não existe ou está inativa.'};

    let lp=null;
    if(lpId){
      lp=db.prepare('SELECT * FROM landing_pages WHERE id=? AND is_active=1').get(lpId);
      if(!lp)return {error:'Landing Page não encontrada ou inativa.'};
    }

    // O destino de {lp_url} tem de ser a LP efetiva do email (não uma LP antiga da área).
    const pForLp=lp?{...p,sector_landing_page_key:lp.public_key,sector_landing_page_title:lp.title,sector_landing_page_id:lp.id}:p;
    return {
      prospect:pForLp,
      source_type:'selected_template',
      source_name:tpl.name,
      landing_page:lp,
      template:tpl,
      subject:fill(tpl.subject,pForLp),
      body:fill(tpl.body,pForLp),
      email_html:fill(tpl.html_body||'',pForLp),
      email_format:String(tpl.html_body||'').trim()?'html':'text'
    };
  }

  // Compatibilidade: se não houver abordagem explícita e a LP tiver o seu
  // próprio email configurado, mantém-se o comportamento antigo.
  if(lpId){
    const lp=db.prepare('SELECT * FROM landing_pages WHERE id=? AND is_active=1').get(lpId);
    if(!lp)return {error:'Landing Page não encontrada ou inativa.'};
    const pForLp={...p,sector_landing_page_key:lp.public_key,sector_landing_page_title:lp.title,sector_landing_page_id:lp.id};
    const subject=fill(lp.email_subject,pForLp)||('DUIT — '+lp.title);
    const body=fill(lp.email_body,pForLp);
    const emailHtml=fill(lp.email_html,pForLp);
    const emailFormat=String(lp.email_format||'text')==='html'&&emailHtml.trim()?'html':'text';
    if(emailFormat==='html'&&!emailHtml.trim())return {error:'Esta Landing Page está em modo HTML mas ainda não tem HTML configurado.'};
    if(emailFormat==='text'&&!body.trim())return {error:'Esta Landing Page ainda não tem texto de email configurado.'};
    return {prospect:pForLp,source_type:'landing_page',source_name:lp.title,landing_page:lp,template:null,subject,body,email_html:emailHtml,email_format:emailFormat};
  }

  const tpl=getTemplate(null);
  if(!tpl)return {error:'Não existe nenhuma abordagem ativa.'};
  return {prospect:p,source_type:'default_template',source_name:tpl.name,landing_page:null,template:tpl,subject:fill(tpl.subject,p),body:fill(tpl.body,p),email_html:fill(tpl.html_body||'',p),email_format:String(tpl.html_body||'').trim()?'html':'text'};
}

module.exports={ensureTable,fill,resolveProspectApproach,resolveProspectEmail,DEFAULT_DM_BODY};
