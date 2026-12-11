/* DUIT — Prospecção: execução manual, progresso real e diagnóstico por fonte. */
(()=>{
 'use strict';
 const endpoint='/api/crm/prospect-automation';
 let loading=false,startedAt=0,lastWasRunning=false,lastCrmRefreshRun=0;
 // O painel pertence apenas à vista Prospects, nunca a Leads.
 function isProspectsView(){return typeof state!=='undefined'&&state.view==='prospects';}
 const safe=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function styles(){
  if(document.getElementById('duit-auto-css'))return;
  const st=document.createElement('style');st.id='duit-auto-css';
  st.textContent=[
   '.duit-auto{background:#fff;margin:0 0 18px;padding:20px 24px;border-radius:17px;box-shadow:0 6px 25px rgba(0,0,0,.065);font-family:inherit}',
   '.duit-auto-top{display:flex;justify-content:space-between;align-items:center;gap:18px;flex-wrap:wrap}',
   '.duit-auto h3{margin:0 0 5px;color:#192a30;font-size:17px;font-weight:750}',
   '.duit-auto p{font-size:12px;color:#68747b;margin:4px 0;line-height:1.55}',
   '.duit-auto-actions{display:flex;align-items:center;flex-wrap:wrap;gap:13px}',
   '.duit-auto-button{background:#ffd200;color:#132326;border:0;border-radius:11px;font-weight:800;cursor:pointer;padding:12px 19px;font-family:inherit}',
   '.duit-auto-button:disabled{opacity:.55;cursor:not-allowed}',
   '.duit-auto-check{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:800;color:#253537}',
   '.duit-auto-check input{width:17px;height:17px;accent-color:#16b3b1}',
   '.duit-auto-info{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:8px;color:#45616a;font-size:12px}',
   '.duit-auto-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#cbd5da}',
   '.duit-auto-dot.busy{background:#16b3b1;box-shadow:0 0 0 4px rgba(22,179,177,.13)}',
   '.duit-auto-loader{margin-top:18px;padding:18px;border-radius:13px;background:#f6faf9;border:1px solid #e6f0ee}',
   '.duit-auto-loader[hidden],.duit-auto-errors[hidden]{display:none!important}',
   '.duit-auto-loading-header{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}',
   '.duit-auto-spin{display:inline-block;width:19px;height:19px;border:3px solid #d5efed;border-top-color:#16b3b1;border-radius:50%;animation:duit-auto-spin .75s linear infinite;flex-shrink:0}',
   '@keyframes duit-auto-spin{to{transform:rotate(360deg)}}',
   '.duit-auto-loading-label{display:flex;align-items:center;gap:10px;font-size:13px;font-weight:800;color:#203b3e}',
   '.duit-auto-pct{font-size:12px;font-weight:800;color:#187f7c}',
   '.duit-auto-track{height:9px;overflow:hidden;border-radius:999px;background:#e4eeec;margin:13px 0 10px}',
   '.duit-auto-fill{height:100%;width:0%;border-radius:999px;background:linear-gradient(90deg,#16b3b1,#ffd200);transition:width .5s ease}',
   '.duit-auto-detail{font-size:12px;color:#49656a;overflow-wrap:anywhere}',
   '.duit-auto-metrics{display:flex;flex-wrap:wrap;gap:14px;margin-top:10px;color:#48616b;font-size:12px;font-variant-numeric:tabular-nums}',
   '.duit-auto-metrics b{color:#1e3437}',
   '.duit-auto-result{font-size:12px;color:#41525c;margin-top:9px}',
   '.duit-auto-rotation{font-size:12px;color:#186e71;margin-top:8px;line-height:1.55}.duit-auto-rotation strong{color:#183e41}',
   '.duit-auto-reasons{font-size:11px;color:#667785;margin-top:4px;line-height:1.55}',
   '.duit-auto-errors{margin-top:12px;border-top:1px solid #edf0f0;padding-top:10px}',
   '.duit-auto-errors summary{cursor:pointer;color:#a2562f;font-size:12px;font-weight:700}',
   '.duit-auto-errors ul{padding:0 0 0 18px;margin:9px 0 0;display:grid;gap:6px}',
   '.duit-auto-errors li{font-size:11px;color:#6b5350;overflow-wrap:anywhere;line-height:1.5}',
   '.duit-auto-source-list li{font-size:11px;color:#405b62;overflow-wrap:anywhere;line-height:1.6}',
   '.duit-auto-note{font-size:11px!important;color:#77858a!important;margin-top:9px!important}',
   '.duit-custom-search{margin:18px 0 0;padding-top:16px;border-top:1px solid #ecf1f1}',
   '.duit-custom-search label{display:block;color:#223a3b;font-size:13px;font-weight:800;margin-bottom:8px}',
   '.duit-custom-row{display:flex;align-items:center;gap:9px;flex-wrap:wrap}',
   '.duit-custom-row input{min-height:43px;box-sizing:border-box;flex:1;min-width:220px;border:1px solid #dfe6e6!important;background:#fafdfd!important;border-radius:10px;padding:10px 12px;font-size:13px;font-family:inherit;color:#223132}',
   '.duit-custom-link{display:inline-flex;align-items:center;justify-content:center;min-height:43px;box-sizing:border-box;padding:10px 16px;border-radius:10px;background:#eef8f7;text-decoration:none;color:#167d7d;font-size:12px;font-weight:800}',
   '.duit-custom-link[aria-disabled=true]{opacity:.45;pointer-events:none}',
   '.duit-custom-help{margin-top:7px!important;font-size:11px!important;color:#697b81!important}',
   '.duit-custom-row button:disabled{opacity:.55}',
   '@media(max-width:600px){.duit-custom-row input{width:100%;flex-basis:100%}}',
   '@media(max-width:700px){.duit-auto{padding:16px}.duit-auto-top{align-items:flex-start}.duit-auto-actions{width:100%;justify-content:space-between}}',
   '@media(prefers-reduced-motion:reduce){.duit-auto-spin{animation:none}.duit-auto-fill{transition:none}}'
  ].join('');
  document.head.appendChild(st);
 }
 async function request(url,method,body){
  const res=await fetch(url,{method:method||'GET',credentials:'same-origin',cache:'no-store',
   headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  let data;try{data=await res.json();}catch(_){data={};}
  if(!res.ok)throw Error(data.error||'Erro HTTP '+res.status);
  return data;
 }
 function fmt(s){
  if(!s)return '—';
  const date=new Date(String(s).replace(' ','T')+'Z');
  return Number.isNaN(date.getTime())?String(s):date.toLocaleString('pt-PT',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'});
 }
 const phases={google_unavailable:'Google indisponível: a consultar diretórios empresariais',searching:'A pesquisar no Google por região e setor',search_done:'Nova pesquisa concluída',preparing:'A preparar fontes',fetching:'A abrir página',extracting:'A identificar empresas',validating:'A verificar emails profissionais',crawling:'A visitar fichas de empresas',source_done:'Fonte analisada',importing:'A importar para o CRM',finished:'A terminar',completed:'Concluída',failed:'Erro na pesquisa',error:'Erro nesta fonte'};
 function elapsed(start){
  const seconds=Math.max(0,Math.floor((Date.now()-start)/1000));
  return Math.floor(seconds/60)+'m '+String(seconds%60).padStart(2,'0')+'s';
 }
 function render(data){
  const root=document.getElementById('duit-prospect-auto');if(!root)return;
  const row=(data.recent||[])[0]||null,p=row?.progress||{},running=!!data.running;
  const hadActiveRun=lastWasRunning;
  lastWasRunning=running;
  root.querySelector('[data-enabled]').checked=!!data.enabled;
  const btn=root.querySelector('[data-start]');btn.disabled=running;btn.textContent=running?'Pesquisa em curso…':'Pesquisar agora';
  const customButton=root.querySelector('[data-custom-start]');
  if(customButton){customButton.disabled=running;customButton.textContent=running?'Pesquisa em curso…':'Pesquisar no portal';}
  const state=root.querySelector('[data-state]'),metrics=root.querySelector('[data-result]'),loader=root.querySelector('[data-loader]');
  const dot=root.querySelector('[data-dot]');
  dot.classList.toggle('busy',running);
  if(!row){
   state.textContent='Ainda não há pesquisas registadas.';metrics.textContent='';
   loader.hidden=true;root.querySelector('[data-errors]').hidden=true;
   return;
  }
  const stateLabels={running:'A pesquisar',completed:'Concluída',no_new:'Sem novos contactos',blocked:'Google limitado e sem contactos novos',failed:'Falhou',interrupted:'Interrompida'};
  const completedLabel=row.status==='completed'?(Number(row.imported||0)===0?'Concluída sem novos contactos':Number(row.error_count||0)>0?'Concluída com avisos':'Concluída'):(stateLabels[row.status]||row.status);
  state.textContent=completedLabel+' · '+fmt(row.started_at);
  metrics.textContent='Última pesquisa — encontrados: '+(row.candidates_found||0)+' · importados: '+(row.imported||0)+' · ignorados: '+(row.skipped||0)+' · erros: '+(row.error_count||0);
  const totals=root.querySelector('[data-crm-total]');
  const total=Number(data.crmCounts?.total);
  const fromNera=Number(data.crmCounts?.fromNera);
  totals.textContent=Number.isFinite(total)
   ? 'CRM — '+total+' contactos no total'+(Number.isFinite(fromNera)?' · '+fromNera+' provenientes de fontes NERA':'')
   : '';
  const reasons=p.skipReasons||{};
  const explanation=[
   ['existingEmail','Email existente'],['existingCompany','Empresa existente'],
   ['existingWebsite','Site existente'],['previouslyDeleted','Apagado anteriormente'],['invalid','Dados incompletos']
  ].filter(pair=>Number(reasons[pair[0]]||0)>0).map(pair=>pair[1]+': '+reasons[pair[0]]);
  root.querySelector('[data-reasons]').textContent=[p.resultMessage,explanation.length?'Contactos ignorados — '+explanation.join(' · '):''].filter(Boolean).join(' · ');
  const rotation=root.querySelector('[data-rotation]');
  if(row.custom_value){
   const parts=['Pesquisa escolhida: '+row.custom_value];
   if(p.topicCategory){
    parts.push('Diretório do setor: '+p.topicCategory);
    parts.push('Páginas consultadas: '+(p.pagesDone||0)+'/'+(p.pagesTotal||0));
   }
   if(p.queriesTotal)parts.push('Consultas Google: '+(p.queriesDone||0)+'/'+p.queriesTotal);
   if(!p.topicCategory&&p.discoveredUrls!=null)parts.push('Páginas descobertas no Google: '+p.discoveredUrls);
   if(p.extracted!=null)parts.push('Contactos nas fichas: '+p.extracted+' · Duplicados na ronda: '+(p.rejectedDuplicate||0)+' · Emails rejeitados: '+(p.rejectedEmail||0));
   rotation.textContent=parts.join(' · ');
  }else if(p.queriesTotal>0){
   const parts=[];
   if(p.currentQuery)parts.push('Última pesquisa: '+p.currentQuery);
   parts.push('Pesquisas por região/setor: '+(p.queriesDone||0)+'/'+p.queriesTotal);
   parts.push('Novas páginas encontradas: '+(p.discoveredUrls||0));
   if(p.extracted!=null)parts.push('Contactos nas fichas: '+p.extracted+' · Duplicados na ronda: '+(p.rejectedDuplicate||0)+' · Emails rejeitados: '+(p.rejectedEmail||0));
   parts.push('URLs já analisados anteriormente: '+(p.alreadyResearched||0));
   if(p.googleStatus==='unavailable')parts.push('Google limitado — pesquisa continuada em diretórios públicos');
   rotation.textContent=parts.join(' · ');
  }else if(data.rotation&&data.rotation.topicsTotal){
   rotation.textContent='Rotação por '+data.rotation.topicsTotal+' combinações de região/setor disponível para novas pesquisas.';
  }else rotation.textContent='';
  loader.hidden=!running;
  if(running){
   const percent=(p.queriesTotal>0)
    ? Math.min(99,Math.floor(20*(p.queriesDone||0)/p.queriesTotal+
       80*(p.sourcesTotal?((p.sourcesDone||0)/p.sourcesTotal):0)))
    : (p.sourcesTotal?Math.min(99,Math.floor(100*(p.sourcesDone||0)/p.sourcesTotal)):0);
   root.querySelector('[data-fill]').style.width=percent+'%';
   root.querySelector('[data-percent]').textContent=percent+'% da ronda';
   root.querySelector('[data-phase]').textContent=phases[p.phase]||'A pesquisar';
   root.querySelector('[data-current]').textContent=(p.phase==='searching'?p.currentQuery:p.currentSource)||'A iniciar pesquisa…';
   root.querySelector('[data-pages]').textContent=(p.pagesDone||0)+' / '+(p.pagesTotal||0);
   root.querySelector('[data-sources]').textContent=(p.sourcesDone||0)+' / '+(p.sourcesTotal||0);
   root.querySelector('[data-found]').textContent=p.found||0;
   root.querySelector('[data-extracted]').textContent=p.extracted||0;
   const d=String(row.started_at||'').replace(' ','T')+'Z';
   startedAt=new Date(d).getTime()||Date.now();
   root.querySelector('[data-elapsed]').textContent=elapsed(startedAt);
  }
  const sourceReports=Array.isArray(p.sourceReports)?p.sourceReports:[];
  const sourcePanel=root.querySelector('[data-source-report]');
  sourcePanel.hidden=!sourceReports.length;
  const sourceList=root.querySelector('[data-source-report-list]');
  sourceList.replaceChildren();
  for(const entry of sourceReports){
   const li=document.createElement('li');
   li.textContent=(entry.source||entry.url||'Página')+
    ' — emails na página: '+(entry.emailsOnPage||0)+
    ' · fichas extraídas: '+(entry.cardsExtracted||0)+
    ' · aceites: '+(entry.accepted||0)+
    (entry.error?' · erro: '+entry.error:'');
   sourceList.appendChild(li);
  }
  const errors=Array.isArray(row.errors)?row.errors:[];
  const details=root.querySelector('[data-errors]'),list=root.querySelector('[data-error-list]');
  details.hidden=!errors.length;
  root.querySelector('[data-error-count]').textContent=row.error_count||errors.length;
  list.replaceChildren();
  for(const item of errors.slice(-12)){
   const li=document.createElement('li');
   li.textContent=(item.source?item.source+' — ':'')+(item.error||'Erro desconhecido');
   list.appendChild(li);
  }
  // Uma importação bem sucedida deve aparecer imediatamente na tabela do CRM,
  // sem exigir ao utilizador sair da página ou atualizar o navegador.
  if(isProspectsView()&&hadActiveRun&&!running&&Number(row.imported||0)>0&&row.id!==lastCrmRefreshRun){
   lastCrmRefreshRun=row.id;
   if(typeof window.viewProspects==='function'){
    Promise.resolve().then(()=>window.viewProspects(document.getElementById('main'))).catch(err=>{
     console.warn('[prospect-auto] atualização da tabela:',err.message);
    });
   }
  }
 }
 async function refresh(force){
  if(!isProspectsView())return;
  const root=document.getElementById('duit-prospect-auto');
  if(!root||loading)return;
  const now=Date.now();if(!force&&!lastWasRunning&&now-lastFetch<14000)return;
  loading=true;lastFetch=now;
  try{render(await request(endpoint));}
  catch(e){root.querySelector('[data-state]').textContent='Não foi possível consultar a pesquisa: '+e.message;}
  finally{loading=false;}
 }
 let lastFetch=0;
 function mount(){
  if(!isProspectsView()){
   document.getElementById('duit-prospect-auto')?.remove();
   return;
  }
  const main=document.getElementById('main'),kpis=main?.querySelector('.crm-kpis');
  if(!kpis||main.querySelector('#duit-prospect-auto'))return;
  styles();
  const el=document.createElement('section');el.id='duit-prospect-auto';el.className='duit-auto';
  el.innerHTML=[
   '<div class="duit-auto-top"><div><h3>Prospecção automática DUIT</h3>',
   '<p>Dias úteis às 09:00 · Hora de Lisboa · Pesquisa por setor e fontes públicas · Até 100 empresas por execução</p>',
   '<div class="duit-auto-info"><span data-dot class="duit-auto-dot"></span><span data-state>A consultar estado…</span></div>',
   '<div data-result class="duit-auto-result"></div><div data-crm-total class="duit-auto-result"></div><div class="duit-auto-rotation" data-rotation></div><div class="duit-auto-reasons" data-reasons></div></div>',
   '<div class="duit-auto-actions"><label class="duit-auto-check"><input data-enabled type="checkbox" checked> ATIVA</label>',
   '<button class="duit-auto-button" type="button" data-start>Pesquisar agora</button></div></div>',
   '<form class="duit-custom-search" data-custom-form autocomplete="off">',
   '<label for="duit-custom-input">Pesquisar o que quiser</label>',
   '<div class="duit-custom-row"><input id="duit-custom-input" data-custom-input type="text" maxlength="240" required',
   ' placeholder="Ex.: imobiliárias em Vila Real, psicólogos em Braga ou https://empresa.pt">',
   '<button type="submit" class="duit-auto-button" data-custom-start>Pesquisar no portal</button>',
   '<a class="duit-custom-link" data-google-link target="_blank" rel="noopener noreferrer" aria-disabled="true">Abrir no Google</a></div>',
   '<p class="duit-custom-help" data-custom-help>Para setores conhecidos, o portal consulta diretórios de empresas com emails públicos. Para pesquisa livre, utiliza o Google; se este limitar o servidor, pode abrir os resultados no navegador ou analisar diretamente um site.</p>',
   '</form>',
   '<div class="duit-auto-loader" data-loader hidden role="status" aria-live="polite">',
   '<div class="duit-auto-loading-header"><div class="duit-auto-loading-label"><span class="duit-auto-spin" aria-hidden="true"></span>',
   '<span data-phase>A preparar pesquisa…</span></div><span class="duit-auto-pct" data-percent>0% das fontes</span></div>',
   '<div class="duit-auto-track" role="progressbar" aria-label="Progresso das fontes"><div class="duit-auto-fill" data-fill></div></div>',
   '<div class="duit-auto-detail">A analisar: <strong data-current>—</strong></div>',
   '<div class="duit-auto-metrics"><span>Fontes: <b data-sources>0 / 0</b></span>',
   '<span>Páginas: <b data-pages>0 / 0</b></span><span>Emails identificados: <b data-extracted>0</b></span><span>Contactos válidos: <b data-found>0</b></span>',
   '<span>Tempo: <b data-elapsed>0m 00s</b></span></div></div>',
   '<details class="duit-auto-errors" data-errors hidden><summary>Ver erros da última pesquisa (<span data-error-count>0</span>)</summary>',
   '<ul data-error-list></ul></details>',
   '<details class="duit-auto-errors" data-source-report hidden><summary>Ver diagnóstico por fonte (emails, fichas e contactos aceites)</summary><ul class="duit-auto-source-list" data-source-report-list></ul></details>',
   '<p class="duit-auto-note">Fontes públicas. Os contactos são validados antes da importação. Não envia emails automaticamente.</p>'
  ].join('');
  kpis.parentNode.insertBefore(el,kpis);
  el.querySelector('[data-start]').addEventListener('click',async()=>{
   const btn=el.querySelector('[data-start]');btn.disabled=true;btn.textContent='A iniciar…';
   try{await request(endpoint+'/run','POST');lastWasRunning=true;lastFetch=0;await refresh(true);}
   catch(e){el.querySelector('[data-state]').textContent=e.message;btn.disabled=false;btn.textContent='Pesquisar agora';}
  });
  const form=el.querySelector('[data-custom-form]');
  const input=el.querySelector('[data-custom-input]');
  const google=el.querySelector('[data-google-link]');
  const customHelp=el.querySelector('[data-custom-help]');
  const updateLink=()=>{
   const value=input.value.trim();
   google.toggleAttribute('href',!!value);
   google.setAttribute('aria-disabled',value?'false':'true');
   if(value)google.href='https://www.google.com/search?hl=pt-PT&gl=pt&q='+encodeURIComponent(value);
  };
  input.addEventListener('input',updateLink);
  form.addEventListener('submit',async ev=>{
   ev.preventDefault();
   const value=input.value.trim();
   if(value.length<3){customHelp.textContent='Indique uma pesquisa com pelo menos 3 caracteres.';return;}
   const b=el.querySelector('[data-custom-start]');
   b.disabled=true;b.textContent='A iniciar pesquisa…';
   customHelp.textContent='A iniciar a pesquisa personalizada: '+value;
   try{
    await request(endpoint+'/run','POST',{input:value});
    lastWasRunning=true;lastFetch=0;await refresh(true);
    customHelp.textContent='A pesquisar: '+value+' · Pode acompanhar o progresso acima.';
   }catch(e){
    customHelp.textContent='Não foi possível iniciar: '+e.message;
    b.disabled=false;b.textContent='Pesquisar no portal';
   }
  });
  el.querySelector('[data-enabled]').addEventListener('change',async ev=>{
   const check=ev.target;check.disabled=true;
   try{await request(endpoint+'/settings','POST',{enabled:check.checked});}
   catch(e){el.querySelector('[data-state]').textContent=e.message;}
   finally{check.disabled=false;lastFetch=0;await refresh(true);}
  });
  refresh(true);
 }
 const observer=new MutationObserver(mount);
 if(document.body)observer.observe(document.body,{childList:true,subtree:true});
 else document.addEventListener('DOMContentLoaded',()=>observer.observe(document.body,{childList:true,subtree:true}),{once:true});
 setInterval(()=>{if(document.getElementById('duit-prospect-auto'))refresh(false);},2000);
 mount();
})();
