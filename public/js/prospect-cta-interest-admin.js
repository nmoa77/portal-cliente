/* DUIT · Interesse CTA — acompanhamento comercial separado de Leads.
 * Os sinais de clique não são tratados como consentimento ou conversão. */
(()=>{
 'use strict';
 let data=null,selected=new Set(),filter='',stageFilter='all',preview=null,busy=false;
 const safe=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const stages=[
  ['por_analisar','Por analisar'],['prioritario','Prioritário'],['contactar','Contactar'],
  ['aguardar','A aguardar'],['em_conversa','Em conversa'],['proposta','Proposta'],
  ['adesao_pendente','Adesão por formalizar'],['fechado','Concluído'],['sem_interesse','Sem interesse']
 ];
 const labels=Object.fromEntries(stages);
 const fmt=x=>{if(!x)return '—';const d=new Date(String(x).replace(' ','T')+(String(x).includes('T')?'':'Z'));return Number.isNaN(d.getTime())?'—':d.toLocaleDateString('pt-PT',{day:'2-digit',month:'short',year:'numeric'})};
 const root=()=>document.getElementById('cta-interest-page');
 const byId=id=>data?.rows?.find(x=>Number(x.id)===Number(id));
 async function apiReq(url,method,body){
  const res=await fetch(url,{method:method||'GET',credentials:'same-origin',cache:'no-store',
   headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  let obj={};try{obj=await res.json()}catch(_){}
  if(!res.ok)throw Error(obj.error||'Erro '+res.status);
  return obj;
 }
 function style(){
  if(document.getElementById('cta-interest-css'))return;
  const st=document.createElement('style');st.id='cta-interest-css';
  st.textContent=[
   '.ci{max-width:1380px;margin:auto;color:var(--text,#1d2c30)}',
   '.ci-head{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap;margin-bottom:20px}',
   '.ci-eyebrow{font-size:11px;font-weight:800;letter-spacing:.13em;text-transform:uppercase;color:#168d8a}',
   '.ci h1{font-size:clamp(28px,4vw,39px);line-height:1.13;margin:6px 0 7px;font-weight:900}',
   '.ci-lede{font-size:13px;color:#77848b;max-width:760px;line-height:1.65}',
   '.ci-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:13px;margin:17px 0 20px}',
   '.ci-stat,.ci-panel{background:#fff;border-radius:16px;padding:20px;box-shadow:0 6px 23px rgba(13,44,47,.075)}',
   '.ci-stat small{display:block;color:#75848a;font-size:11px;font-weight:700}',
   '.ci-stat strong{display:block;font-size:28px;margin-top:8px;line-height:1.1}',
   '.ci-panel{margin-bottom:18px}',
   '.ci-panel h3{margin:0 0 7px;font-size:18px;color:#183032}',
   '.ci-panel p{font-size:12px;color:#74858b;line-height:1.6;margin:0 0 13px}',
   '.ci-controls{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:15px}',
   '.ci-input,.ci-select,.ci-textarea{background:#f9fbfb;color:#21373b;border:1px solid #e0e8e8;border-radius:10px;padding:11px 12px;font:inherit;font-size:13px;box-sizing:border-box}',
   '.ci-input{min-width:180px;flex:1}.ci-select{min-width:160px}.ci-textarea{width:100%;min-height:160px;resize:vertical;line-height:1.65}',
   '.ci-label{display:block;font-weight:750;color:#29474b;font-size:12px;margin:12px 0 6px}',
   '.ci-btn{border:0;border-radius:10px;background:#ffd200;color:#132326;font-weight:800;cursor:pointer;padding:12px 17px;font-size:12px;font-family:inherit}',
   '.ci-btn.secondary{background:#e8f7f6;color:#126f6e}.ci-btn.ghost{background:#f1f4f4;color:#40575e}',
   '.ci-btn:disabled{opacity:.55;cursor:not-allowed}',
   '.ci-tablewrap{overflow-x:auto}.ci-table{border-collapse:collapse;width:100%;min-width:900px}',
   '.ci-table th{text-align:left;font-size:10px;letter-spacing:.07em;color:#7a8a91;text-transform:uppercase;padding:12px;border-bottom:1px solid #e9eded}',
   '.ci-table td{padding:13px 12px;border-bottom:1px solid #f1f4f4;vertical-align:middle;font-size:12px}',
   '.ci-table tr:last-child td{border-bottom:0}.ci-table strong{font-size:13px;color:#21373b}',
   '.ci-muted{font-size:11px;color:#8b9a9f;margin-top:3px;overflow-wrap:anywhere}',
   '.ci-pill{font-size:10px;font-weight:800;padding:6px 9px;border-radius:999px;background:#e8f4f4;color:#177875;display:inline-block}',
   '.ci-pill.blocked{background:#f4eeee;color:#995c4b}.ci-pill.pending{background:#fff4d2;color:#8d6a11}',
   '.ci-check{width:17px;height:17px;accent-color:#16b3b1}',
   '.ci-compose{display:grid;grid-template-columns:1fr 1fr;gap:22px}',
   '.ci-preview{border:1px solid #e6eeee;border-radius:12px;background:#fbfdfd;padding:18px;font-size:12px;line-height:1.7;min-height:260px;overflow-wrap:anywhere}',
   '.ci-preview pre{font:inherit;white-space:pre-wrap;word-break:break-word;margin:12px 0}',
   '.ci-note{font-size:11px!important;color:#77878a!important;margin-top:9px!important}',
   '.ci-dialog{position:fixed;inset:0;background:rgba(15,35,41,.52);z-index:21000;display:flex;align-items:center;justify-content:center;padding:16px}',
   '.ci-dialog-inner{background:#fff;border-radius:18px;box-shadow:0 15px 65px #0003;width:min(590px,100%);max-height:88vh;overflow:auto;padding:24px}',
   '.ci-dialog .ci-input{width:100%;min-width:0}.ci-dialog-actions{display:flex;gap:9px;justify-content:flex-end;margin-top:17px;flex-wrap:wrap}',
   '.ci-actions{display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin-top:14px}',
   '.ci-message{font-size:12px;min-height:18px;color:#167e7d;margin-top:12px}',
   '.ci-agree{display:flex;gap:10px;align-items:flex-start;font-size:12px;color:#4b6065;line-height:1.5;margin:14px 0}',
   '@media(max-width:880px){.ci-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.ci-compose{grid-template-columns:1fr}}',
   '@media(max-width:540px){.ci-cards{grid-template-columns:1fr 1fr}.ci-stat{padding:15px}.ci-panel{padding:16px}}'
  ].join('');
  document.head.appendChild(st);
 }
 function visible(){
  let rows=data?.rows||[];
  const q=filter.trim().toLocaleLowerCase('pt-PT');
  if(q)rows=rows.filter(x=>[x.name,x.company,x.email,x.sector,x.location].some(t=>String(t||'').toLocaleLowerCase('pt-PT').includes(q)));
  if(stageFilter==='eligible')rows=rows.filter(x=>x.eligible);
  else if(stageFilter==='converted')rows=rows.filter(x=>x.converted_to_lead);
  else if(stageFilter==='accepted')rows=rows.filter(x=>x.offer_accepted);
  else if(stageFilter==='blocked')rows=rows.filter(x=>!x.eligible);
  else if(stageFilter!=='all')rows=rows.filter(x=>x.stage===stageFilter);
  return rows;
 }
 function setMessage(s,fail=false){
  const el=root()?.querySelector('[data-status-message]');
  if(el){el.textContent=s;el.style.color=fail?'#b4503d':'#177e7b';}
 }
 function rowsHtml(){
  const rows=visible();
  return rows.length?rows.map(p=>'<tr>'+
   '<td><input class="ci-check" data-check="'+p.id+'" type="checkbox" '+(selected.has(p.id)?'checked ':'')+(!p.eligible?'disabled title="'+safe(p.blocked_reason)+'"':'')+'></td>'+
   '<td><strong>'+safe(p.company||p.name||'—')+'</strong><div class="ci-muted">'+safe(p.email)+'</div><div class="ci-muted">'+safe(p.sector||'')+' · '+safe(p.location||'')+'</div></td>'+
   '<td><span class="ci-pill">'+Number(p.cta_click_count||0)+' cliques</span><div class="ci-muted">'+fmt(p.cta_last_clicked_at)+'</div></td>'+
   '<td>'+Number(p.proposal_view_count||0)+' vistas<div class="ci-muted">'+Number(p.email_open_count||0)+' aberturas</div></td>'+
   '<td><span class="ci-pill '+(p.offer_accepted?'':p.converted_to_lead?'':p.eligible?'pending':'blocked')+'">'+
   (p.offer_accepted?'Adesão aceite':p.converted_to_lead?'Lead recebido':safe(labels[p.stage]||p.stage))+'</span><div class="ci-muted">'+
   (p.offer_accepted?'Formalização pendente · oferta de 84 € + IVA no primeiro mês':
    p.converted_to_lead?'Pedido: '+safe(p.requested_service||'Contacto'):
    p.eligible?'Apto para revisão':safe(p.blocked_reason))+'</div></td>'+
   '<td><div class="ci-muted">'+(p.last_followup_at?'Enviado '+fmt(p.last_followup_at):'Sem seguimento')+'</div><div class="ci-muted">'+(p.next_contact_at?'Próxima: '+safe(p.next_contact_at):'')+'</div></td>'+
   '<td><button class="ci-btn secondary" type="button" data-edit="'+p.id+'">Gerir</button>'+
   (p.offer_accepted?' <button class="ci-btn ghost" type="button" data-edit="'+p.id+'">Preparar formalização</button>':
    p.converted_to_lead?' <button class="ci-btn ghost" type="button" data-go-leads>Ver Lead</button>':
    p.eligible?' <button class="ci-btn ghost" type="button" data-register-reply="'+p.id+'">Registar resposta</button>':'')+'</td>'+
   '</tr>').join(''):'<tr><td colspan="7" style="text-align:center;padding:30px;color:#8b989a">Não há contactos com estes filtros.</td></tr>';
 }
 function repaintList(){
  const tbody=root()?.querySelector('[data-list]');if(!tbody)return;
  tbody.innerHTML=rowsHtml();
  root().querySelector('[data-count-visible]').textContent=visible().length;
  root().querySelector('[data-selected-count]').textContent=selected.size;
  const sel=root().querySelector('[data-select-all]');
  if(sel){const eligible=visible().filter(x=>x.eligible);sel.checked=eligible.length>0&&eligible.every(x=>selected.has(x.id));}
 }
 function render(main){
  style();
  const total=data.count,followups=(data.rows||[]).filter(x=>x.last_followup_at).length,limits=data.send_limit||{};
  main.innerHTML='<div id="cta-interest-page" class="ci">'+
   '<div class="ci-head"><div><div class="ci-eyebrow">Pipeline comercial · DUIT</div><h1>Interesse CTA</h1>'+
   '<div class="ci-lede">Contactos que clicaram na apresentação comercial. Um clique é um sinal de navegação, não uma resposta ou interesse confirmado. Esta área é independente de Leads.</div></div>'+
   '<button class="ci-btn ghost" type="button" data-refresh>Atualizar contactos</button></div>'+
   '<div class="ci-cards">'+
   '<div class="ci-stat"><small>Empresas com CTA clicado</small><strong>'+total+'</strong></div>'+
   '<div class="ci-stat"><small>Elegíveis para avaliação</small><strong>'+data.eligible+'</strong></div>'+
   '<div class="ci-stat"><small>Seguimentos enviados</small><strong>'+followups+'</strong></div>'+
   '<div class="ci-stat"><small>Adesões aceites · por formalizar</small><strong style="color:#128b87">'+(data.offers_accepted||0)+'</strong></div></div>'+
   '<div class="ci-muted" style="margin:-6px 0 18px">Respostas comerciais ainda por fechar: '+(data.converted||0)+'. A confirmação da oferta final não cria um Lead nem ativa automaticamente um cliente.</div>'+
   '<section class="ci-panel"><h3>Gestão de contactos</h3>'+
   '<p>Selecione os contactos a acompanhar. Os que cancelaram comunicações, responderam ou foram marcados como não contactar ficam bloqueados para campanhas.</p>'+
   '<div class="ci-controls"><input class="ci-input" data-search placeholder="Pesquisar empresa, email ou setor…" value="'+safe(filter)+'">'+
   '<select class="ci-select" data-stage-filter><option value="all">Todos os estados</option><option value="eligible">Elegíveis</option><option value="accepted">Adesões por formalizar</option><option value="converted">Pedidos / Leads</option><option value="blocked">Excluídos</option>'+
   stages.map(x=>'<option value="'+x[0]+'">'+x[1]+'</option>').join('')+'</select>'+
   '<button class="ci-btn secondary" type="button" data-select-eligible>Selecionar elegíveis</button>'+
   '<button class="ci-btn ghost" type="button" data-clear>Limpar seleção</button></div>'+
   '<div class="ci-muted" style="margin-bottom:10px">A mostrar <span data-count-visible>0</span> · Selecionados: <strong data-selected-count>0</strong></div>'+
   '<div class="ci-tablewrap"><table class="ci-table"><thead><tr><th><input class="ci-check" type="checkbox" data-select-all></th>'+
   '<th>Empresa</th><th>Atividade CTA</th><th>Outros sinais</th><th>Estado comercial</th><th>Seguimento</th><th></th></tr></thead>'+
   '<tbody data-list></tbody></table></div></section>'+
   '<section class="ci-panel"><h3>Seguimento para a oferta final DUIT Design</h3>'+
   '<p>Já conheceram a LP inicial. O email seguinte leva-os à confirmação final da oferta DUIT Design. Reveja destinatários e conteúdo antes de enviar. Limite de segurança: '+
   Number(limits.daily_remaining||0)+' envios disponíveis hoje (máximo '+Number(limits.daily_cap||25)+' seguimentos CTA/dia).'+
   (limits.remaining_reason?' <strong style="color:#9e5e29">'+safe(limits.remaining_reason)+'</strong>':'')+
   ' Pode sempre pré-visualizar e guardar o HTML, mesmo sem capacidade de envio hoje.</p>'+
   '<div class="ci-compose"><div><label class="ci-label" for="ci-subject">Assunto do email</label>'+
   '<input class="ci-input" id="ci-subject" data-subject style="width:100%" maxlength="180" value="'+safe(data.draft.subject)+'">'+
   '<label class="ci-label" for="ci-body">Mensagem (use {empresa} para personalizar)</label>'+
   '<textarea class="ci-textarea" id="ci-body" data-body maxlength="5000">'+safe(data.draft.body)+'</textarea>'+
   '<p class="ci-note">Utiliza o template HTML oficial DUIT Design, com topo, logótipo, oferta dos 84 €, vantagens, assinatura e rodapé. O botão leva à página final; só a aceitação cria uma adesão por formalizar (não um Lead nem uma subscrição).</p></div>'+
   '<div><div class="ci-label">Pré-visualização do HTML oficial DUIT Design</div>'+
   '<div class="ci-actions" style="margin:6px 0 12px"><button class="ci-btn ghost" data-suggested type="button">Aplicar texto sugerido</button><button class="ci-btn ghost" data-save-draft type="button">Guardar email</button>'+
   '<button class="ci-btn secondary" data-preview-btn type="button">Validar e pré-visualizar</button>'+
   '<button class="ci-btn" data-send-btn type="button" disabled>Enviar selecionados</button></div>'+
   '<label class="ci-agree"><input type="checkbox" class="ci-check" data-legal>Confirmo que tenho uma base legal adequada para contactar os destinatários e que revi a mensagem e a lista.</label>'+
   '<div class="ci-message" data-status-message role="status" aria-live="polite"></div>'+
   '<div class="ci-preview" data-preview>'+
   '<div class="ci-muted" style="margin-bottom:10px">Exemplo demonstrativo com o topo, logótipo, oferta, assinatura e rodapé. O link real só é gerado após confirmar o envio.</div>'+
   '<iframe title="Exemplo de email DUIT Design" data-mail-preview sandbox="" referrerpolicy="no-referrer" loading="lazy" style="display:block;width:100%;height:740px;background:#fff;border:1px solid #e4e9e9;border-radius:9px"></iframe></div></div></div></section></div>';
  root().querySelector('[data-stage-filter]').value=stageFilter;
  const sampleFrame=root().querySelector('[data-mail-preview]');
  if(sampleFrame)sampleFrame.srcdoc=data.example_html||'';
  repaintList();
  root().addEventListener('input',ev=>{
   if(ev.target.matches('[data-search]')){filter=ev.target.value;repaintList();}
   if(ev.target.matches('[data-subject],[data-body]')){preview=null;root().querySelector('[data-send-btn]').disabled=true;}
  });
  root().addEventListener('change',ev=>{
   if(ev.target.matches('[data-stage-filter]')){stageFilter=ev.target.value;repaintList();}
   if(ev.target.matches('[data-check]')){
    const id=Number(ev.target.dataset.check);
    if(ev.target.checked)selected.add(id);else selected.delete(id);
    preview=null;root().querySelector('[data-send-btn]').disabled=true;repaintList();
   }
   if(ev.target.matches('[data-select-all]')){
    for(const p of visible().filter(x=>x.eligible)){if(ev.target.checked)selected.add(p.id);else selected.delete(p.id);}
    preview=null;root().querySelector('[data-send-btn]').disabled=true;repaintList();
   }
  });
  root().addEventListener('click',async ev=>{
   const b=ev.target.closest('button');if(!b)return;
   if(b.matches('[data-select-eligible]')){
    visible().filter(x=>x.eligible).forEach(x=>selected.add(x.id));
    preview=null;root().querySelector('[data-send-btn]').disabled=true;repaintList();
   }else if(b.matches('[data-clear]')){selected.clear();preview=null;root().querySelector('[data-send-btn]').disabled=true;repaintList();}
   else if(b.matches('[data-edit]'))edit(Number(b.dataset.edit));
   else if(b.matches('[data-register-reply]'))registerReply(Number(b.dataset.registerReply));
   else if(b.matches('[data-go-leads]')&&typeof window.go==='function')window.go('leads');
   else if(b.matches('[data-suggested]')){
    const el=root();if(!el)return;
    el.querySelector('[data-subject]').value=data.suggested?.subject||data.draft.subject;
    el.querySelector('[data-body]').value=data.suggested?.body||data.draft.body;
    preview=null;el.querySelector('[data-send-btn]').disabled=true;
    setMessage('Texto sugerido aplicado. Valide e guarde antes de enviar.');
   }
   else if(b.matches('[data-save-draft]'))await saveDraft();
   else if(b.matches('[data-preview-btn]'))await validate();
   else if(b.matches('[data-send-btn]'))await send();
   else if(b.matches('[data-refresh]'))await refresh();
  });
 }
 async function refresh(){
  const target=document.getElementById('main');
  if(!target)return;
  try{
   data=await apiReq('/api/crm/cta-interest');
   selected=new Set([...selected].filter(id=>data.rows.some(x=>x.id===id&&x.eligible)));
   render(target);
  }catch(e){if(root())setMessage(e.message,true);else target.innerHTML='<div class="empty">Erro: '+safe(e.message)+'</div>';}
 }
 function registerReply(id){
  const p=byId(id);if(!p||p.converted_to_lead)return;
  const mask=document.createElement('div');mask.className='ci-dialog';
  mask.innerHTML='<div class="ci-dialog-inner" role="dialog" aria-modal="true" aria-label="Registar resposta recebida">'+
   '<h3>Registar resposta · '+safe(p.company||p.name)+'</h3>'+
   '<p style="font-size:12px;color:#637a80;line-height:1.55">Use apenas depois de receber uma resposta real por email ou telefone. O clique anterior na LP não é suficiente.</p>'+
   '<label class="ci-label">Área solicitada</label>'+
   '<select class="ci-select" data-reply-service style="width:100%">'+
   '<option value="Design">Identidade visual / Design</option>'+
   '<option value="Materiais gráficos">Materiais gráficos</option>'+
   '<option value="Redes sociais">Redes sociais</option>'+
   '<option value="Website">Website / Landing Page</option>'+
   '<option value="Outra necessidade">Outro assunto</option></select>'+
   '<label class="ci-label">Resposta efetivamente recebida</label>'+
   '<textarea class="ci-textarea" data-reply-text maxlength="1600" placeholder="Registe o que a empresa respondeu…"></textarea>'+
   '<label class="ci-agree"><input type="checkbox" class="ci-check" data-reply-confirm>'+
   'Confirmo que a empresa respondeu ou pediu contacto; não estou a converter apenas por ter clicado.</label>'+
   '<div class="ci-message" data-reply-status role="status"></div>'+
   '<div class="ci-dialog-actions"><button class="ci-btn ghost" type="button" data-cancel>Cancelar</button>'+
   '<button class="ci-btn" type="button" data-confirm-reply>Registar como Lead</button></div></div>';
  document.body.appendChild(mask);
  const close=()=>mask.remove();
  mask.addEventListener('click',async ev=>{
   if(ev.target===mask||ev.target.closest('[data-cancel]'))return close();
   if(!ev.target.closest('[data-confirm-reply]'))return;
   const reply=mask.querySelector('[data-reply-text]').value.trim();
   const confirmed=mask.querySelector('[data-reply-confirm]').checked;
   if(reply.length<10||!confirmed){
    mask.querySelector('[data-reply-status]').textContent='Registe a resposta recebida e confirme o contacto real.';
    return;
   }
   const btn=mask.querySelector('[data-confirm-reply]');btn.disabled=true;btn.textContent='A registar…';
   try{
    await apiReq('/api/crm/cta-interest/'+id+'/register-reply','POST',{
     service:mask.querySelector('[data-reply-service]').value,reply,real_reply_confirmed:true
    });
    close();await refresh();
    setMessage('Resposta registada. Este contacto já está na área Leads.');
   }catch(err){
    mask.querySelector('[data-reply-status]').textContent=err.message;
    btn.disabled=false;btn.textContent='Registar como Lead';
   }
  });
 }
 function edit(id){
  const p=byId(id);if(!p)return;
  const mask=document.createElement('div');mask.className='ci-dialog';
  mask.innerHTML='<div class="ci-dialog-inner" role="dialog" aria-modal="true" aria-label="Gerir contacto CTA">'+
   '<h3 style="margin:0 0 8px">'+(p.offer_accepted?'Formalização pendente · ':'Acompanhar · ')+safe(p.company||p.name)+'</h3>'+
   '<p style="font-size:12px;color:#64787c;margin:0">'+safe(p.email)+' · '+Number(p.cta_click_count||0)+' cliques</p>'+
   '<label class="ci-label">Estado comercial</label><select class="ci-select" data-edit-stage style="width:100%">'+
   stages.map(x=>'<option value="'+x[0]+'" '+(x[0]===p.stage?'selected':'')+'>'+x[1]+'</option>').join('')+'</select>'+
   '<label class="ci-label">Próximo contacto</label><input class="ci-input" data-edit-next type="date" style="width:100%" value="'+safe(p.next_contact_at||'')+'">'+
   '<label class="ci-label">Notas de acompanhamento</label><textarea class="ci-textarea" data-edit-notes maxlength="1600">'+safe(p.followup_notes||'')+'</textarea>'+
   '<div class="ci-dialog-actions"><button class="ci-btn ghost" data-cancel>Cancelar</button><button class="ci-btn" data-save>Guardar</button></div></div>';
  document.body.appendChild(mask);
  const close=()=>mask.remove();
  mask.addEventListener('click',async ev=>{
   if(ev.target===mask||ev.target.closest('[data-cancel]'))return close();
   if(!ev.target.closest('[data-save]'))return;
   const btn=mask.querySelector('[data-save]');btn.disabled=true;btn.textContent='A guardar…';
   try{
    await apiReq('/api/crm/cta-interest/'+id,'PATCH',{stage:mask.querySelector('[data-edit-stage]').value,
     notes:mask.querySelector('[data-edit-notes]').value,next_contact_at:mask.querySelector('[data-edit-next]').value});
    close();await refresh();
   }catch(e){btn.disabled=false;btn.textContent='Guardar';alert(e.message);}
  });
 }
 async function saveDraft(){
  const el=root();if(!el)return false;
  const btn=el.querySelector('[data-save-draft]'),old=btn.textContent;
  btn.disabled=true;btn.textContent='A guardar…';
  try{
   await apiReq('/api/crm/cta-interest/draft','PUT',{
    subject:el.querySelector('[data-subject]').value,
    body:el.querySelector('[data-body]').value
   });
   setMessage('Email de seguimento guardado. Nenhuma mensagem foi enviada.');
   return true;
  }catch(e){setMessage(e.message,true);return false;}
  finally{btn.disabled=false;btn.textContent=old;}
 }
 async function validate(){
  // Permitir ver o HTML oficial mesmo antes de escolher destinatários.
  const el=root(),btn=el.querySelector('[data-preview-btn]');btn.disabled=true;btn.textContent='A validar…';
  try{
   const body={ids:[...selected],subject:el.querySelector('[data-subject]').value,body:el.querySelector('[data-body]').value};
   const result=await apiReq('/api/crm/cta-interest/preview','POST',body);
   preview={...result,ids:[...selected],subject:body.subject,body:body.body};
   const remain=Math.max(0,Math.min(result.ready_count,Number(result.limit.daily_remaining||0),Number(result.limit.monthly_remaining||0)));
   el.querySelector('[data-preview]').innerHTML=
    '<strong>Selecionados: '+result.count+' · Elegíveis: '+result.ready_count+' · Excluídos: '+result.blocked.length+'</strong>'+
    '<div style="margin:6px 0 12px">Disponíveis para esta ronda: <strong>'+remain+'</strong></div>'+
    (result.example?'<strong>Assunto:</strong> '+safe(result.example.subject)+'<div class="ci-muted" style="margin:8px 0">Pré-visualização do HTML oficial DUIT Design, incluindo topo e rodapé. O botão tem uma ligação individual apenas no email enviado.</div><iframe title="Pré-visualização HTML DUIT Design" sandbox="" referrerpolicy="no-referrer" loading="lazy" srcdoc="'+safe(result.example.html||'')+'" style="width:100%;height:760px;background:#fff;border:1px solid #e4e9e9;border-radius:9px"></iframe><div class="ci-muted">A aceitação da oferta fica como adesão por formalizar; não é classificada como Lead.</div>':'Nenhum contacto elegível neste grupo.')+
    (result.blocked.length?'<details><summary>Ver contactos bloqueados ('+result.blocked.length+')</summary>'+
     result.blocked.slice(0,30).map(x=>'<div>'+safe(x.company||x.id)+' — '+safe(x.reason)+'</div>').join('')+'</details>':'');
   el.querySelector('[data-send-btn]').disabled=remain<1;
   setMessage(result.ready_count
    ?'Pré-visualização pronta. Nenhum email foi enviado.'
    :'Exemplo HTML apresentado. Selecione contactos elegíveis para ativar o envio.');
  }catch(e){setMessage(e.message,true);preview=null;el.querySelector('[data-send-btn]').disabled=true;}
  finally{btn.disabled=false;btn.textContent='Validar e pré-visualizar';}
 }
 async function send(){
  if(busy||!preview)return;
  const el=root();if(!el)return;
  if(!el.querySelector('[data-legal]').checked)return setMessage('Confirme a base legal de contacto antes de enviar.',true);
  if(preview.subject!==el.querySelector('[data-subject]').value||preview.body!==el.querySelector('[data-body]').value)
   return setMessage('O email mudou. Valide novamente a pré-visualização.',true);
  const amount=Math.max(0,Math.min(preview.ready.length,Number(preview.limit.daily_remaining||0),Number(preview.limit.monthly_remaining||0)));
  const queue=preview.ready.slice(0,amount);
  if(!queue.length)return setMessage('Nenhum destinatário elegível disponível para envio.',true);
  const response=window.confirm('Confirma o envio individual de '+queue.length+' email(s) de seguimento?\n\nEstes contactos clicaram no CTA, mas isso não confirma interesse. O envio é irreversível e será registado no CRM.\n\nPretende avançar?');
  if(!response)return;
  if(!await saveDraft())return;
  busy=true;
  const btn=el.querySelector('[data-send-btn]');btn.disabled=true;
  let sent=0,failed=0,lastError='';
  for(let i=0;i<queue.length;i++){
   const current=queue[i];
   btn.textContent='A enviar '+(i+1)+'/'+queue.length+'…';
   try{
    await apiReq('/api/crm/cta-interest/send-one','POST',{
     id:current.id,subject:preview.subject,body:preview.body,
     legal_basis_confirmed:true,confirm:'ENVIAR'
    });
    sent++;selected.delete(current.id);
   }catch(e){failed++;lastError=e.message;break;}
  }
  busy=false;btn.textContent='Enviar selecionados';
  await refresh();
  setMessage('Enviados: '+sent+' · Falhas: '+failed+(lastError?' · '+lastError:''),
   failed>0);
 }
 window.duitViewCtaInterest=async function(main){
  main.innerHTML='<div class="empty">A carregar interessados no CTA…</div>';
  selected.clear();preview=null;
  data=await apiReq('/api/crm/cta-interest');
  render(main);
 };
})();
