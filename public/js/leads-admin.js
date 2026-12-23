/* DUIT — Leads inbound */
(() => {
  const safe=v=>escapeHtml(v==null?'':String(v));
  const dt=v=>v?new Date(String(v).replace(' ','T')+'Z').toLocaleString('pt-PT',{dateStyle:'short',timeStyle:'short'}):'—';
  const statusLabel={novo:'Novo',lido:'Lido',em_contacto:'Em contacto',convertido:'Convertido'};
  const typeLabel={formulario:'Formulário enviado',pedido_cta:'Pedido de contacto DUIT',resposta_cta:'Resposta ao seguimento CTA',mensagem:'Mensagem enviada',resposta:'Resposta à proposta',contacto:'Contacto'};
  function emailState(l){
    if(!l.email_sent_at)return '—';
    if(!l.email_first_opened_at)return 'Enviado · abertura não detetada';
    return 'Email aberto · '+Number(l.email_open_count||0)+'x';
  }
  function designEmailState(l){
    const status=l.design_email_status;
    const sent=l.design_email_sent_at?'Email enviado · '+dt(l.design_email_sent_at):status==='pending'?'Envio pendente':status==='failed'?'Falha no envio':status==='suppressed'?'Envio suprimido':status==='not_configured'?'Envio não configurado':'Envio sem registo';
    const opened=l.design_email_opened_at?'Abertura detetada · '+dt(l.design_email_opened_at):l.design_email_tracking_available?'Abertura não detetada':'Sem tracking de abertura (email anterior)';
    const clicked=l.design_email_clicked_at?'Clique detetado · '+dt(l.design_email_clicked_at):l.design_email_tracking_available?'Clique não detetado':'Sem tracking de clique';
    return '<div style="font-size:12px;line-height:1.55"><div>'+safe(sent)+'</div><div style="color:'+(l.design_email_opened_at?'#237648':'var(--muted)')+'">'+safe(opened)+'</div><div style="color:'+(l.design_email_clicked_at?'#237648':'var(--muted)')+'">'+safe(clicked)+'</div></div>';
  }
  function resendState(l){return l.lp_resend_status?'<div style="font-size:12px;margin-top:8px"><strong>'+safe(l.lp_resend_sent_at?'Reenviado · '+dt(l.lp_resend_sent_at):'Reenvio · '+l.lp_resend_status)+'</strong><div>'+safe(l.lp_resend_opened_at?'Abertura · '+dt(l.lp_resend_opened_at):'Abertura não detetada')+'</div><div>'+safe(l.lp_resend_clicked_at?'Clique · '+dt(l.lp_resend_clicked_at):'Clique não detetado')+'</div></div>':''}
  function proposalState(l){return Number(l.proposal_view_count||0)>0?'Proposta vista · '+Number(l.proposal_view_count)+'x':'Proposta por abrir'}
  const designStage=l=>l.design_confirmed_at?'confirmed':l.design_requested_at?'requested':'other';
  const designLabel=l=>{
    const stage=designStage(l);
    if(stage==='other')return '';
    const confirmed=stage==='confirmed';
    return `<div style="margin-top:5px"><span style="display:inline-block;padding:5px 9px;border-radius:7px;background:${confirmed?'#e7f4eb':'#fff4c2'};color:${confirmed?'#20633b':'#715900'};font-size:11px;font-weight:700;white-space:nowrap">${confirmed?'✓ Interesse confirmado':'Valor solicitado'}</span><div style="margin-top:4px;font-size:11px;color:var(--muted)">${safe(dt(confirmed?l.design_confirmed_at:l.design_requested_at))}</div></div>`;
  };

  const contactStages={novo:'Novo',contactado:'Contactado',negociacao:'Em negociação',convertido:'Convertido',sem_interesse:'Sem interesse'};
  const todayLisbon=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const due=l=>!!l.next_contact_at&&l.next_contact_at<=todayLisbon()&&!['convertido','sem_interesse'].includes(l.contact_stage);
  const contactSummary=l=>'<div style="font-size:11px;margin-top:6px;color:var(--muted)">'+safe(contactStages[l.contact_stage]||'Novo')+(Number(l.contact_messages)>0?' · '+Number(l.contact_messages)+' mensagem(ns)':'')+'</div>'+(l.next_contact_at?'<div style="font-size:11px;color:'+(due(l)?'#a16207':'var(--muted)')+'">'+(due(l)?'Seguimento pendente: ':'Seguimento: ')+safe(l.next_contact_at.split('-').reverse().join('/'))+'</div>':'');
  const messageStatus={pending:['Pendente','warn'],accepted:['Enviado · entrega por confirmar','warn'],sent:['Enviado · entrega por confirmar','warn'],delivered:['Entregue','ok'],opened:['Abertura detetada','ok'],clicked:['Clique detetado','ok'],delivery_delayed:['Entrega em atraso','warn'],queued:['Em fila','warn'],scheduled:['Agendado','warn'],review:['Envio por confirmar','warn'],failed:['Falha','err'],bounced:['Devolvido','err'],suppressed:['Bloqueado','err'],complained:['Denúncia de spam','err'],canceled:['Cancelado','err'],cancelled:['Cancelado','err']};

  function contactEmailState(l){
    if(!l.contact_last_state)return '<span class="pill muted">Por enviar</span>';
    const current=l.contact_last_state==='accepted'?(l.contact_last_event||'accepted'):l.contact_last_state;
    const [label,style]=messageStatus[current]||['Estado por confirmar','warn'];
    const detail=l.contact_last_state==='accepted'?'Envio: ':'Tentativa: ';
    return '<span class="pill '+style+'">'+safe(label)+'</span><div style="font-size:11px;color:var(--muted);margin-top:5px">'+safe(detail+dt(l.contact_last_at))+'</div>'+(Number(l.contact_messages)>1?'<div style="font-size:11px;color:var(--muted)">'+Number(l.contact_sent_count||0)+'/'+Number(l.contact_messages)+' aceites</div>':'')+(l.contact_last_checked_at?'<div style="font-size:10px;color:var(--muted)">Verificado: '+safe(dt(l.contact_last_checked_at))+'</div>':'');
  }
  function whatsapp(phone){
    const raw=String(phone||'').trim();if(!raw||!/^[+\d\s().-]+$/.test(raw))return '';
    let n=raw.replace(/\D/g,'');if(raw.startsWith('00'))n=n.slice(2);else if(!raw.startsWith('+')&&n.length===9)n='351'+n;else if(!raw.startsWith('+')&&!(n.startsWith('351')&&n.length===12))return '';
    return /^\d{9,15}$/.test(n)?'https://wa.me/'+n:'';
  }
  window.duitLeadContact=async id=>{
    if(document.getElementById('lead-contact-modal'))return;
    const url='/api/crm/leads/'+id+'/contact';
    let d;try{d=await api(url)}catch(e){toast(e.message,'error');return}
    if(!d||document.getElementById('lead-contact-modal'))return;
    const overlay=document.createElement('div');overlay.id='lead-contact-modal';overlay.className='overlay open';
    overlay.innerHTML='<div class="modal" style="max-width:760px"><div style="display:flex;justify-content:space-between;align-items:start;gap:12px"><div><div class="eyebrow">Comunicação</div><h3 style="margin:3px 0">'+safe(d.name)+'</h3><div class="lede">'+safe(d.email)+'</div></div><button type="button" class="btn btn-ghost btn-sm" data-c="close">Fechar</button></div><div style="margin:18px 0;border-bottom:1px solid var(--line);padding-bottom:14px"><div class="grid g-2" style="gap:10px"><div class="field"><label>Estado comercial</label><select data-c="stage">'+Object.entries(contactStages).map(([v,label])=>'<option value="'+v+'">'+label+'</option>').join('')+'</select></div><div class="field"><label>Próximo contacto</label><input type="date" data-c="date"></div></div><div class="field"><label>Notas internas</label><textarea rows="3" maxlength="12000" data-c="notes" placeholder="O que ficou combinado com este contacto?"></textarea></div><div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">'+(whatsapp(d.phone)?'<a class="btn btn-ghost btn-sm" href="'+whatsapp(d.phone)+'" target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>':'')+'<button type="button" class="btn btn-ghost btn-sm" data-c="save">Guardar seguimento</button></div></div><h4>Nova mensagem por email</h4><p class="lede" style="font-size:12px">Template DUIT · Respostas para info@duit.pt · Sem criar Área DUIT</p><form data-c="form"><div class="field"><label>Assunto</label><input data-c="subject" required maxlength="160" placeholder="Assunto do email"></div><div class="field"><label>Mensagem</label><textarea data-c="message" rows="6" required maxlength="12000" placeholder="Escreva a mensagem personalizada…"></textarea></div><div class="modal-actions"><button type="button" class="btn btn-ghost" data-c="test">Enviar teste</button><button type="submit" class="btn btn-yellow" data-c="send">Enviar email</button></div><p data-c="blocked" class="lede" role="status"></p></form><div style="border-top:1px solid var(--line);margin-top:14px;padding-top:14px"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><h4>Histórico de mensagens</h4><button type="button" class="btn btn-ghost btn-sm" data-c="refresh">Atualizar estados</button></div><p data-c="warning" class="lede" role="status"></p><div data-c="history"></div></div></div>';
    document.body.appendChild(overlay);
    const el=k=>overlay.querySelector('[data-c="'+k+'"]');let busy=false;
    const setContact=()=>{el('stage').value=d.contact.stage;el('date').value=d.contact.next_contact_at||'';el('notes').value=d.contact.notes||'';};
    const renderHistory=()=>{el('warning').textContent=d.tracking_warning||'';el('blocked').textContent=d.blocked?'Contacto marcado como não contactar. Envio real bloqueado.':'';el('history').innerHTML=d.messages.length?d.messages.map(m=>{const [label,style]=messageStatus[m.status]||['Estado desconhecido','warn'];return '<details class="card" style="padding:12px;margin:8px 0"><summary style="cursor:pointer"><strong>'+safe(m.subject)+'</strong> <span class="pill '+style+'">'+safe(label)+'</span><div style="font-size:11px;color:var(--muted)">'+safe(m.kind==='test'?'Teste · ':'')+safe(m.recipient)+' · '+safe(dt(m.created_at))+(m.checked_at?' · Verificado '+safe(dt(m.checked_at)):'')+'</div></summary><div style="white-space:pre-wrap;overflow-wrap:anywhere;margin-top:10px">'+safe(m.body)+'</div></details>'}).join(''):'<div class="empty">Ainda não existem mensagens personalizadas.</div>';};
    const toggle=()=>{overlay.querySelectorAll('button,input,textarea,select').forEach(x=>x.disabled=busy);el('send').disabled=busy||d.blocked;};
    const op=async fn=>{if(busy)return;busy=true;toggle();try{await fn()}catch(e){toast(e.message||'Não foi possível concluir.','error')}finally{busy=false;toggle();}};
    setContact();renderHistory();toggle();
    el('close').onclick=()=>{if(busy)return;overlay.remove();if(state.view==='leads')viewLeads(document.getElementById('main')).catch(e=>toast(e.message,'error'));};
    el('save').onclick=()=>op(async()=>{d=await api(url,{method:'PATCH',body:{stage:el('stage').value,notes:el('notes').value,next_contact_at:el('date').value||null}});setContact();renderHistory();toast('Seguimento guardado.','check')});
    el('refresh').onclick=()=>op(async()=>{d=await api(url+'?refresh=1');renderHistory();});
    const send=async test=>{
      if(busy||(!test&&(d.blocked||el('stage').value==='sem_interesse')))return;
      if(!el('form').reportValidity())return;
      const subject=el('subject').value.trim(),message=el('message').value.trim();if(!subject||!message)return;
      const target=test?'info@duit.pt':d.email;
      if(!await window.duitConfirm((test?'Enviar teste para ':'Enviar email para ')+target+'?'))return;
      if(busy||!overlay.isConnected)return;
      await op(async()=>{try{d=await api(url+'/send',{method:'POST',body:{subject,message,test,recipient:target,confirm:true,attempt:crypto.randomUUID()}});if(!test){el('subject').value='';el('message').value='';if(el('stage').value==='novo')el('stage').value=d.contact.stage;}toast(test?'Teste enviado para info@duit.pt.':'Email aceite pelo serviço de envio.','check')}finally{d=await api(url);renderHistory();}});
    };
    el('form').onsubmit=e=>{e.preventDefault();send(false)};
    el('test').onclick=()=>send(true);
  };

  window.viewLeads=async main=>{
    const leads=await api('/api/crm/leads');
    const novos=leads.filter(x=>x.lead_state==='novo').length,followups=leads.filter(due).length;
    const requested=leads.filter(x=>designStage(x)==='requested').length,confirmed=leads.filter(x=>designStage(x)==='confirmed').length;
    main.innerHTML=`<div class="page-head"><div><div class="eyebrow">Contactos recebidos</div><h1>Leads</h1><p class="lede">Pessoas que responderam ou enviaram um formulário/mensagem através das Landing Pages.</p></div><div class="page-head-actions"><button type="button" class="btn btn-ghost btn-sm" data-message-refresh>Atualizar estados dos envios</button></div></div><p data-message-warning class="lede" style="color:#a16207;font-size:12px" role="status" hidden></p>
    <div class="crm-kpis" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px">
      <div class="crm-kpi"><div class="eyebrow">Leads</div><b>${leads.length}</b></div>
      <div class="crm-kpi"><div class="eyebrow">Novos</div><b data-lead-new-count>${novos}</b></div>
      <div class="crm-kpi"><div class="eyebrow">DUIT Design · A aguardar</div><b>${requested}</b></div>
      <div class="crm-kpi"><div class="eyebrow">DUIT Design · Confirmados</div><b style="color:#237648">${confirmed}</b></div>
    </div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:15px 0 12px" role="group" aria-label="Filtrar leads">
      <button type="button" class="btn btn-yellow btn-sm" data-lead-filter="all" aria-pressed="true">Todos · ${leads.length}</button>
      <button type="button" class="btn btn-ghost btn-sm" data-lead-filter="new" aria-pressed="false">Novos · ${novos}</button>
      <button type="button" class="btn btn-ghost btn-sm" data-lead-filter="requested" aria-pressed="false">Valor solicitado · ${requested}</button>
      <button type="button" class="btn btn-ghost btn-sm" data-lead-filter="confirmed" aria-pressed="false">Interesse confirmado · ${confirmed}</button>
      <button type="button" class="btn btn-ghost btn-sm" data-lead-filter="due" aria-pressed="false">Seguimentos pendentes · ${followups}</button>
    </div>
    <p style="font-size:12px;color:var(--muted);margin:0 0 12px">DUIT Design: a oferta de adesão inclui 30% no primeiro mês (84 € + IVA), com compromisso mínimo de dois meses após adesão; segundo mês e seguintes 120 €/mês + IVA. A confirmação não ativa uma subscrição. Aberturas e cliques são sinais técnicos e podem ser automáticos ou não detetados.</p>
    <div class="card table-card" style="overflow-x:auto">${!leads.length?'<div class="empty" style="padding:36px">Ainda não existem leads.</div>':`<table class="table"><thead><tr><th>Contacto</th><th>Origem</th><th>Ação</th><th>Mensagem / interesse</th><th>Tracking LP</th><th>Mensagem enviada</th><th>Recebido</th><th>Área DUIT</th><th></th></tr></thead><tbody>${leads.map(l=>`<tr class="${l.lead_state==='novo'?'lead-new':''}" data-design-stage="${designStage(l)}" data-lead-state="${safe(l.lead_state)}" data-contact-due="${due(l)?1:0}" onclick="duitReadLead(${l.user_id},this)"><td><strong>${safe(l.company||l.name)}</strong><div style="font-size:12px;color:var(--muted)">${safe(l.name||'')} · ${safe(l.email||'')}${l.phone?' · '+safe(l.phone):''}</div>${contactSummary(l)}</td><td><strong>${safe((l.cta_converted_at||l.lead_type==='resposta_cta')?'Interesse CTA':(l.landing_page||'Direto'))}</strong><div style="font-size:12px;color:var(--muted)">${safe(l.lead_type==='resposta_cta'?'Resposta recebida':l.cta_converted_at?'Pedido de contacto':(l.utm_source||l.source_type||''))}</div></td><td>${safe(typeLabel[l.lead_type]||l.lead_type)}${designLabel(l)}</td><td style="max-width:320px">${safe(l.cta_converted_at?(l.outreach_question||'Pedido de contacto'):
       l.landing_page_slug==='duit-design'?(l.design_offer_accepted_at?'Oferta aceite · 30% no primeiro mês · compromisso de 2 meses · '+dt(l.design_offer_accepted_at):l.design_confirmed_at?'Pretende avançar · 120 €/mês + IVA':'Pedido do valor mensal'):(l.lead_message||l.outreach_question||l.outreach_response_reason||(l.lead_plan?'Plano: '+l.lead_plan:'')||l.notes||'—'))}</td><td>${l.cta_converted_at?'<div style="font-size:12px">Origem: email de seguimento CTA</div>':
      l.landing_page_slug==='duit-design'?designEmailState(l):`<div>${safe(emailState(l))}</div><div style="font-size:12px;color:var(--muted)">${safe(proposalState(l))}</div>`}${resendState(l)}</td><td data-contact-message="${l.user_id}" style="min-width:145px">${contactEmailState(l)}</td><td>${dt(l.lead_at||l.outreach_question_at||l.outreach_responded_at)}</td><td>${+l.prospect_portal_active===1?`<div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap"><span style="font-size:12px;font-weight:700">✓ Ativa</span><button class="btn btn-ghost" style="padding:7px 10px;position:relative" onclick="event.stopPropagation();duitLeadMessages(${l.user_id},'${safe(l.company||l.name).replace(/'/g,'&#39;')}')">Mensagem${Number(l.unread_messages||0)>0?`<span title="${Number(l.unread_messages)} mensagem(ns) por ler" style="position:absolute;top:-9px;right:-9px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#ffd200;color:#111;border:2px solid #fff;font-size:11px;font-weight:800;line-height:16px;text-align:center;box-sizing:border-box">${Number(l.unread_messages)}</span>`:''}</button></div>`:`<button class="btn btn-yellow" style="padding:7px 10px" onclick="event.stopPropagation();duitActivateLead(${l.user_id},this)">Criar Área DUIT</button>`}</td><td style="width:1%;min-width:170px"><div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end"><button class="btn btn-yellow btn-sm" onclick="event.stopPropagation();duitLeadContact(${l.user_id})">Enviar mensagem</button>${l.landing_lead_id?`<button class="btn btn-ghost" style="padding:7px 10px;margin-right:6px" onclick="event.stopPropagation();duitResendLead(${l.user_id},this)">Reenviar email</button>`:'' }<button class="btn btn-ghost" style="padding:7px 10px" onclick="event.stopPropagation();duitDeleteLead(${l.user_id},'${safe(l.company||l.name).replace(/'/g,'&#39;')}')">Apagar</button></div></td></tr>`).join('')}</tbody></table>`}</div>`;
    const updateButton=main.querySelector('[data-message-refresh]'),warning=main.querySelector('[data-message-warning]');
    const refreshMessages=async()=>{
      if(!updateButton||updateButton.disabled)return;
      updateButton.disabled=true;updateButton.textContent='A atualizar…';
      try{
        const result=await api('/api/crm/leads/message-status');
        if(!updateButton.isConnected||!result)return;
        for(const row of result.leads||[]){const cell=main.querySelector('[data-contact-message="'+Number(row.user_id)+'"]');if(cell)cell.innerHTML=contactEmailState(row);}
        warning.textContent=result.warning||'';warning.hidden=!result.warning;
      }catch(e){if(updateButton.isConnected){warning.textContent=e.message;warning.hidden=false;}}
      finally{if(updateButton.isConnected){updateButton.disabled=false;updateButton.textContent='Atualizar estados dos envios';}}
    };
    if(updateButton){updateButton.onclick=refreshMessages;if(leads.some(l=>l.contact_last_state==='accepted'))refreshMessages();}
    const buttons=[...main.querySelectorAll('[data-lead-filter]')],rows=[...main.querySelectorAll('tr[data-design-stage]')];
    const table=main.querySelector('.table-card');
    const empty=document.createElement('div');empty.className='empty';empty.dataset.leadFilterEmpty='';empty.style.cssText='padding:28px;display:none';empty.textContent='Nenhum lead neste filtro.';if(table&&rows.length)table.appendChild(empty);
    buttons.forEach(btn=>btn.addEventListener('click',()=>{
      const f=btn.dataset.leadFilter;let visible=0;
      for(const row of rows){const show=f==='all'||(f==='new'?row.dataset.leadState==='novo':f==='due'?row.dataset.contactDue==='1':row.dataset.designStage===f);row.style.display=show?'':'none';if(show)visible++}
      for(const b of buttons){const active=b===btn;b.classList.toggle('btn-yellow',active);b.classList.toggle('btn-ghost',!active);b.setAttribute('aria-pressed',String(active))}
      empty.style.display=rows.length&&!visible?'':'none';
    }));
  };
  window.duitResendLead=async(id,btn)=>{if(!confirm('Reenviar o modelo de email da Landing Page de origem para este lead?'))return;btn.disabled=true;btn.textContent='A enviar…';try{await api('/api/crm/leads/'+id+'/resend-email',{method:'POST'});toast('Email reenviado.','ok');await viewLeads(document.getElementById('main'))}catch(e){toast(e.message||'Não foi possível reenviar.','error');await viewLeads(document.getElementById('main'))}};
  window.duitActivateLead=async(id,btn)=>{if(!confirm('Criar a Área DUIT e enviar os acessos a este lead?'))return;btn.disabled=true;try{await api('/api/crm/leads/'+id+'/activate-area',{method:'POST'});toast('Área DUIT criada e acessos enviados.','ok');viewLeads(document.getElementById('main'))}catch(e){toast(e.message||'Não foi possível ativar.','error');btn.disabled=false}};
  window.duitLeadMessages=async(id,name)=>{let msgs=await api('/api/admin/prospect-area/'+id+'/messages');const overlay=document.createElement('div');overlay.className='overlay open';overlay.innerHTML=`<div class="modal" style="max-width:720px"><h3>Mensagens · ${safe(name)}</h3><div style="max-height:360px;overflow:auto;margin:16px 0">${msgs.length?msgs.map(m=>`<div style="margin:8px 0;padding:12px 14px;border-radius:10px;background:${m.sender==='admin'?'#fff7c9':'#f3f2ef'}"><strong>${m.sender==='admin'?'DUIT':'Lead'}</strong><div style="white-space:pre-wrap;margin-top:5px">${safe(m.body)}</div><small style="color:var(--muted)">${dt(m.created_at)}</small></div>`).join(''):'<div class="empty">Sem mensagens.</div>'}</div><form id="leadMsgForm"><div class="field"><label>Nova mensagem</label><textarea id="leadMsgBody" rows="4" required placeholder="Escreva a mensagem para a Área DUIT..."></textarea></div><div class="modal-actions"><button type="button" class="btn btn-ghost" id="leadMsgClose">Fechar</button><button class="btn btn-yellow">Enviar mensagem</button></div></form></div>`;document.body.appendChild(overlay);const close=()=>{overlay.remove();viewLeads(document.getElementById('main'))};overlay.querySelector('#leadMsgClose').onclick=close;overlay.querySelector('#leadMsgForm').onsubmit=async e=>{e.preventDefault();const body=overlay.querySelector('#leadMsgBody').value.trim();if(!body)return;try{await api('/api/admin/prospect-area/'+id+'/messages',{method:'POST',body:JSON.stringify({body})});toast('Mensagem enviada.','ok');close()}catch(err){toast(err.message||'Erro ao enviar.','error')}}};
  window.duitDeleteLead=async(id,name)=>{
    if(!confirm('Apagar o lead '+name+'? Esta ação remove o lead da lista e das contagens das Landing Pages.'))return;
    try{
      await api('/api/crm/leads/'+id,{method:'DELETE'});
      toast('Lead apagado.','ok');
      await viewLeads(document.getElementById('main'));
      await refreshStats();renderShell();
    }catch(e){toast(e.message||'Não foi possível apagar o lead.','error')}
  };
  window.duitReadLead=async(id,row)=>{
    if(!row||row.dataset.leadState!=='novo'||row.dataset.readPending)return;
    row.dataset.readPending='1';
    try{
      await api('/api/crm/leads/'+id+'/read',{method:'POST'});
      row.classList.remove('lead-new');
      row.dataset.leadState='lido';
      const main=document.getElementById('main');
      if(main?.contains(row)){
        const novos=main.querySelectorAll('tr[data-lead-state="novo"]').length;
        const kpi=main.querySelector('[data-lead-new-count]');
        const filter=main.querySelector('[data-lead-filter="new"]');
        if(kpi)kpi.textContent=String(novos);
        if(filter){
          filter.textContent='Novos · '+novos;
          if(filter.getAttribute('aria-pressed')==='true'){
            row.style.display='none';
            const empty=main.querySelector('[data-lead-filter-empty]');
            if(empty)empty.style.display=novos?'none':'';
          }
        }
      }
      await refreshStats();renderShell();
    }catch(e){toast(e.message||'Não foi possível marcar o lead como lido.','error')}
    finally{delete row.dataset.readPending}
  };
})();