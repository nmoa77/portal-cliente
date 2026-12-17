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
  window.viewLeads=async main=>{
    const leads=await api('/api/crm/leads');
    const novos=leads.filter(x=>x.lead_state==='novo').length;
    const requested=leads.filter(x=>designStage(x)==='requested').length,confirmed=leads.filter(x=>designStage(x)==='confirmed').length;
    main.innerHTML=`<div class="page-head"><div><div class="eyebrow">Contactos recebidos</div><h1>Leads</h1><p class="lede">Pessoas que responderam ou enviaram um formulário/mensagem através das Landing Pages.</p></div></div>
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
    </div>
    <p style="font-size:12px;color:var(--muted);margin:0 0 12px">DUIT Design: a oferta de adesão inclui 30% no primeiro mês (84 € + IVA), com compromisso mínimo de dois meses após adesão; segundo mês e seguintes 120 €/mês + IVA. A confirmação não ativa uma subscrição. Aberturas e cliques são sinais técnicos e podem ser automáticos ou não detetados.</p>
    <div class="card table-card" style="overflow-x:auto">${!leads.length?'<div class="empty" style="padding:36px">Ainda não existem leads.</div>':`<table class="table"><thead><tr><th>Contacto</th><th>Origem</th><th>Ação</th><th>Mensagem / interesse</th><th>Tracking</th><th>Recebido</th><th>Área DUIT</th><th></th></tr></thead><tbody>${leads.map(l=>`<tr class="${l.lead_state==='novo'?'lead-new':''}" data-design-stage="${designStage(l)}" data-lead-state="${safe(l.lead_state)}" onclick="duitReadLead(${l.user_id},this)"><td><strong>${safe(l.company||l.name)}</strong><div style="font-size:12px;color:var(--muted)">${safe(l.name||'')} · ${safe(l.email||'')}${l.phone?' · '+safe(l.phone):''}</div></td><td><strong>${safe((l.cta_converted_at||l.lead_type==='resposta_cta')?'Interesse CTA':(l.landing_page||'Direto'))}</strong><div style="font-size:12px;color:var(--muted)">${safe(l.lead_type==='resposta_cta'?'Resposta recebida':l.cta_converted_at?'Pedido de contacto':(l.utm_source||l.source_type||''))}</div></td><td>${safe(typeLabel[l.lead_type]||l.lead_type)}${designLabel(l)}</td><td style="max-width:320px">${safe(l.cta_converted_at?(l.outreach_question||'Pedido de contacto'):
       l.landing_page_slug==='duit-design'?(l.design_offer_accepted_at?'Oferta aceite · 30% no primeiro mês · compromisso de 2 meses · '+dt(l.design_offer_accepted_at):l.design_confirmed_at?'Pretende avançar · 120 €/mês + IVA':'Pedido do valor mensal'):(l.lead_message||l.outreach_question||l.outreach_response_reason||(l.lead_plan?'Plano: '+l.lead_plan:'')||l.notes||'—'))}</td><td>${l.cta_converted_at?'<div style="font-size:12px">Origem: email de seguimento CTA</div>':
      l.landing_page_slug==='duit-design'?designEmailState(l):`<div>${safe(emailState(l))}</div><div style="font-size:12px;color:var(--muted)">${safe(proposalState(l))}</div>`}${resendState(l)}</td><td>${dt(l.lead_at||l.outreach_question_at||l.outreach_responded_at)}</td><td>${+l.prospect_portal_active===1?`<div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap"><span style="font-size:12px;font-weight:700">✓ Ativa</span><button class="btn btn-ghost" style="padding:7px 10px;position:relative" onclick="event.stopPropagation();duitLeadMessages(${l.user_id},'${safe(l.company||l.name).replace(/'/g,'&#39;')}')">Mensagem${Number(l.unread_messages||0)>0?`<span title="${Number(l.unread_messages)} mensagem(ns) por ler" style="position:absolute;top:-9px;right:-9px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#ffd200;color:#111;border:2px solid #fff;font-size:11px;font-weight:800;line-height:16px;text-align:center;box-sizing:border-box">${Number(l.unread_messages)}</span>`:''}</button></div>`:`<button class="btn btn-yellow" style="padding:7px 10px" onclick="event.stopPropagation();duitActivateLead(${l.user_id},this)">Criar Área DUIT</button>`}</td><td style="width:1%;white-space:nowrap">${l.landing_lead_id?`<button class="btn btn-ghost" style="padding:7px 10px;margin-right:6px" onclick="event.stopPropagation();duitResendLead(${l.user_id},this)">Reenviar email</button>`:'' }<button class="btn btn-ghost" style="padding:7px 10px" onclick="event.stopPropagation();duitDeleteLead(${l.user_id},'${safe(l.company||l.name).replace(/'/g,'&#39;')}')">Apagar</button></td></tr>`).join('')}</tbody></table>`}</div>`;
    const buttons=[...main.querySelectorAll('[data-lead-filter]')],rows=[...main.querySelectorAll('tr[data-design-stage]')];
    const table=main.querySelector('.table-card');
    const empty=document.createElement('div');empty.className='empty';empty.dataset.leadFilterEmpty='';empty.style.cssText='padding:28px;display:none';empty.textContent='Nenhum lead neste filtro.';if(table&&rows.length)table.appendChild(empty);
    buttons.forEach(btn=>btn.addEventListener('click',()=>{
      const f=btn.dataset.leadFilter;let visible=0;
      for(const row of rows){const show=f==='all'||(f==='new'?row.dataset.leadState==='novo':row.dataset.designStage===f);row.style.display=show?'':'none';if(show)visible++}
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