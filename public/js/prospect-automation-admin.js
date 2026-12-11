/* DUIT — Controlo da prospeção automática, apenas no painel administrativo. */
(()=>{
 'use strict';
 const apiPath='/api/crm/prospect-automation';
 let loading=false,initialized=false;
 function addStyles(){
  if(document.getElementById('duit-auto-css'))return;
  const css=document.createElement('style');css.id='duit-auto-css';
  css.textContent='.duit-auto{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;background:#fff;padding:19px 22px;margin:0 0 18px;border-radius:16px;box-shadow:0 6px 25px rgba(0,0,0,.065)}.duit-auto h3{margin:0 0 6px;font-size:17px;color:#16282a}.duit-auto p{font-size:12px;color:#68747b;margin:0}.duit-auto-actions{display:flex;align-items:center;flex-wrap:wrap;gap:12px}.duit-auto-btn{background:#ffd200;color:#132326;border:0;border-radius:10px;font-weight:700;cursor:pointer;padding:12px 18px}.duit-auto-btn:disabled{opacity:.55;cursor:not-allowed}.duit-auto-toggle{display:flex;align-items:center;gap:7px;font-size:13px;font-weight:600;color:#253537}.duit-auto-toggle input{accent-color:#16b3b1;width:17px;height:17px}.duit-auto-stats{margin-top:7px!important;color:#37484d!important}.duit-auto-note{font-size:11px!important;color:#77858a!important;margin-top:8px!important}@media(max-width:750px){.duit-auto{align-items:flex-start;flex-direction:column}}';
  document.head.appendChild(css);
 }
 async function request(url,method,body){
  const res=await fetch(url,{method:method||'GET',credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  let data;try{data=await res.json();}catch(_){data={};}
  if(!res.ok)throw Error(data.error||'Erro HTTP '+res.status);
  return data;
 }
 function fmt(value){
  if(!value)return '—';
  const date=new Date(value.replace(' ','T')+'Z');
  return Number.isNaN(date.getTime())?value:date.toLocaleString('pt-PT',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'});
 }
 async function refresh(){
  const root=document.getElementById('duit-prospect-auto');
  if(!root||loading)return;
  loading=true;
  const state=root.querySelector('[data-state]'), stats=root.querySelector('[data-stats]');
  const start=root.querySelector('[data-start]'),enabled=root.querySelector('[data-enabled]');
  try{
   const data=await request(apiPath);
   enabled.checked=!!data.enabled;
   start.disabled=!!data.running;
   start.textContent=data.running?'Pesquisa em curso…':'Pesquisar agora';
   const last=(data.recent||[])[0];
   const statusMap={running:'A pesquisar',completed:'Concluída',failed:'Erro',interrupted:'Interrompida'};
   if(!last){state.textContent='Ainda sem execuções.';stats.textContent='';}
   else{
    state.textContent=(statusMap[last.status]||last.status)+' · '+fmt(last.started_at);
    stats.textContent='Encontrados: '+last.candidates_found+' · Importados: '+last.imported+' · Ignorados: '+last.skipped+' · Erros: '+last.error_count;
   }
  }catch(e){state.textContent=e.message;stats.textContent='';start.disabled=false;}
  finally{loading=false;}
 }
 function mount(){
  const main=document.getElementById('main'),kpis=main?.querySelector('.crm-kpis');
  if(!kpis||main.querySelector('#duit-prospect-auto'))return;
  addStyles();
  const el=document.createElement('section');el.id='duit-prospect-auto';el.className='duit-auto';
  el.innerHTML='<div><h3>Prospecção automática DUIT</h3><p>Dias úteis às 09:00 · Hora de Lisboa · Até 100 empresas por execução</p><p class="duit-auto-stats" data-state>A consultar estado…</p><p class="duit-auto-stats" data-stats></p><p class="duit-auto-note">Fontes públicas verificadas. Não envia emails automaticamente.</p></div><div class="duit-auto-actions"><label class="duit-auto-toggle"><input data-enabled type="checkbox" checked> Ativa</label><button class="duit-auto-btn" type="button" data-start>Pesquisar agora</button></div>';
  kpis.parentNode.insertBefore(el,kpis);
  el.querySelector('[data-start]').addEventListener('click',async()=>{
   const btn=el.querySelector('[data-start]');btn.disabled=true;btn.textContent='A iniciar…';
   try{await request(apiPath+'/run','POST');await refresh();}catch(e){el.querySelector('[data-state]').textContent=e.message;btn.disabled=false;btn.textContent='Pesquisar agora';}
  });
  el.querySelector('[data-enabled]').addEventListener('change',async ev=>{
   const check=ev.target;check.disabled=true;
   try{await request(apiPath+'/settings','POST',{enabled:check.checked});}catch(e){el.querySelector('[data-state]').textContent=e.message;}
   finally{check.disabled=false;await refresh();}
  });
  refresh();
 }
 const observer=new MutationObserver(()=>{mount();});
 if(document.body)observer.observe(document.body,{childList:true,subtree:true});
 else document.addEventListener('DOMContentLoaded',()=>observer.observe(document.body,{childList:true,subtree:true}),{once:true});
 setInterval(()=>{if(document.getElementById('duit-prospect-auto'))refresh();},15000);
 mount();
})();
