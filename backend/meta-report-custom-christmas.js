'use strict';
/* DUIT — relatório pontual 1–31 dezembro 2024/2025.
   Apenas leitura: não modifica contas, publicações nem relatórios mensais. */
const db=require('./db');
const {requireAdmin}=require('./auth');
const puppeteer=require('puppeteer-core');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>x===null||x===undefined?'Não disponível':Number(x).toLocaleString('pt-PT');
const dateLisbon=x=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x));
const datePt=x=>new Date(x).toLocaleString('pt-PT',{timeZone:'Europe/Lisbon',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const total=(arr,k)=>arr.reduce((s,p)=>s+(typeof p[k]==='number'?p[k]:0),0);
const urlOk=x=>/^https:\/\//i.test(String(x||''))?String(x):'';
async function graph(node,params={},accessToken) {
  const version=process.env.META_GRAPH_VERSION;
  if(!version||!accessToken)throw Error('Credenciais Meta indisponíveis.');
  const u=new URL('https://graph.facebook.com/'+version+'/'+node.replace(/^\//,''));
  Object.entries(params).forEach(([k,v])=>v!==undefined&&u.searchParams.set(k,String(v)));
  u.searchParams.set('access_token',accessToken);
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),25000);
  try{
    const response=await fetch(u,{signal:controller.signal});
    const body=await response.json().catch(()=>({}));
    if(!response.ok||body.error)throw Error(body.error?.message||('Meta HTTP '+response.status));
    return body;
  }finally{clearTimeout(timer);}
}
async function listing(node,params,t) {
  const out=[];let cursor;
  for(let page=0;page<20;page++){
    const data=await graph(node,{...params,...(cursor?{after:cursor}:{})},t);
    out.push(...(data.data||[]));
    if(!data.paging?.cursors?.after||!data.paging?.next||!data.data?.length)break;
    cursor=data.paging.cursors.after;
    if(out.length>=2000)break;
  }
  return out;
}
async function metric(id,keys,t) {
  const result={};
  for(const key of keys){
    try {
      const d=await graph(id+'/insights',{metric:key},t);
      const v=d.data?.[0]?.values?.[0]?.value??d.data?.[0]?.value;
      if(typeof v==='number'&&Number.isFinite(v))result[key]=v;
    } catch(_) { /* métricas não suportadas ou indisponíveis são N/D, nunca zero inventado */ }
  }
  return result;
}
async function collect(userId) {
  const a=db.prepare('SELECT a.*,u.name AS client_name,u.company AS client_company FROM meta_client_assets a JOIN users u ON u.id=a.user_id WHERE a.user_id=? AND a.is_active=1').get(userId);
  if(!a)throw Error('Cliente sem conta Meta associada no módulo Relatórios Meta.');
  const sys=process.env.META_SYSTEM_USER_TOKEN||process.env.META_ACCESS_TOKEN;
  if(!sys)throw Error('Token Meta do módulo Relatórios Meta indisponível.');
  const pages=await listing('me/accounts',{fields:'id,name,access_token,instagram_business_account{id,username}',limit:100},sys);
  const page=pages.find(x=>String(x.id)===String(a.page_id));
  if(!page?.access_token)throw Error('A Página do cliente não está acessível no token Meta atual.');
  const fbToken=page.access_token,igId=page.instagram_business_account?.id||a.instagram_account_id;
  const results=[];
  for(const year of [2024,2025]){
    const since=Math.floor(Date.UTC(year,10,30)/1000),until=Math.floor(Date.UTC(year+1,0,2)/1000);
    const inside=x=>{const d=dateLisbon(x);return d>=year+'-12-01'&&d<=year+'-12-31';};
    const fbRaw=await listing(a.page_id+'/posts',{fields:'id,message,created_time,permalink_url,full_picture,shares,reactions.limit(0).summary(true),comments.limit(0).summary(true),attachments{media_type,type,url,media,target,subattachments{media_type,type,url,media,target}}',since,until,limit:100},fbToken);
    const fb=[];
    for(const p of fbRaw.filter(p=>p.created_time&&inside(p.created_time))){
      const m=await metric(p.id,['post_impressions','post_impressions_unique','post_video_views'],fbToken);
      fb.push({network:'Facebook',date:p.created_time,text:p.message||'',image:p.full_picture||p.attachments?.data?.[0]?.media?.image?.src||'',link:p.permalink_url||'',views:m.post_video_views??null,impressions:m.post_impressions??null,reach:m.post_impressions_unique??null,interactions:Number(p.reactions?.summary?.total_count||0)+Number(p.comments?.summary?.total_count||0)+Number(p.shares?.count||0)});
    }
    const ig=[];
    if(igId){
      const igRaw=await listing(igId+'/media',{fields:'id,caption,media_type,media_product_type,timestamp,permalink,media_url,thumbnail_url,like_count,comments_count',since,until,limit:100},fbToken);
      for(const p of igRaw.filter(p=>p.timestamp&&inside(p.timestamp))){
        const m=await metric(p.id,['views','plays','reach','impressions','total_interactions','shares','saved'],fbToken);
        ig.push({network:'Instagram',date:p.timestamp,text:p.caption||'',image:p.thumbnail_url||p.media_url||'',link:p.permalink||'',views:m.views??m.plays??null,impressions:m.impressions??null,reach:m.reach??null,interactions:m.total_interactions??(Number(p.like_count||0)+Number(p.comments_count||0)+Number(m.shares||0)+Number(m.saved||0))});
      }
    }
    results.push({year,fb,ig});
  }
  return {client:a.client_company||a.client_name,results};
}
function html(data){
  const years=data.results;
  const summary=years.map(y=>{
    const all=[...y.fb,...y.ig];const available=all.filter(p=>p.views!==null);
    return '<div class="year-summary"><h2>'+y.year+'</h2><p><strong>'+all.length+'</strong> conteúdos · '+y.fb.length+' Facebook · '+y.ig.length+' Instagram</p><p>Visualizações conhecidas: <strong>'+fmt(total(available,'views'))+'</strong> ('+available.length+' de '+all.length+' conteúdos com dados)</p></div>';
  }).join('');
  const post=p=>'<article class="post"><div class="visual">'+(urlOk(p.image)?'<img src="'+esc(urlOk(p.image))+'" alt="Imagem original da publicação">':'<div class="empty">Imagem indisponível</div>')+'</div><div class="copy"><div class="network">'+esc(p.network)+' · '+esc(datePt(p.date))+'</div><div class="metrics"><span>Visualizações: <b>'+fmt(p.views)+'</b></span><span>Impressões: <b>'+fmt(p.impressions)+'</b></span><span>Alcance: <b>'+fmt(p.reach)+'</b></span><span>Interações: <b>'+fmt(p.interactions)+'</b></span></div><div class="caption">'+esc(p.text||'Sem texto na publicação.')+'</div>'+(urlOk(p.link)?'<a href="'+esc(urlOk(p.link))+'">'+esc(p.link)+'</a>':'<small>Ligação não disponível</small>')+'</div></article>';
  const sections=years.map(y=>'<section class="year"><h2>Publicações · '+y.year+'</h2><p class="subtitle">1 a 31 de dezembro · Facebook e Instagram</p>'+([...y.fb,...y.ig].sort((a,b)=>a.date.localeCompare(b.date)).map(post).join('')||'<p>Nenhuma publicação devolvida pela Meta neste intervalo.</p>')+'</section>').join('');
  return '<!doctype html><html lang="pt"><head><meta charset="UTF-8"><style>@page{size:A4;margin:16mm 15mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#1d1b19;margin:0;font-size:12px}h1{font-size:36px;margin:12px 0}h2{font-size:22px;margin-bottom:8px}.cover{background:#1d1b19;color:#fff;padding:22mm 15mm;margin:-16mm -15mm 16mm;min-height:110mm}.eyebrow{letter-spacing:2px;text-transform:uppercase;color:#ceaa4f}.year-summary{padding:10mm 0;border-bottom:1px solid #ddd}.year{break-before:page}.subtitle{color:#777}.post{display:grid;grid-template-columns:58mm 1fr;gap:8mm;padding:7mm 0;border-top:1px solid #ddd;break-inside:avoid}.visual{width:58mm;min-height:45mm;background:#f0ede8;display:flex;align-items:center;justify-content:center}.visual img{width:100%;height:auto;max-height:80mm;object-fit:contain}.empty{color:#888;text-align:center;padding:8mm}.network{font-weight:bold;font-size:12px;margin-bottom:4mm}.metrics{display:grid;grid-template-columns:1fr 1fr;gap:2mm;margin-bottom:4mm;font-size:10px}.caption{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55}.copy a{display:block;color:#444;margin-top:3mm;word-break:break-all;font-size:9px}.note{font-size:10px;color:#666;line-height:1.6;margin:8mm 0}</style></head><body><header class="cover"><div class="eyebrow">SEVEN FITNESS CLUB · ANÁLISE HISTÓRICA</div><h1>Dezembro<br>2024 / 2025</h1><p>'+esc(data.client)+'</p><p>Publicações de 22 a 25 de dezembro</p></header><h2>Comparação dos períodos</h2>'+summary+'<p class="note">Fonte: Meta Graph API. As métricas são consultadas no momento da geração, não representam necessariamente o valor registado em dezembro de cada ano. “Não disponível” significa que a Meta não disponibilizou o indicador; não equivale a zero. Impressões e visualizações são indicadores diferentes. A ausência de conteúdos pode resultar de limitações da API.</p>'+sections+'</body></html>';
}
module.exports={register(app){
  app.get('/api/meta/custom-christmas/clients',requireAdmin,(_req,res)=>{
    const rows=db.prepare('SELECT a.user_id,u.name,u.company,a.page_name FROM meta_client_assets a JOIN users u ON u.id=a.user_id WHERE a.is_active=1 ORDER BY u.company,u.name').all();
    res.json(rows);
  });
  app.post('/api/meta/custom-christmas/:userId/pdf',requireAdmin,async(req,res)=>{
    const uid=Number(req.params.userId);
    if(!Number.isSafeInteger(uid)||uid<1)return res.status(400).json({error:'Cliente inválido.'});
    let browser;
    try{
      const data=await collect(uid);
      browser=await puppeteer.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage']});
      const page=await browser.newPage();
      await page.setContent(html(data),{waitUntil:'networkidle0',timeout:60000});
      const pdf=await page.pdf({printBackground:true,preferCSSPageSize:true});
      res.set({'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="seven-dezembro-2024-2025.pdf"','Cache-Control':'no-store'});
      res.end(pdf);
    }catch(e){if(!res.headersSent)res.status(502).json({error:String(e.message||e)});}
    finally{if(browser)await browser.close().catch(()=>{});}
  });
}};