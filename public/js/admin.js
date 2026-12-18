/* =========================================================================
   DUIT — admin.js · Painel de admin (SPA)
   ========================================================================= */

const state = {
  me: null,
  stats: null,
  view: 'home',
  clients: [],
  selectedClientId: null,
  calMonth: monthKey(new Date()),
  calMode: 'day',             // 'month' | 'day' — por defeito abre em modo diário
  calDay: null,               // 'YYYY-MM-DD', set on first daily render
  calClientFilter: 'all',     // 'all' or user_id
  currentPostId: null,
  currentTicket: null,
};

/* ---- Boot ---- */
(async function boot() {
  try {
    state.me = await api('/api/auth/me');
    if (!state.me) return;
    if (state.me.role !== 'admin') { window.location.href = '/cliente.html'; return; }
    await Promise.all([refreshStats(), refreshClients()]);
    renderShell();
    // Se vier ?view=xxx (vinda do restauro pós-logout por inatividade), navega para lá.
    const queryView=new URLSearchParams(window.location.search).get('view'); const hashView=decodeURIComponent((window.location.hash||'').replace(/^#/,'')); const initial=hashView||queryView||'home';
    // Limpa a query da URL para não ficar marcada
    try { if(!window.location.hash) window.history.replaceState({}, document.title, window.location.pathname); } catch (e) {}
    go(initial);
  } catch (e) {
    console.error(e);
    window.location.href = '/';
  }
})();

async function refreshStats() {
  try { state.stats = await api('/api/stats'); } catch (e) { state.stats = null; }
}
async function refreshClients() {
  try { state.clients = await api('/api/clients'); } catch (e) { state.clients = []; }
}

function clientAccountLabel(c){
  if(!c) return '—';
  const company=String(c.company||c.client_company||'').trim();
  const name=String(c.name||c.client_name||'').trim();
  return company || name || '—';
}
function clientContactLabel(c){
  if(!c) return '';
  const company=String(c.company||c.client_company||'').trim();
  const name=String(c.name||c.client_name||'').trim();
  return company && name && company!==name ? name : '';
}
function clientOptionLabel(c){
  const account=clientAccountLabel(c);
  const contact=clientContactLabel(c);
  return contact ? account+' · '+contact : account;
}

/* ---- Shell ---- */
function renderShell() {
  document.getElementById('side-avatar').textContent = initials(state.me.name);
  document.getElementById('side-name').textContent = state.me.name;
  document.getElementById('side-role').textContent = 'DUIT · Admin';

  const s = state.stats || {};
  /* Cada item da sidebar pode ter:
     - count: contador informativo (badge amarelo). Persiste enquanto houver trabalho em curso.
     - alert: contador de alerta (badge vermelho pulsante). Desaparece quando "lido" pelo admin.
     Quando ambos existem, mostram-se lado a lado: alert primeiro (mais à direita) por ser
     mais urgente, count à sua esquerda como "estado de fundo". */
  const items = [
    { id: 'home',      icon: 'home',    label: 'Visão geral' },
    { id: 'clients',   icon: 'users',   label: 'Clientes' },
    { id: 'landing-pages', icon: 'sparkle', label: 'Landing Pages' },
    { id: 'bios', icon: 'sparkle', label: 'Bio' },
    { id: 'areas', icon: 'folder', label: 'Áreas' },
    { id: 'prospects', icon: 'sparkle', label: 'Prospecção',
        count: s.prospectsToSend,        countTitle: `${s.prospectsToSend || 0} prospect(s) por enviar`,
        alert: s.pendingProspectActions, alertTitle: `${s.pendingProspectActions || 0} prospect(s) já respondeu(eram) — pronto a converter` },
    { id: 'cta-interest', icon: 'sparkle', label: 'Interesse CTA' },
    { id: 'leads',     icon: 'chat',    label: 'Leads', alert: s.unreadLeads, alertTitle: `${s.unreadLeads || 0} lead(s) por ler` },
    { id: 'subs',      icon: 'box',     label: 'Subscrições',  alert: s.pendingSubs,            alertTitle: `${s.pendingSubs || 0} subscrição(ões) por confirmar` },
    { id: 'plans',     icon: 'sparkle', label: 'Serviços' },
    { id: 'projects',  icon: 'folder',  label: 'Projetos',
        count: s.openProjects,         countTitle: `${s.openProjects || 0} projeto(s) por concluir`,
        alert: s.unreadClientNotes,    alertTitle: `${s.unreadClientNotes || 0} nota(s) novas de cliente` },
    { id: 'calendar',  icon: 'cal',     label: 'Calendário',   alert: s.todayDrafts,            alertTitle: `${s.todayDrafts || 0} post(s) por tratar hoje` },
    { id: 'quotes',    icon: 'quote',   label: 'Orçamentos',   alert: s.unseenQuoteResponses,   alertTitle: `${s.unseenQuoteResponses || 0} resposta(s) de cliente por ver` },
    { id: 'faturacao', icon: 'quote', label: 'Faturação' },
    { id: 'duit-start', icon: 'sparkle', label: 'DUIT Start', alert: s.unreadDuitStart, alertTitle: `${s.unreadDuitStart || 0} pedido(s) DUIT Start por ler` },
    { id: 'cancels',   icon: 'cancel',  label: 'Cancelamentos',alert: s.pendingCancels,         alertTitle: `${s.pendingCancels || 0} cancelamento(s) pendente(s)` },
    { id: 'support',   icon: 'chat',    label: 'Suporte',      alert: s.unreadAdminTickets,     alertTitle: `${s.unreadAdminTickets || 0} ticket(s) com nova resposta de cliente` },
    { id: 'duit-media', icon: 'cal', label: 'Duit Media' },
    { id: 'metaads',   icon: 'quote',   label: 'Meta Ads' },
    { id: 'metareports', icon: 'cal', label: 'Relatórios Meta' },
    { id: 'announcements', icon: 'sparkle', label: 'Anúncios',
        count: s.activeAnnouncements, countTitle: `${s.activeAnnouncements || 0} anúncio(s) ativo(s)` },
    { id: 'notifications', icon: 'bell', label: 'Notificações' },
    { id: 'profile',   icon: 'user',    label: 'Perfil' },
  ];
  const nav = document.getElementById('nav');
  nav.innerHTML = `
    <div class="nav-section">Painel DUIT</div>
    ${items.map(it => {
      const titles = [
        it.alert ? it.alertTitle : null,
        it.count ? it.countTitle : null,
      ].filter(Boolean).join(' · ');
      const countBadge = it.count > 0
        ? `<span class="badge-count" title="${escapeHtml(it.countTitle || '')}">${it.count}</span>` : '';
      const alertBadge = it.alert > 0
        ? `<span class="badge-alert" title="${escapeHtml(it.alertTitle || '')}">${it.alert}</span>` : '';
      return `
        <button class="nav-item" data-view="${it.id}" ${titles ? `title="${escapeHtml(titles)}"` : ''}>
          ${svg(it.icon)}
          <span>${it.label}</span>
          ${countBadge}${alertBadge}
        </button>
      `;
    }).join('')}
  `;
  nav.querySelectorAll('.nav-item').forEach(b => {
    b.addEventListener('click', () => {
      go(b.dataset.view);
    });
  });
  setActive();
}

function setActive() {
  document.querySelectorAll('.nav-item').forEach(b => {
    b.classList.toggle('active', b.dataset.view === state.view || (b.dataset.view === 'duit-media' && state.view === 'duit-media-stories') || (b.dataset.view === 'quotes' && state.view === 'quote-billing'));
  });
}

async function go(view) {
  /* DUIT_ROUTE_PERSIST_V3 */
  state.view = view;
  try { window.history.replaceState({}, document.title, window.location.pathname + '#' + encodeURIComponent(view)); } catch (e) {}
  setActive();
  const main = document.getElementById('main');
  main.innerHTML = `<div class="empty">A carregar…</div>`;
  try {
    if (view === 'home')          await viewHome(main);
    else if (view === 'clients')  await viewClients(main);
    else if (view === 'landing-pages') { if(typeof window.duitViewLandingPages!=='function') throw new Error('Módulo Landing Pages não carregado.'); await window.duitViewLandingPages(); }
    else if (view === 'areas') {
      if(typeof window.duitViewAreas!=='function') throw new Error('Módulo Áreas não carregado.');
      await window.duitViewAreas(main);
    }
    else if (view === 'bios') {
      if(typeof window.duitViewBios!=='function') throw new Error('Módulo Bio não carregado.');
      await window.duitViewBios(main);
    }
    else if (view === 'prospects')await viewProspects(main);
    else if (view === 'cta-interest') {
      if(typeof window.duitViewCtaInterest!=='function') throw new Error('Módulo Interesse CTA não carregado.');
      await window.duitViewCtaInterest(main);
    }
    else if (view === 'leads')     await viewLeads(main);
    else if (view === 'subs')     await viewSubs(main);
    else if (view === 'plans')    await viewPlans(main);
    else if (view === 'projects') await viewProjects(main);
    else if (view === 'calendar') await viewCalendar(main);
    else if (view === 'duit-media') await viewDuitMedia(main);
    else if (view === 'duit-media-stories') await viewDuitMediaStories(main);
    else if (view === 'quotes')   await viewQuotes(main);
    else if (view === 'quote-billing') { if(typeof window.duitViewFizQuote!=='function') throw new Error('Módulo Faturação não carregado.'); await window.duitViewFizQuote(main); }
    else if (view === 'duit-start') {
      if(typeof window.duitViewStart!=='function'){
        const diag={
          route:location.href,
          duitViewStart:typeof window.duitViewStart,
          scripts:[...document.scripts].map(x=>x.src).filter(Boolean),
          time:new Date().toISOString()
        };
        let detail='';
        try{
          const rr=await fetch('/js/duit-start-admin.js?diag='+Date.now(),{cache:'no-store'});
          const txt=await rr.text();
          diag.moduleHttp=rr.status;
          diag.moduleBytes=txt.length;
          diag.moduleStart=txt.slice(0,120);
          if(rr.ok){
            try{new Function(txt);diag.parse='OK'}catch(pe){diag.parse='ERRO: '+pe.message}
          }
        }catch(fe){diag.fetch='ERRO: '+fe.message}
        detail=JSON.stringify(diag,null,2);
        console.error('DUIT Start diagnóstico',diag);
        throw new Error('Módulo DUIT Start não carregado. DIAGNÓSTICO:\n'+detail);
      }
      await window.duitViewStart();
    }
    else if (view === 'faturacao') {
      if(typeof window.duitViewFizBilling!=='function') throw new Error('Módulo Faturação não carregado.');
      await window.duitViewFizBilling(main);
    }
    else if (view === 'invoices') await viewInvoices(main);
    else if (view === 'cancels')  await viewCancels(main);
    else if (view === 'support')  await viewSupport(main);
    else if (view === 'metaads')  await viewMetaAds(main);
    else if (view === 'metareports') { if(typeof window.viewMetaReports!=='function') throw new Error('Módulo Relatórios Meta não carregado.'); await window.viewMetaReports(main); }
    else if (view === 'metaads-detail') await viewMetaAdDetail(main, state._currentCampaignId);
    else if (view === 'announcements') await viewAnnouncements(main);
    else if (view === 'notifications') await viewNotifications(main);
    else if (view === 'profile')  await viewProfile(main);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="empty">Erro: ${escapeHtml(e.message)}</div>`;
  }
  await refreshStats();
  renderShell();
}

/* =========================================================================
   HOME — visão geral
   ========================================================================= */
async function viewHome(main) {
  const safeApi=async(url,fallback=[])=>{try{return await api(url)}catch(_){return fallback}};
  const [cancels,tickets,posts,clientNotes,prospects,prospectEmail,duitStart] = await Promise.all([
    safeApi('/api/cancellations'), safeApi('/api/tickets'), safeApi('/api/social-posts'),
    safeApi('/api/admin/recent-client-notes'), safeApi('/api/crm/prospects'),
    safeApi('/api/crm/prospects/email-status'), safeApi('/api/duit-start-prospects')
  ]);
  const s=state.stats||{}, now=new Date(), today=now.toISOString().slice(0,10);
  const month=today.slice(0,7), statusMap=new Map((prospectEmail||[]).map(x=>[Number(x.user_id),x]));
  const crm=(prospects||[]).map(p=>({...p,...(statusMap.get(Number(p.id))||{})}));
  const pendingCancels=(cancels||[]).filter(c=>c.status==='pending');
  const openTickets=(tickets||[]).filter(t=>t.status!=='closed');
  const unreadNotes=(clientNotes||[]).filter(n=>!n.read_by_admin_at);
  const activeProjects=Number(s.openProjects||0);
  const activeClients=(state.clients||[]).filter(c=>c.is_active!==0).length;
  const interested=crm.filter(p=>['respondeu','interessado','proposta'].includes(p.lead_status));
  const viewedNoReply=crm.filter(p=>Number(p.proposal_view_count||0)>0&&!p.outreach_response&&!['sem_interesse','convertido'].includes(p.lead_status));
  const pipeline=crm.filter(p=>Number(p.email_open_count||0)>0&&!['sem_interesse','convertido'].includes(p.lead_status));
  const sent=crm.filter(p=>p.email_sent_at).length, opened=crm.filter(p=>Number(p.email_open_count||0)>0).length;
  const unsent=crm.filter(p=>{
    const rs=String(p.resend_status||'').toLowerCase();
    return !p.email_sent_at&&!p.resend_email_id&&!['sent','delivered','opened','clicked','delivery_delayed','failed','bounced','complained','suppressed'].includes(rs);
  }).length;
  const ds=(duitStart||[]), dsProduction=ds.filter(o=>o.payment_status==='paid'&&!['ready','completed','cancelled'].includes(o.status)&&o.lead_status!=='sem_interesse');
  const dsPending=ds.filter(o=>o.payment_status!=='paid'&&!['cancelled'].includes(o.status));
  const dsViewed=ds.filter(o=>o.presentation_viewed_at).length;
  const weekEnd=new Date(now);weekEnd.setDate(now.getDate()+7);
  const weekPosts=(posts||[]).filter(p=>{if(!p.date||p.status==='published'||p.status==='cancelled')return false;const d=new Date(p.date+'T12:00:00');return d>=new Date(today+'T00:00:00')&&d<=weekEnd});
  const attention=dsProduction.length+viewedNoReply.length+dsPending.length+openTickets.length+pendingCancels.length+unreadNotes.length;
  const actionRow=(label,count,sub,view,tone='')=>`<button class="home-action-row" onclick="go('${view}')" style="width:100%;border:0;border-bottom:1px solid var(--line-2);background:transparent;padding:14px 2px;display:flex;align-items:center;gap:14px;text-align:left;cursor:pointer"><span class="pill ${tone}">${count}</span><span style="flex:1"><b style="display:block">${label}</b><small style="color:var(--muted)">${sub}</small></span><span>→</span></button>`;

  main.innerHTML=`
    <div class="page-head"><div><div class="eyebrow">Painel DUIT</div><h1>Olá, ${escapeHtml((state.me.name||'').split(' ')[0])}.</h1><p class="lede">Negócio, comercial e produção num só lugar · ${fmtDate(new Date().toISOString(),true)}.</p></div><div class="page-head-actions"><button class="btn btn-ghost" onclick="openNewClient()">${svg('plus')} Novo cliente</button><button class="btn btn-yellow" onclick="openNewQuote()">${svg('quote')} Novo orçamento</button></div></div>

    <div class="grid g-4">
      <div class="card stat y"><div class="eyebrow">Clientes ativos</div><div class="value">${activeClients}</div><div class="delta">clientes com acesso ativo ao portal</div></div>
      <div class="card stat dark" style="cursor:pointer" onclick="go('prospects')"><div class="eyebrow">Por enviar</div><div class="value">${unsent}</div><div class="delta">prospects ainda sem qualquer envio</div></div>
      <div class="card stat" style="cursor:pointer" onclick="go('duit-start')"><div class="eyebrow">DUIT Start em produção</div><div class="value">${dsProduction.length}</div><div class="delta">${dsPending.length} pagamento(s) pendente(s)</div></div>
      <div class="card stat"><div class="eyebrow">A precisar de atenção</div><div class="value">${attention}</div><div class="delta">ações que merecem acompanhamento</div></div>
    </div>

    <div class="section-head"><h2>A precisar de atenção</h2><span style="color:var(--muted);font-size:12px">${attention?'Prioridades do momento':'Tudo em dia'}</span></div>
    <div class="card" style="padding:4px 18px">
      ${actionRow('DUIT Start por produzir',dsProduction.length,'Pagos e ainda sem apresentação enviada','duit-start','warn')}
      ${actionRow('Propostas vistas sem resposta',viewedNoReply.length,'Prospects que já viram a proposta','prospects','accent')}
      ${actionRow('Pagamentos pendentes',dsPending.length,'Pedidos DUIT Start ainda por confirmar','duit-start','warn')}
      ${actionRow('Tickets abertos',openTickets.length,'Pedidos de apoio por tratar','support','accent')}
      ${actionRow('Cancelamentos solicitados',pendingCancels.length,'Pedidos de cancelamento pendentes','cancels','err')}
      ${actionRow('Notas novas de clientes',unreadNotes.length,'Atualizações que ainda não foram lidas','projects','accent')}
    </div>

    <div class="grid g-2" style="margin-top:18px">
      <div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><div><div class="eyebrow">Comercial</div><h3 style="margin-top:4px">Funil de prospects</h3></div><button class="link" onclick="go('prospects')">Abrir prospects →</button></div>
        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-top:18px">
          ${[['Prospects',crm.length],['Por enviar',unsent],['Contactados',sent],['Email visto',opened],['Interessados',interested.length]].map(([l,v])=>`<div style="padding:14px 10px;background:#f7f6f2;border-radius:10px"><b style="font-size:22px">${v}</b><div style="font-size:11px;color:var(--muted);margin-top:4px">${l}</div></div>`).join('')}
        </div>
        <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line-2);display:flex;justify-content:space-between;gap:15px"><span><small style="color:var(--muted)">Taxa de abertura</small><b style="display:block;font-size:20px">${sent?Math.round((opened/sent)*100):0}%</b></span><span style="text-align:right"><small style="color:var(--muted)">Apresentações DUIT Start vistas</small><b style="display:block;font-size:20px">${dsViewed}</b></span></div>
      </div>
      <div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><div><div class="eyebrow">Produção</div><h3 style="margin-top:4px">Trabalho em curso</h3></div></div>
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-top:18px">
          <button class="home-prod" onclick="go('projects')" style="border:1px solid var(--line-2);background:#fff;border-radius:12px;padding:18px;text-align:left;cursor:pointer"><b style="font-size:25px">${activeProjects}</b><span style="display:block;color:var(--muted);margin-top:5px">Projetos ativos</span></button>
          <button class="home-prod" onclick="go('duit-start')" style="border:1px solid var(--line-2);background:#fff;border-radius:12px;padding:18px;text-align:left;cursor:pointer"><b style="font-size:25px">${dsProduction.length}</b><span style="display:block;color:var(--muted);margin-top:5px">DUIT Start por produzir</span></button>
          <button class="home-prod" onclick="go('calendar')" style="border:1px solid var(--line-2);background:#fff;border-radius:12px;padding:18px;text-align:left;cursor:pointer"><b style="font-size:25px">${weekPosts.length}</b><span style="display:block;color:var(--muted);margin-top:5px">Conteúdos próximos 7 dias</span></button>
          <button class="home-prod" onclick="go('support')" style="border:1px solid var(--line-2);background:#fff;border-radius:12px;padding:18px;text-align:left;cursor:pointer"><b style="font-size:25px">${openTickets.length}</b><span style="display:block;color:var(--muted);margin-top:5px">Tickets abertos</span></button>
        </div>
      </div>
    </div>
  `;
}
/* =========================================================================
   CLIENTES
   ========================================================================= */
async function viewProspects(main) {
  let prospects = [];
  try { prospects = await api('/api/prospects'); }
  catch (e) { main.innerHTML = `<div class="empty">Erro: ${escapeHtml(e.message)}</div>`; return; }

  const statusInfo = (s) => {
    if (s === 'accepted') return { cls: 'ok',    label: 'Aceite' };
    if (s === 'rejected') return { cls: 'err',   label: 'Rejeitado' };
    if (s === 'revised')  return { cls: 'warn',  label: 'Revisto' };
    if (s === 'sent')     return { cls: 'accent',label: 'Enviado' };
    if (s === 'draft')    return { cls: 'muted', label: 'Rascunho' };
    return { cls: 'muted', label: s };
  };

  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Pipeline comercial</div>
        <h1>Prospects</h1>
        <p class="lede">Pessoas a quem foram enviados orçamentos mas que ainda não têm acesso ativo ao portal. Quando aceitam, pode convertê-los em clientes — recebem um email com password de acesso.</p>
      </div>
      <div class="page-head-actions">
        <button class="btn btn-yellow" onclick="openNewQuote(); setTimeout(() => setQuoteRecipientMode('prospect'), 50)">${svg('plus')} Novo orçamento a prospect</button>
      </div>
    </div>

    ${prospects.length === 0 ? `
      <div class="card"><div class="empty" style="padding:40px 0;">
        Sem prospects de momento. Use o botão acima para enviar um orçamento a um possível cliente.
      </div></div>
    ` : `
      <div class="grid" style="gap:14px;">
        ${prospects.map(p => {
          const acceptedQuotes = (p.quotes || []).filter(q => q.status === 'accepted');
          const canConvert = acceptedQuotes.length > 0;
          return `
          <div class="card">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:14px; flex-wrap:wrap; margin-bottom:14px;">
              <div style="flex:1; min-width:240px;">
                <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                  <div style="font-family:'Clash Display'; font-size:22px;">${escapeHtml(p.name)}</div>
                  ${canConvert ? `<span class="pill ok">${svg('check')} pronto a converter</span>` : `<span class="pill muted">prospect</span>`}
                </div>
                <div style="color:var(--muted); font-size:13px; margin-top:4px;">
                  ${escapeHtml(p.company || '—')} · ${escapeHtml(p.email)}${p.phone ? ' · ' + escapeHtml(p.phone) : ''}
                </div>
                <div style="color:var(--muted); font-size:12px; margin-top:6px;">
                  Adicionado em ${fmtDate(p.created_at, true)} · ${p.quote_count} orçamento(s) · ${p.accepted_count} aceite(s) · ${p.rejected_count} rejeitado(s) · ${p.pending_count} pendente(s)
                </div>
              </div>
              <div style="display:flex; flex-direction:column; gap:6px; min-width:160px;">
                ${canConvert ? `
                  <button class="btn btn-yellow btn-sm" onclick="convertProspect(${p.id}, '${escapeHtml(p.name).replace(/'/g, "\\'")}')">${svg('check')} Converter em cliente</button>
                ` : ''}
                <button class="btn btn-ghost btn-sm" onclick="openNewQuote(); setTimeout(() => { setQuoteRecipientMode('prospect'); document.getElementById('q-prospect-name').value='${escapeHtml(p.name).replace(/'/g, "\\'")}'; document.getElementById('q-prospect-email').value='${escapeHtml(p.email).replace(/'/g, "\\'")}'; document.getElementById('q-prospect-company').value='${escapeHtml(p.company || '').replace(/'/g, "\\'")}'; document.getElementById('q-prospect-phone').value='${escapeHtml(p.phone || '').replace(/'/g, "\\'")}'; }, 50)">${svg('plus')} Novo orçamento</button>
                <button class="btn btn-icon" title="Apagar prospect" onclick="deleteProspect(${p.id}, '${escapeHtml(p.name).replace(/'/g, "\\'")}')">${svg('trash')}</button>
              </div>
            </div>

            ${p.quotes && p.quotes.length > 0 ? `
              <div style="border-top:1px solid var(--line-2); padding-top:12px;">
                <div class="eyebrow" style="margin-bottom:8px;">Orçamentos enviados</div>
                ${p.quotes.map(q => {
                  const si = statusInfo(q.status);
                  const subtotal = Number(q.subtotal || 0);
                  const iva = +(subtotal * 0.23).toFixed(2);
                  const total = +(subtotal + iva).toFixed(2);
                  const link = q.public_token ? `${window.location.origin}/quote.html?token=${encodeURIComponent(q.public_token)}` : null;
                  const viewed = !!q.first_viewed_at;
                  const viewBadge = viewed
                    ? `<span class="pill ok" title="Aberto pela primeira vez em ${fmtDateTime(q.first_viewed_at)}${q.view_count > 1 ? ' · última leitura ' + fmtDateTime(q.last_viewed_at) : ''}">${svg('check')} aberto${q.view_count > 1 ? ' · ' + q.view_count + 'x' : ''}</span>`
                    : `<span class="pill muted" title="O prospect ainda não abriu a ligação enviada por email">por abrir</span>`;
                  return `
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:10px 0; border-bottom:1px dashed var(--line-2); flex-wrap:wrap;">
                      <div style="min-width:200px; flex:1;">
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                          <strong style="font-size:14px;">${escapeHtml(q.title)}</strong>
                          <span class="pill ${si.cls}">${si.label}</span>
                          ${viewBadge}
                        </div>
                        <div style="font-size:12px; color:var(--muted); margin-top:2px;">
                          Nº ${escapeHtml(q.number)} · enviado ${fmtDate(q.sent_at)}${q.first_viewed_at ? ' · 1ª leitura ' + fmtDateTime(q.first_viewed_at) : ''}${q.responded_at ? ' · resposta ' + fmtDate(q.responded_at) : ''}
                          · total ${fmtMoney(total)} c/ IVA
                        </div>
                        ${q.rejection_reason ? `<div style="font-size:12px; color:#9a2828; margin-top:4px; font-style:italic;">"${escapeHtml(q.rejection_reason)}"</div>` : ''}
                      </div>
                      <div style="display:flex; gap:6px;">
                        ${link ? `<button class="btn btn-icon" title="Copiar link público" onclick="copyToClipboard('${link}')">${svg('chat')}</button>` : ''}
                        <button class="btn btn-icon" title="Editar orçamento" onclick="openEditQuote(${q.id})">${svg('edit')}</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : ''}
          </div>
        `;}).join('')}
      </div>
    `}
  `;
}

async function convertProspect(id, name) {
  if (!await window.duitConfirm(`Converter "${name}" em cliente final?\n\nSerá enviado um email com password inicial e o utilizador passa a ter acesso ao portal.`)) return;
  try {
    await api(`/api/prospects/${id}/convert`, { method: 'POST' });
    toast('Prospect convertido em cliente. Email com credenciais enviado.', 'check');
    go('clients');
  } catch (err) { toast(err.message, 'cancel'); }
}

async function deleteProspect(id, name) {
  if (!await window.duitConfirm(`Apagar o prospect "${name}"?\n\nIsto remove definitivamente o utilizador e todos os orçamentos associados. Esta ação não pode ser desfeita.`)) return;
  try {
    await api(`/api/prospects/${id}`, { method: 'DELETE' });
    toast('Prospect apagado.');
    go('prospects');
  } catch (err) { toast(err.message, 'cancel'); }
}

function copyToClipboard(text) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(
      () => toast('Link copiado para a área de transferência.', 'check'),
      () => toast('Não foi possível copiar.', 'cancel')
    );
  } else {
    toast(text, 'check');
  }
}

async function viewClients(main) {
  await refreshClients();
  const list = state.clients;
  const selectedId = state.selectedClientId || (list[0] && list[0].id) || null;
  state.selectedClientId = selectedId;

  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Gestão</div>
        <h1>Clientes</h1>
        <p class="lede">Quem confia na DUIT. Toca num cliente para ver notas internas e histórico.</p>
      </div>
      <div class="page-head-actions">
        <button class="btn btn-yellow" onclick="openNewClient()">${svg('plus')} Novo cliente</button>
      </div>
    </div>

    <div class="grid" style="grid-template-columns: minmax(0, 3fr) minmax(280px, 1fr); gap:14px; align-items:start;">
      <div class="card table-card" style="overflow-x:auto;">
        ${list.length === 0 ? `<div class="empty">Sem clientes.</div>` : `
          <table class="table">
            <thead><tr><th>Cliente</th><th>Contacto</th><th>Estado</th><th>Subs</th><th>Projetos</th><th>MRR</th><th></th></tr></thead>
            <tbody>
              ${list.map(c => {
                const inactive = c.is_active === 0;
                return `
                <tr class="interactive" style="${c.id === selectedId ? 'background:var(--bg-2);' : ''}${inactive ? ' opacity:0.78;' : ''}" onclick="selectClient(${c.id})">
                  <td>
                    <div style="display:flex; gap:10px; align-items:center;">
                      <div class="avatar" style="background:${inactive ? 'var(--bg-2)' : 'var(--yellow)'}; color:var(--black); font-size:12px; width:32px; height:32px; border:1px solid var(--line);">${initials(c.name)}</div>
                      <div>
                        <div style="font-weight:700; font-size:14px; line-height:1.2;">${escapeHtml(clientAccountLabel(c))}</div>
                        ${clientContactLabel(c) ? `<div style="font-size:12px; color:var(--muted); margin-top:3px;">${escapeHtml(clientContactLabel(c))}</div>` : ''}
                        ${Number(c.subaccounts||0)>0 ? `<div style="font-size:11px;color:var(--muted);margin-top:3px">${c.subaccounts} subconta${Number(c.subaccounts)===1?'':'s'}</div>` : ''}
                      </div>
                    </div>
                  </td>
                  <td>
                    <div style="font-size:13px;">${escapeHtml(c.email)}</div>
                    <div style="font-size:12px; color:var(--muted);">${escapeHtml(c.phone || '—')}</div>
                    ${c.nif?`<div style="font-size:12px;color:var(--muted)">NIF ${escapeHtml(c.nif)}</div>`:''}
                  </td>
                  <td>
                    ${inactive
                      ? '<span class="pill warn">Inativa</span>'
                      : '<span class="pill ok">Ativa</span>'}
                  </td>
                  <td>${c.subs}</td>
                  <td>${c.projects}</td>
                  <td><strong>${fmtMoney(c.mrr)}</strong></td>
                  <td style="text-align:right; white-space:nowrap;">
                    ${inactive
                      ? `<button class="btn btn-icon" style="background:var(--yellow); color:var(--black);" title="Ativar conta e enviar credenciais" onclick="event.stopPropagation(); activateClient(${c.id}, '${escapeHtml(c.name).replace(/'/g,"\\'")}')">${svg('check')}</button>`
                      : `<button class="btn btn-icon" title="Desativar (suspender acesso)" onclick="event.stopPropagation(); deactivateClient(${c.id}, '${escapeHtml(c.name).replace(/'/g,"\\'")}')">⏸</button>`}
                    <button class="btn btn-icon" title="Gerir subcontas" onclick="event.stopPropagation(); openAdminClientTeam(${c.id})">${svg('users')}</button>
                    <button class="btn btn-icon" title="Editar" onclick="event.stopPropagation(); openEditClient(${c.id})">${svg('edit')}</button>
                    <button class="btn btn-icon" title="Apagar" onclick="event.stopPropagation(); deleteClient(${c.id}, '${escapeHtml(c.name).replace(/'/g,"\\'")}')">${svg('trash')}</button>
                  </td>
                </tr>
              `;}).join('')}
            </tbody>
          </table>
        `}
      </div>

      <div id="notes-panel" class="card">
        ${selectedId ? `<div class="empty">A carregar notas…</div>` : `<div class="empty">Seleciona um cliente para ver notas internas.</div>`}
      </div>
    </div>
  `;

  if (selectedId) await renderNotesPanel(selectedId);
}

function selectClient(id) {
  state.selectedClientId = id;
  viewClients(document.getElementById('main'));
}

async function deleteClient(id, name) {
  if (!await window.duitConfirm(`Apagar cliente "${name}"? Isto apaga também subscrições, projetos e tudo o que lhe está associado.`)) return;
  try { await api(`/api/clients/${id}`, { method: 'DELETE' }); toast('Cliente apagado.'); go('clients'); }
  catch (err) { toast(err.message, 'cancel'); }
}

async function activateClient(id, name) {
  if (!await window.duitConfirm(`Ativar a conta de "${name}"?\n\nSerá gerada uma password aleatória e enviada por email para o cliente entrar no portal.`)) return;
  try {
    await api(`/api/clients/${id}/activate`, { method: 'POST' });
    toast('Conta ativada. Email com credenciais enviado.', 'check');
    await refreshClients();
    go('clients');
  } catch (err) { toast(err.message, 'cancel'); }
}

async function deactivateClient(id, name) {
  if (!await window.duitConfirm(`Desativar a conta de "${name}"?\n\nO cliente perde acesso ao portal mas todos os dados (subscrições, projetos, histórico) ficam preservados. Pode ativar novamente mais tarde.`)) return;
  try {
    await api(`/api/clients/${id}/deactivate`, { method: 'POST' });
    toast('Conta desativada. Acesso suspenso.', 'check');
    await refreshClients();
    go('clients');
  } catch (err) { toast(err.message, 'cancel'); }
}

function openNewClient() {
  document.getElementById('modal-client-title').textContent = 'Novo cliente';
  document.getElementById('modal-client-lede').textContent = 'A conta é criada como inativa. Após associar serviços e subscrições, ative-a para enviar o email de boas-vindas com as credenciais.';
  document.getElementById('cl-id').value = '';
  document.getElementById('cl-name').value = '';
  document.getElementById('cl-company').value = '';
  document.getElementById('cl-email').value = '';
  document.getElementById('cl-phone').value = '';
  for(const field of ['nif','fiscal_name','fiscal_address','fiscal_postal_code','fiscal_city','fiscal_country','billing_email'])document.getElementById('cl-'+field.replaceAll('_','-')).value='';
  // O campo password fica escondido/ignorado em "novo cliente" — a password
  // só é gerada quando o admin ativa a conta mais tarde.
  const pwField = document.getElementById('cl-password');
  if (pwField) {
    pwField.value = '';
    pwField.removeAttribute('required');
    const fieldWrap = pwField.closest('.field');
    if (fieldWrap) fieldWrap.style.display = 'none';
  }
  document.getElementById('cl-submit').textContent = 'Criar (inativo)';
  openModal('modal-client');
}

function openEditClient(id) {
  const c = (state.clients || []).find(x => x.id === id);
  if (!c) { toast('Cliente não encontrado.', 'cancel'); return; }
  document.getElementById('modal-client-title').textContent = 'Editar cliente';
  const inactive = c.is_active === 0;
  document.getElementById('modal-client-lede').textContent = inactive
    ? `Atualizar dados de ${c.name}. A conta está inativa — pode ativá-la a partir do botão na lista.`
    : `Atualizar dados de ${c.name}. Deixe a password em branco para manter a atual.`;
  document.getElementById('cl-id').value = c.id;
  document.getElementById('cl-name').value = c.name || '';
  document.getElementById('cl-company').value = c.company || '';
  document.getElementById('cl-email').value = c.email || '';
  document.getElementById('cl-password').value = '';
  document.getElementById('cl-phone').value = c.phone || '';
  for(const field of ['nif','fiscal_name','fiscal_address','fiscal_postal_code','fiscal_city','fiscal_country','billing_email'])document.getElementById('cl-'+field.replaceAll('_','-')).value=c[field]||'';
  const pw = document.getElementById('cl-password');
  if (pw) {
    pw.removeAttribute('required');
    pw.placeholder = inactive ? 'A password é gerada ao ativar a conta' : 'Deixe em branco para manter';
    pw.disabled = inactive;
    const fieldWrap = pw.closest('.field');
    if (fieldWrap) fieldWrap.style.display = inactive ? 'none' : '';
    const pwLabel = document.getElementById('cl-password-label');
    if (pwLabel) pwLabel.textContent = 'Nova password (opcional)';
  }
  document.getElementById('cl-submit').textContent = 'Guardar alterações';
  openModal('modal-client');
}

async function renderNotesPanel(uid) {
  const panel = document.getElementById('notes-panel');
  const client = state.clients.find(c => c.id === uid);
  let notes = [];
  try { notes = await api(`/api/notes/${uid}`); } catch (e) {}

  panel.innerHTML = `
    <h3 style="margin-bottom:4px;">Notas internas</h3>
    <p style="color:var(--muted); font-size:12px; margin-bottom:14px;">Só a equipa DUIT vê. ${client ? escapeHtml(client.name) : ''}.</p>
    <form id="noteForm" style="margin-bottom:16px;">
      <div class="field">
        <textarea id="note-body" rows="2" required placeholder="Ex: Prefere reuniões às terças..."></textarea>
      </div>
      <button class="btn btn-yellow btn-sm" type="submit">${svg('plus')} Adicionar nota</button>
    </form>
    <div>
      ${notes.length === 0 ? `<div class="empty">Sem notas.</div>` : notes.map(n => `
        <div class="note">
          <div class="note-meta">${escapeHtml(n.author_name)} · ${fmtDateTime(n.created_at)}
            <button class="btn btn-icon btn-sm" style="float:right" onclick="deleteNote(${n.id})" title="Apagar">${svg('trash')}</button>
          </div>
          <div>${escapeHtml(n.body)}</div>
        </div>
      `).join('')}
    </div>
  `;
}

async function deleteNote(id) {
  if (!await window.duitConfirm('Apagar esta nota?')) return;
  try { await api(`/api/notes/${id}`, { method: 'DELETE' }); renderNotesPanel(state.selectedClientId); }
  catch (err) { toast(err.message, 'cancel'); }
}

/* =========================================================================
   SUBSCRIÇÕES
   ========================================================================= */
async function viewSubs(main) {
  const subs = await api('/api/subscriptions');
  state.subs = subs;
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Gestão</div>
        <h1>Subscrições</h1>
        <p class="lede">Todas as subscrições ativas, pausadas e canceladas. A partir daqui pode renovar, pausar ou cancelar.</p>
      </div>
      <div class="page-head-actions">
        <button class="btn btn-yellow" onclick="openNewSub()">${svg('plus')} Nova subscrição</button>
      </div>
    </div>
    <div class="card table-card">
      ${subs.length === 0 ? `<div class="empty">Sem subscrições.</div>` : `
        <table class="table">
          <thead><tr><th>Cliente</th><th>Serviço</th><th>Tipo</th><th>Renovação</th><th>Preço</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            ${subs.map(r => `
              <tr>
                <td>
                  <div style="font-weight:700;">${escapeHtml(clientAccountLabel(r))}</div>
                  ${clientContactLabel(r) ? `<div style="font-size:12px; color:var(--muted); margin-top:3px;">${escapeHtml(clientContactLabel(r))}</div>` : ''}
                </td>
                <td>
                  <div style="font-weight:500;">${escapeHtml(r.name)}</div>
                  <div style="font-size:12px; color:var(--muted);">${escapeHtml(r.detail || '')}</div>
                </td>
                <td>${typePill(r.type)}</td>
                <td>
                  ${r.renewal_date ? fmtDate(r.renewal_date) : '—'}
                  ${(r.items && r.items.length > 1) ? `<div style="font-size:11px; color:var(--muted);">${r.items.length} serviços</div>` : ''}
                </td>
                <td>
                  ${r.period === 'misto'
                    ? `<div style="font-size:13px; line-height:1.4;">
                         ${r.monthlyTotal > 0 ? `<div><strong>${fmtMoney(r.monthlyTotal)}</strong>/mês</div>` : ''}
                         ${r.yearlyTotal > 0 ? `<div><strong>${fmtMoney(r.yearlyTotal)}</strong>/ano</div>` : ''}
                       </div>`
                    : `<strong>${fmtMoney(r.price)}</strong><span style="color:var(--muted); font-size:12px;">/${r.period}</span>`}
                </td>
                <td>${statusPill(r.status)}</td>
                <td style="text-align:right; white-space:nowrap;">
                  <button class="btn btn-icon" title="Editar" onclick="openSubEdit(${r.id})">${svg('edit')}</button>
                  <button class="btn btn-icon" title="Apagar" onclick="deleteSub(${r.id})">${svg('trash')}</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `}
    </div>
  `;
}

async function ensurePlansLoaded() {
  if (!Array.isArray(state.plans) || state.plans.length === 0) {
    try { state.plans = await api('/api/plans'); }
    catch (e) { state.plans = []; }
  }
  return state.plans || [];
}

async function openNewSub() {
  await ensurePlansLoaded();
  document.getElementById('modal-sub-title').textContent = 'Nova subscrição';
  document.getElementById('s-submit').textContent = 'Criar';
  document.getElementById('s-id').value = '';
  const sel = document.getElementById('s-user');
  sel.innerHTML = state.clients.map(c => `<option value="${c.id}">${escapeHtml(clientOptionLabel(c))}</option>`).join('');
  sel.disabled = false;
  document.getElementById('s-status-wrap').style.display = 'none';
  document.getElementById('s-items').innerHTML = '';
  addSubItem();
  recomputeSubTotals();
  openModal('modal-sub');
}

async function openSubEdit(id) {
  await ensurePlansLoaded();
  let s;
  try { s = await api(`/api/subscriptions/${id}`); }
  catch (err) { toast(err.message, 'cancel'); return; }
  document.getElementById('modal-sub-title').textContent = 'Editar subscrição';
  document.getElementById('s-submit').textContent = 'Guardar';
  document.getElementById('s-id').value = s.id;
  const sel = document.getElementById('s-user');
  sel.innerHTML = state.clients.map(c => `<option value="${c.id}">${escapeHtml(clientOptionLabel(c))}</option>`).join('');
  sel.value = s.user_id;
  sel.disabled = true;
  document.getElementById('s-status-wrap').style.display = '';
  document.getElementById('s-status').value = '';  // por defeito não força nada

  document.getElementById('s-items').innerHTML = '';
  const items = Array.isArray(s.items) && s.items.length ? s.items : [{}];
  items.forEach(it => addSubItem(it));
  recomputeSubTotals();

  openModal('modal-sub');
}

function planOptionsHtml(selectedId) {
  const plans = state.plans || [];
  const catLabel = { social: 'Redes sociais', hosting: 'Alojamento', domain: 'Domínio', design: 'Design' };
  const grouped = plans.reduce((acc, p) => {
    (acc[p.category] = acc[p.category] || []).push(p);
    return acc;
  }, {});
  let html = `<option value="">— escolher serviço —</option>`;
  for (const [cat, list] of Object.entries(grouped)) {
    html += `<optgroup label="${escapeHtml(catLabel[cat] || cat)}">`;
    for (const p of list) {
      const sel = String(selectedId || '') === String(p.id) ? 'selected' : '';
      html += `<option value="${p.id}" data-price="${p.price}" data-desc="${escapeHtml(p.description || '')}" data-period="${escapeHtml(p.period || 'mês')}" ${sel}>
                 ${escapeHtml(p.name)} — ${fmtMoney(p.price)}/${escapeHtml(p.period || 'mês')}
               </option>`;
    }
    html += `</optgroup>`;
  }
  return html;
}

function addSubItem(it = {}) {
  const wrap = document.getElementById('s-items');
  const row = document.createElement('div');
  row.className = 'sub-item';
  row.style = 'padding:12px 0; border-bottom:1px solid var(--line-2); display:grid; grid-template-columns:2fr 2fr 36px; gap:8px; align-items:end;';
  const period = it.period === 'ano' ? 'ano' : 'mês';
  const renewal = it.renewal_date ? String(it.renewal_date).slice(0, 10) : '';
  const status = it.status || 'active';
  row.innerHTML = `
    <div class="field" style="margin:0;">
      <label style="font-size:11px;">Serviço</label>
      <select class="si-plan" onchange="onSubItemPlanChange(this)">${planOptionsHtml(it.plan_id)}</select>
    </div>
    <div class="field" style="margin:0;">
      <label style="font-size:11px;">Detalhe</label>
      <input class="si-detail" type="text" placeholder="(opcional)" value="${escapeHtml(it.detail || '')}">
    </div>
    <button type="button" class="btn btn-icon" title="Remover" onclick="this.parentElement.remove(); recomputeSubTotals()">${svg('trash')}</button>

    <div class="field si-period-wrap" style="margin:0;">
      <label style="font-size:11px;">Período</label>
      <select class="si-period" onchange="recomputeSubTotals()">
        <option value="mês" ${period === 'mês' ? 'selected' : ''}>mensal</option>
        <option value="ano" ${period === 'ano' ? 'selected' : ''}>anual</option>
      </select>
    </div>
    <div class="field si-renewal-wrap" style="margin:0;">
      <label style="font-size:11px;">Próxima renovação</label>
      <input class="si-renewal" type="date" value="${renewal}">
      <small class="si-social-note" style="display:none; color:var(--muted); font-size:11px; margin-top:4px;">
        Plano de redes — renova automaticamente no fim de cada mês.
      </small>
    </div>
    <div></div>

    <div class="field" style="margin:0;">
      <label style="font-size:11px;">Preço base (€)</label>
      <input class="si-default" type="number" step="0.01" readonly value="${Number(it.default_price || 0).toFixed(2)}" style="background:var(--bg-2); color:var(--muted);">
    </div>
    <div class="field" style="margin:0;">
      <label style="font-size:11px;">Desconto (€)</label>
      <input class="si-discount" type="number" step="0.01" min="0" placeholder="0,00" value="${it.discount ? Number(it.discount).toFixed(2) : ''}" oninput="recomputeSubTotals()">
    </div>
    <div></div>

    <div class="field" style="margin:0; grid-column:1 / 3;">
      <label style="font-size:11px;">Estado deste serviço</label>
      <select class="si-status" onchange="recomputeSubTotals()">
        <option value="active"    ${status === 'active' ? 'selected' : ''}>Ativo</option>
        <option value="pending"   ${status === 'pending' ? 'selected' : ''}>Pendente</option>
        <option value="paused"    ${status === 'paused' ? 'selected' : ''}>Em pausa</option>
        <option value="cancelled" ${status === 'cancelled' ? 'selected' : ''}>Cancelado</option>
        <option value="expired"   ${status === 'expired' ? 'selected' : ''}>Expirado</option>
      </select>
    </div>
    <div></div>

    <div style="grid-column:1 / -1; display:flex; justify-content:flex-end; align-items:center; gap:8px;">
      <span style="color:var(--muted); font-size:12px;">Preço final desta linha:</span>
      <strong class="si-final" style="font-family:'Clash Display'; font-size:15px;">${fmtMoney(it.price ?? it.default_price ?? 0)}</strong>
      <span class="si-period-label" style="color:var(--muted); font-size:12px;">/ ${period}</span>
    </div>
  `;
  wrap.appendChild(row);
  // Se o item já vem com plan_id (edição), aplica imediatamente a lógica de plano
  // social (esconder/forçar campos consoante a categoria).
  const sel = row.querySelector('.si-plan');
  if (sel && sel.value) onSubItemPlanChange(sel);
}

function onSubItemPlanChange(selectEl) {
  const opt = selectEl.options[selectEl.selectedIndex];
  const row = selectEl.closest('.sub-item');
  const price = Number(opt?.dataset?.price || 0);
  const desc = opt?.dataset?.desc || '';
  const planPeriod = opt?.dataset?.period || 'mês';
  // O optgroup pai indica a categoria (Redes sociais / Alojamento / etc.)
  const optgroupLabel = (opt?.parentElement?.label || '').toLowerCase();
  const isSocial = optgroupLabel.includes('redes sociais');
  row.querySelector('.si-default').value = price.toFixed(2);
  const detailEl = row.querySelector('.si-detail');
  if (!detailEl.value.trim()) detailEl.value = desc;
  // Pré-seleciona o período do plano
  const periodEl = row.querySelector('.si-period');
  const renewalEl = row.querySelector('.si-renewal');
  const periodWrap = row.querySelector('.si-period-wrap');
  const note = row.querySelector('.si-social-note');
  if (isSocial) {
    if (periodEl) {
      periodEl.value = 'mês';
      // Mantém a célula no grid mas desativa o controlo (visual claro de que é fixo)
      periodEl.disabled = true;
      periodEl.title = 'Plano de redes — mensal automático';
      periodEl.style.background = 'var(--bg-2)';
      periodEl.style.color = 'var(--muted)';
    }
    if (note) note.style.display = '';
    if (renewalEl) {
      renewalEl.disabled = true;
      renewalEl.title = 'Calculada automaticamente — fim de cada mês.';
      renewalEl.style.background = 'var(--bg-2)';
      renewalEl.style.color = 'var(--muted)';
      // Mantém a data já guardada se for futura; senão põe o fim deste mês.
      const today = new Date().toISOString().slice(0,10);
      if (!renewalEl.value || renewalEl.value < today) {
        renewalEl.value = lastDayOfMonthClient();
      }
    }
  } else {
    if (periodEl) {
      periodEl.value = planPeriod === 'ano' ? 'ano' : 'mês';
      periodEl.disabled = false;
      periodEl.title = '';
      periodEl.style.background = '';
      periodEl.style.color = '';
    }
    if (note) note.style.display = 'none';
    if (renewalEl) {
      renewalEl.disabled = false;
      renewalEl.title = '';
      renewalEl.style.background = '';
      renewalEl.style.color = '';
    }
  }
  recomputeSubTotals();
}

function lastDayOfMonthClient(date = new Date()) {
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${last.getFullYear()}-${pad(last.getMonth()+1)}-${pad(last.getDate())}`;
}

function recomputeSubTotals() {
  const rows = document.querySelectorAll('#s-items .sub-item');
  let monthly = 0, yearly = 0, total = 0;
  rows.forEach(row => {
    const def = parseFloat(row.querySelector('.si-default').value) || 0;
    const discRaw = row.querySelector('.si-discount').value;
    const disc = discRaw === '' ? 0 : Math.max(0, parseFloat(discRaw) || 0);
    const final = Math.max(0, +(def - disc).toFixed(2));
    const period = row.querySelector('.si-period').value === 'ano' ? 'ano' : 'mês';
    const statusEl = row.querySelector('.si-status');
    const status = statusEl ? statusEl.value : 'active';
    row.querySelector('.si-final').textContent = fmtMoney(final);
    const periodLabel = row.querySelector('.si-period-label');
    if (periodLabel) periodLabel.textContent = '/ ' + period;
    // Visualmente, atenuar serviços cancelados/expirados/pausados
    if (status === 'cancelled' || status === 'expired') {
      row.style.opacity = '0.55';
    } else if (status === 'paused') {
      row.style.opacity = '0.8';
    } else {
      row.style.opacity = '1';
    }
    // Totais só contam serviços ativos/pendentes
    if (status === 'active' || status === 'pending') {
      total += final;
      if (period === 'ano') yearly += final; else monthly += final;
    }
  });
  const elTotal = document.getElementById('s-total');
  const elM = document.getElementById('s-total-monthly');
  const elY = document.getElementById('s-total-yearly');
  const rowM = document.getElementById('s-total-monthly-row');
  const rowY = document.getElementById('s-total-yearly-row');
  if (elTotal) elTotal.textContent = fmtMoney(total);
  if (elM) elM.textContent = fmtMoney(monthly);
  if (elY) elY.textContent = fmtMoney(yearly);
  if (rowM) rowM.style.display = monthly > 0 ? '' : 'none';
  if (rowY) rowY.style.display = yearly > 0 ? '' : 'none';
}

async function deleteSub(id) {
  if (!await window.duitConfirm('Apagar esta subscrição?')) return;
  try { await api(`/api/subscriptions/${id}`, { method: 'DELETE' }); toast('Subscrição apagada.'); go('subs'); }
  catch (err) { toast(err.message, 'cancel'); }
}

/* =========================================================================
   PLANOS
   ========================================================================= */
async function viewPlans(main) {
  const plans = await api('/api/plans');
  state.plans = plans;
  const catLabel = { social: 'Redes sociais', hosting: 'Alojamento', domain: 'Domínio', design: 'Design' };

  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Templates de oferta</div>
        <h1>Serviços</h1>
        <p class="lede">Os serviços-base que a DUIT oferece. Ao criar uma subscrição, pode puxar destes templates e aplicar desconto se necessário.</p>
      </div>
      <div class="page-head-actions">
        <button class="btn btn-yellow" onclick="openNewPlan()">${svg('plus')} Novo serviço</button>
      </div>
    </div>
    <div class="card table-card">
      ${plans.length === 0 ? `<div class="empty">Sem serviços.</div>` : `
        <table class="table">
          <thead><tr><th>Serviço</th><th>Categoria</th><th>Preço</th><th>Funcionalidades</th><th>Destaque</th><th></th></tr></thead>
          <tbody>
            ${plans.map(p => `
              <tr>
                <td>
                  <div style="font-weight:500;">${escapeHtml(p.name)}</div>
                  <div style="font-size:12px; color:var(--muted);">${escapeHtml(p.description || '—')}</div>
                </td>
                <td>${typePill(p.category)}</td>
                <td><strong>${fmtMoney(p.price)}</strong><span style="color:var(--muted); font-size:12px;">/${p.period || 'mês'}</span></td>
                <td style="font-size:12px; color:var(--muted);">${(p.features || []).length} itens</td>
                <td>${p.is_featured ? `<span class="pill warn">Popular</span>` : `<span class="pill muted">—</span>`}</td>
                <td style="text-align:right; white-space:nowrap;">
                  <button class="btn btn-icon" title="Editar" onclick="openEditPlan(${p.id})">${svg('edit')}</button>
                  <button class="btn btn-icon" title="Apagar" onclick="deletePlan(${p.id})">${svg('trash')}</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `}
    </div>
  `;
}

async function deletePlan(id) {
  if (!await window.duitConfirm('Apagar este plano?')) return;
  try { await api(`/api/plans/${id}`, { method: 'DELETE' }); toast('Plano apagado.'); go('plans'); }
  catch (err) { toast(err.message, 'cancel'); }
}

function openNewPlan() {
  document.getElementById('modal-plan-title').textContent = 'Novo plano';
  document.getElementById('pl-submit').textContent = 'Criar';
  document.getElementById('pl-id').value = '';
  document.getElementById('pl-cat').value = 'social';
  document.getElementById('pl-period').value = 'mês';
  document.getElementById('pl-name').value = '';
  document.getElementById('pl-desc').value = '';
  document.getElementById('pl-price').value = 0;
  document.getElementById('pl-feats').value = '';
  document.getElementById('pl-featured').checked = false;
  openModal('modal-plan');
}

function openEditPlan(id) {
  const p = (state.plans || []).find(x => x.id === id);
  if (!p) { toast('Plano não encontrado.', 'cancel'); return; }
  document.getElementById('modal-plan-title').textContent = 'Editar plano';
  document.getElementById('pl-submit').textContent = 'Guardar';
  document.getElementById('pl-id').value = p.id;
  document.getElementById('pl-cat').value = p.category;
  document.getElementById('pl-period').value = p.period || 'mês';
  document.getElementById('pl-name').value = p.name || '';
  document.getElementById('pl-desc').value = p.description || '';
  document.getElementById('pl-price').value = p.price || 0;
  document.getElementById('pl-feats').value = (p.features || []).join('\n');
  document.getElementById('pl-featured').checked = !!p.is_featured;
  openModal('modal-plan');
}

/* =========================================================================
   PROJETOS
   ========================================================================= */
async function viewProjects(main) {
  const rows = await api('/api/projects');
  state.projects = rows;
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Operações</div>
        <h1>Projetos</h1>
        <p class="lede">Pipeline da DUIT. Ao mudar uma fase, o cliente recebe um email automático.</p>
      </div>
      <div class="page-head-actions">
        <button class="btn btn-yellow" onclick="openNewProject()">${svg('plus')} Novo projeto</button>
      </div>
    </div>
    <div class="card table-card">
      ${rows.length === 0 ? `<div class="empty">Sem projetos.</div>` : rows.map(p => adminProjectRow(p)).join('')}
    </div>
  `;
}

// Helper partilhado para desenhar a barra de etapas de um projeto.
// O fluxo normal são 5 etapas. Quando concluído, todas verdes. Quando cancelado, todas vermelhas.
function renderProjectStages(stage) {
  const order = ['new','analysis','production','final_review','done'];
  const isCancelled = stage === 'cancelled';
  const isDone = stage === 'done';
  const idx = order.indexOf(stage);
  const stages = order.map((k, i) => {
    let cls = '';
    if (isCancelled)  cls = 'cancelled';
    else if (isDone)  cls = 'complete';
    else if (i < idx) cls = 'done';
    else if (i === idx) cls = 'current';
    return `<div class="stage ${cls}"></div>`;
  }).join('');
  const labels = order.map((k, i) => {
    const isCurrent = !isCancelled && (isDone ? k === 'done' : i === idx);
    return `<span class="${isCurrent ? 'cur' : ''}">${stageLabel(k)}</span>`;
  }).join('') + (isCancelled ? `<span class="cur" style="color:#9a2828;">${stageLabel('cancelled')}</span>` : '');
  return { stages, labels };
}

function adminProjectRow(p) {
  const { stages, labels } = renderProjectStages(p.stage);
  const unread = Number(p.unread_notes) || 0;
  return `
    <div class="project-row ${unread > 0 ? 'has-unread' : ''}">
      <div style="min-width:220px; max-width:280px;">
        <div class="project-title" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span>${escapeHtml(p.name)}</span>
          ${unread > 0 ? `<span class="badge-alert" title="${unread} nota(s) novas de cliente por ler">${unread}</span>` : ''}
        </div>
        <div class="project-meta">${escapeHtml(clientAccountLabel(p))}${clientContactLabel(p) ? ' · ' + escapeHtml(clientContactLabel(p)) : ''} · ${p.deadline ? 'Entrega ' + fmtDate(p.deadline) : 'sem data'}</div>
      </div>
      <div style="flex:1; min-width:220px;">
        <div class="project-stages">${stages}</div>
        <div class="stage-labels">${labels}</div>
      </div>
      <div style="display:flex; gap:4px;">
        <button class="btn btn-ghost btn-sm" onclick="openProjectEdit(${p.id})">${svg('edit')} Editar</button>
        <button class="btn btn-icon" title="Apagar" onclick="deleteProject(${p.id})">${svg('trash')}</button>
      </div>
    </div>
  `;
}

function openNewProject() {
  const sel = document.getElementById('pr-user');
  sel.innerHTML = state.clients.map(c => `<option value="${c.id}">${escapeHtml(clientOptionLabel(c))}</option>`).join('');
  sel.disabled = false;
  document.getElementById('pr-modal-title').textContent = 'Novo projeto';
  document.getElementById('pr-submit').textContent = 'Criar';
  document.getElementById('pr-id').value = '';
  document.getElementById('pr-name').value = '';
  document.getElementById('pr-desc').value = '';
  document.getElementById('pr-deadline').value = '';
  document.getElementById('pr-stage').value = 'new';
  document.getElementById('pr-msg').value = '';
  document.getElementById('pr-client-wrap').style.display = '';
  const tw = document.getElementById('pr-thread-wrap');
  if (tw) tw.style.display = 'none';
  openModal('modal-project');
}

function openProjectEdit(id) {
  const p = (state.projects || []).find(x => x.id === id);
  if (!p) { toast('Projeto não encontrado.', 'cancel'); return; }
  const sel = document.getElementById('pr-user');
  sel.innerHTML = state.clients.map(c => `<option value="${c.id}">${escapeHtml(clientOptionLabel(c))}</option>`).join('');
  sel.value = p.user_id;
  sel.disabled = true;
  document.getElementById('pr-modal-title').textContent = 'Editar projeto';
  document.getElementById('pr-submit').textContent = 'Guardar';
  document.getElementById('pr-id').value = p.id;
  document.getElementById('pr-name').value = p.name || '';
  document.getElementById('pr-desc').value = p.description || '';
  document.getElementById('pr-deadline').value = p.deadline ? String(p.deadline).slice(0,10) : '';
  document.getElementById('pr-stage').value = p.stage || 'new';
  document.getElementById('pr-msg').value = '';
  document.getElementById('pr-client-wrap').style.display = '';
  const tw = document.getElementById('pr-thread-wrap');
  if (tw) tw.style.display = '';
  loadProjectThread(id);
  openModal('modal-project');
}

async function loadProjectThread(id) {
  const box = document.getElementById('pr-thread');
  if (!box) return;
  box.innerHTML = `<div class="empty" style="padding:14px 0;">A carregar notas…</div>`;
  try {
    const msgs = await api(`/api/projects/${id}/messages`);
    if (!msgs.length) {
      box.innerHTML = `<div class="empty" style="padding:14px 0;">Ainda não existem notas neste projeto.</div>`;
      return;
    }
    // Garante o estilo .thread no contentor
    if (!box.classList.contains('thread')) box.classList.add('thread');
    box.innerHTML = msgs.map((m, i) => {
      const prev = msgs[i - 1];
      const sameSender = prev && prev.author_id === m.author_id
        && (new Date(m.created_at) - new Date(prev.created_at)) < 5 * 60 * 1000;
      const mine = m.author_role === 'admin';
      const authorLabel = `${escapeHtml(m.author_name)}${m.author_role === 'admin' ? ' · DUIT' : ' · Cliente'} · ${fmtDateTime(m.created_at)}`;
      return `
        <div class="bubble ${mine ? 'mine' : ''}">
          ${sameSender ? '' : `<div class="author">${authorLabel}</div>`}
          <div>${escapeHtml(m.body).replace(/\n/g,'<br>')}</div>
        </div>`;
    }).join('');
    box.scrollTop = box.scrollHeight;
  } catch (err) {
    box.innerHTML = `<div class="empty" style="padding:14px 0;">Não foi possível carregar as notas.</div>`;
  }
}

async function deleteProject(id) {
  if (!await window.duitConfirm('Apagar este projeto?')) return;
  try { await api(`/api/projects/${id}`, { method: 'DELETE' }); toast('Projeto apagado.'); go('projects'); }
  catch (err) { toast(err.message, 'cancel'); }
}

/* Duit Media integrado na agenda: abre o editor no próprio portal.
   O iframe mantém o OAuth da Meta na mesma origem e só abre em clique real.
   Ao fechar, a vista do calendário recarrega os dados atuais. */
function openDuitMediaCalendar(opts = {}) {
  document.getElementById('duit-media-calendar-modal')?.remove();
  const url = new URL('/social-stories.html', window.location.origin);
  url.searchParams.set('embed', 'calendar');
  url.searchParams.set('mode', 'compose');
  if (opts.kind) url.searchParams.set('kind', String(opts.kind));
  if (opts.date && /^\d{4}-\d{2}-\d{2}$/.test(String(opts.date)))
    url.searchParams.set('date', String(opts.date));
  if (opts.client && /^\d+$/.test(String(opts.client)))
    url.searchParams.set('client', String(opts.client));
  if (Number.isSafeInteger(Number(opts.publication)) && Number(opts.publication) > 0)
    url.searchParams.set('publication', String(opts.publication));
  if (Number.isSafeInteger(Number(opts.story)) && Number(opts.story) > 0){
    url.searchParams.set('story', String(opts.story));
    url.searchParams.set('kind', 'story');
  }
  const overlay = document.createElement('div');
  overlay.id = 'duit-media-calendar-modal';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:10000;background:#111c;display:flex;align-items:center;justify-content:center;padding:20px';
  overlay.innerHTML = `<div role="dialog" aria-modal="true" aria-label="Duit Media" style="background:#f3f4f5;border-radius:18px;width:min(1300px,100%);height:min(92vh,100%);overflow:hidden;display:flex;flex-direction:column;box-shadow:0 25px 100px #0005">
    <div style="height:53px;background:#151515;color:#fff;display:flex;justify-content:space-between;align-items:center;padding:0 16px;gap:15px">
      <strong style="font-size:13px;font-weight:800">CALENDÁRIO <span style="color:#ffd200">·</span> ${opts.publication || opts.story ? 'Editar conteúdo' : 'Criar conteúdo'}</strong>
      <button type="button" id="duit-media-calendar-close" style="background:#ffd200;border:0;color:#111;font-weight:800;border-radius:8px;padding:8px 14px;cursor:pointer">Fechar ✕</button>
    </div>
    <iframe title="Editor Duit Media" src="${url.pathname + url.search}" style="border:0;width:100%;flex:1;min-height:0" allow="clipboard-write"></iframe>
  </div>`;
  const close = () => { overlay.remove(); if (state.view === 'calendar') go('calendar'); };
  // O editor informa o painel apenas após o servidor confirmar a gravação.
  // Validar origem, iframe emissor e identificador do trabalho.
  const onSaved = event => {
    if(event.origin !== window.location.origin ||
       event.source !== overlay.querySelector('iframe')?.contentWindow ||
       !((event.data?.type === 'duit-media-publication-saved' &&
          Number.isSafeInteger(event.data.jobId) && event.data.jobId > 0) ||
         (event.data?.type === 'duit-media-story-saved' &&
          Number.isSafeInteger(event.data.storyId) && event.data.storyId > 0))) return;
    window.removeEventListener('message',onSaved);
    close();
    toast(event.data.type === 'duit-media-story-saved'
      ? 'Story agendada e visível no calendário.'
      : 'Publicação guardada no calendário.','check');
  };
  window.addEventListener('message',onSaved);
  const closeAndDetach = () => {window.removeEventListener('message',onSaved);close();};
  overlay.querySelector('#duit-media-calendar-close').addEventListener('click', closeAndDetach);
  overlay.addEventListener('click', ev => { if (ev.target === overlay) closeAndDetach(); });
  document.body.appendChild(overlay);
  if(opts.handoff){
    const iframe=overlay.querySelector('iframe');
    iframe.addEventListener('load',()=>{
      iframe.contentWindow?.postMessage({
        type:'duit-media-editorial-handoff',
        caption:String(opts.handoff.caption||''),
        inspiration:String(opts.handoff.inspiration||''),
        story:String(opts.handoff.story||''),
        sourceId:Number(opts.handoff.sourceId)||null,
        clientId:Number(opts.client)||null,
      },window.location.origin);
    },{once:true});
  }
  overlay.querySelector('#duit-media-calendar-close').focus();
}
window.openDuitMediaCalendar = openDuitMediaCalendar;

/* Gestão de ligações Meta dentro do painel, preservando o menu do portal. */
async function viewDuitMedia(main) {
  main.innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">GESTÃO DE REDES SOCIAIS</div><h1>Duit Media</h1>
      <p class="lede">Ligue e verifique as contas Facebook e Instagram de cada cliente. Crie os conteúdos no Calendário.</p></div>
      <div class="page-head-actions" style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-yellow btn-sm" onclick="go('duit-media-stories')">${svg('bell')} Stories no Android</button>
        <button class="btn btn-ghost btn-sm" onclick="go('calendar')">${svg('cal')} Abrir calendário</button>
      </div>
    </div>
    <iframe title="Contas ligadas Duit Media" src="/social-stories.html?mode=accounts&embed=admin"
      style="display:block;width:100%;height:580px;min-height:450px;border:0;background:transparent;border-radius:16px"
      loading="eager"></iframe>`;
}

/* Stories dentro do portal (menu lateral permanece visível).
   O modo standalone continua disponível para abertura direta em Android,
   onde as APIs Web Push e partilha exigem contexto de topo. */
async function viewDuitMediaStories(main) {
  main.innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">GESTÃO DE REDES SOCIAIS / DUIT MEDIA</div><h1>Stories no Android</h1>
      <p class="lede">Consulte os Stories preparados e as notificações. Para ativar alertas ou partilhar no Android, abra a vista no telemóvel.</p></div>
      <div class="page-head-actions" style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-ghost btn-sm" onclick="go('duit-media')">Contas ligadas</button>
        <button class="btn btn-ghost btn-sm" onclick="go('calendar')">Calendário</button>
        <a class="btn btn-yellow btn-sm" href="/social-stories.html?mode=stories&standalone=1" target="_blank" rel="noopener">Abrir no Android ↗</a>
      </div>
    </div>
    <iframe title="Stories Duit Media" src="/social-stories.html?mode=stories&embed=admin"
      allow="web-share"
      style="display:block;width:100%;height:780px;min-height:550px;border:0;background:transparent;border-radius:16px"
      loading="eager"></iframe>`;
}

/* =========================================================================
   CALENDÁRIO (editor completo)
   ========================================================================= */
async function viewCalendar(main) {
  if (!state.calDay) state.calDay = todayISO();
  const mode = state.calMode;
  // Calendário exclusivo dos clientes com subscrição ATIVA de gestão social.
  const socialClientIds = new Set(state.clients.filter(c =>
    Number(c.social_subs || 0) > 0 && !c.is_prospect && !c.parent_user_id
  ).map(c => Number(c.id)));
  if (state.calClientFilter !== 'all' && !socialClientIds.has(Number(state.calClientFilter))) {
    state.calClientFilter = 'all';
  }
  const filter = state.calClientFilter;
  // Mostrar Stories juntamente com os posts, sem alterar os fluxos antigos.
  const storyRows = await api('/api/duit-social/stories').catch(() => []);
  const calendarStories = storyRows.filter(s => socialClientIds.has(Number(s.client_id)) && (filter === 'all' || String(s.client_id) === String(filter)))
    .map(s => ({ ...s, calendarDay: new Date(s.scheduled_at)
      .toLocaleDateString('sv-SE', { timeZone:'Europe/Lisbon' }) }));
  // Trabalhos do publicador Meta aparecem no mesmo calendário, distintos
  // dos posts editoriais antigos. Só ligamos os conteúdos realmente criados.
  const windowStart = mode === 'month' ? state.calMonth + '-01' : state.calDay;
  const windowEnd = mode === 'month'
    ? (() => { const [y,m]=state.calMonth.split('-').map(Number);
        return y+'-'+String(m).padStart(2,'0')+'-'+String(new Date(y,m,0).getDate()).padStart(2,'0'); })()
    : addDaysISO(state.calDay,1);
  const metaQuery = new URLSearchParams({start:windowStart,end:windowEnd});
  if(filter!=='all')metaQuery.set('client_id',String(filter));
  const metaJobs = await api('/api/duit-social/publisher/calendar?'+metaQuery.toString()).catch(()=>[]);
  const calendarMetaJobs = metaJobs.filter(j=>socialClientIds.has(Number(j.client_id))).map(j=>({
    ...j,calendarDay:new Date(j.scheduled_at).toLocaleDateString('sv-SE',{timeZone:'Europe/Lisbon'})
  }));
  // Editorial e Meta são DOIS cartões independentes, mesmo se ligados
  // por source_post_id. Nunca mudar a cor ou estado do cartão editorial.
  const displayEditorialStatus = p => p.status;
  const metaStatusColors = {
    draft:      { background:'#F2F0F7', border:'#DDD6EB', text:'#463761', icon:'◌', label:'Rascunho' },
    scheduled:  { background:'#FFF5D6', border:'#F0D88A', text:'#775600', icon:'◷', label:'Agendado' },
    processing: { background:'#E7F2FF', border:'#B5D7FF', text:'#185A92', icon:'◌', label:'A publicar' },
    review:     { background:'#FFF0E7', border:'#F4C6A8', text:'#9D3D1B', icon:'!', label:'Rever' },
    published:  { background:'#E8F7E8', border:'#B7E4B8', text:'#1F6B2A', icon:'✓', label:'Publicado' },
    failed:     { background:'#FFE9E9', border:'#F3B7B7', text:'#A21D27', icon:'!', label:'Falhou' },
    cancelled:  { background:'#F1F1F1', border:'#D5D5D5', text:'#666666', icon:'–', label:'Cancelado' }
  };
  // Mostrar a hora real de agendamento em Portugal, incluindo mudanças de hora.
  const calendarTime = item => {
    if (!item.scheduled_at || item.status === 'draft') return '';
    const date = new Date(item.scheduled_at);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('pt-PT', {
      timeZone:'Europe/Lisbon', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
    }).format(date);
  };
  const metaMini = j => {
    const status = metaStatusColors[j.status] || metaStatusColors.draft;
    const channels = Array.isArray(j.networks) ? j.networks : [];
    const channelLabel = channels.map(network => ({
      instagram:'Instagram',facebook:'Facebook',threads:'Threads'
    }[network] || network)).join(' + ') || 'Rede por definir';
    const typeLabel = j.kind==='reel'?'Reel':j.kind==='carousel'?'Carrossel':'Post';
    const clientLabel = j.client_company||j.client_name||'Cliente';
    const time = calendarTime(j);
    const timeLabel = time ? time+' · ' : '';
    return `<a href="#" onclick="event.preventDefault();event.stopPropagation();openDuitMediaCalendar({publication:${j.id}})" class="cal-post"
      style="display:block;text-decoration:none;background:${status.background};color:${status.text};border:1px solid ${status.border};border-radius:8px;padding:7px;margin-top:5px;"
      title="${escapeHtml(timeLabel+typeLabel+' · '+clientLabel+' · '+channelLabel+' · '+status.label)}">
      <span aria-hidden="true" style="font-weight:800;margin-right:3px">${status.icon}</span>
      ${time ? `<strong style="font-variant-numeric:tabular-nums">${time}</strong> · ` : ''}${escapeHtml(typeLabel)} · ${escapeHtml(clientLabel)} · ${escapeHtml(channelLabel)} · ${status.label}
      ${j.kind==='reel'?' · Story: '+escapeHtml(!(channels||[]).includes('instagram')?'Sem Instagram':
        !j.auto_story?'Não ativada':
        j.auto_story_status==='published'?'Publicada':
        j.auto_story_status==='review'?'Rever':
        j.auto_story_status==='processing'?'A publicar':
        j.status==='published'?'Não iniciada':'Pendente'):''}
    </a>`;
  };
  const storyMini = s => {
    const published = s.status === 'published';
    const bg = published ? '#E8F7E8' : '#fff3b5';
    const border = published ? '#B7E4B8' : '#F0D88A';
    const color = published ? '#1F6B2A' : '#1b1b1b';
    const label = published ? 'Publicado' : s.status === 'scheduled' ? 'Agendado' : s.status === 'ready' ? 'Pronto' : 'Rascunho';
    const time = calendarTime(s);
    return `<a href="#" onclick="event.preventDefault();event.stopPropagation();openDuitMediaCalendar({story:${s.id}})" class="cal-post"
      style="display:block;text-decoration:none;background:${bg};color:${color};border:1px solid ${border};border-radius:8px;padding:7px;margin-top:5px;"
      title="${time ? time+' · ' : ''}Story ${escapeHtml(s.client_company||s.client_name)} · ${label}">
      ${published ? '✓' : '◉'} ${time ? `<strong style="font-variant-numeric:tabular-nums">${time}</strong> · ` : ''}Story · ${escapeHtml(s.client_company||s.client_name)} · ${label}
    </a>`;
  };

  const pageHead = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Operações sociais</div>
        <h1>Calendário</h1>
        <p class="lede">${mode === 'month'
          ? 'Vista mensal — clica num dia para criar um post, clica num post para editar.'
          : 'Vista diária — pica os posts como vais fazendo. Mostra também o dia seguinte.'}</p>
      </div>
      <div class="page-head-actions" style="display:flex; gap:6px; align-items:center;">
        <div class="seg">
          <button class="seg-btn ${mode === 'month' ? 'active' : ''}" onclick="setCalMode('month')">Mês</button>
          <button class="seg-btn ${mode === 'day'   ? 'active' : ''}" onclick="setCalMode('day')">Dia</button>
        </div>
        ${mode === 'month' ? `
          <button class="btn btn-ghost btn-sm" onclick="shiftAdminMonth(-1)">←</button>
          <strong style="font-family:'Clash Display'; font-size:18px; min-width:180px; text-align:center;">${monthLabel(state.calMonth)}</strong>
          <button class="btn btn-ghost btn-sm" onclick="shiftAdminMonth(1)">→</button>
        ` : `
          <button class="btn btn-ghost btn-sm" onclick="shiftCalDay(-1)">←</button>
          <strong style="font-family:'Clash Display'; font-size:18px; min-width:180px; text-align:center;">${fmtDate(state.calDay, true)}</strong>
          <button class="btn btn-ghost btn-sm" onclick="shiftCalDay(1)">→</button>
          <button class="btn btn-ghost btn-sm" onclick="goToCalToday()">Hoje</button>
        `}
      </div>
    </div>

    <div class="cal-toolbar">
      <div class="cal-filters">
        <button class="cal-filter ${filter === 'all' ? 'active' : ''}" onclick="setCalFilter('all')">Todos</button>
        ${state.clients.filter(c => socialClientIds.has(Number(c.id))).map(c => `
          <button class="cal-filter ${filter == c.id ? 'active' : ''}" onclick="setCalFilter(${c.id})">
            ${escapeHtml(c.company || c.name)}
          </button>
        `).join('')}
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <button class="btn btn-yellow btn-sm" onclick="openNewPostForDate('${mode === 'day' ? state.calDay : ''}')">${svg('plus')} Novo post</button>
        <button class="btn btn-ghost btn-sm" onclick="openDuitMediaCalendar({date:'${mode === 'day' ? state.calDay : ''}',client:'${filter === 'all' ? '' : filter}'})">Criar conteúdo Meta / Story</button>
        <a class="btn btn-ghost btn-sm" href="/social-stories.html?mode=accounts">Gerir contas Meta</a>
        ${filter !== 'all'
          ? `<button class="btn btn-ghost btn-sm" onclick="openGenPosts()">${svg('cal')} Gerar posts do mês</button>`
          : ''}
        ${filter !== 'all'
          ? `<button class="btn btn-ghost btn-sm" onclick="openCalendarSheetLink()">Google Sheet ↗</button>`
          : ''}
        ${filter !== 'all'
          ? `<button class="btn btn-ghost btn-sm" onclick="openClearClient()">${svg('trash')} Apagar mês deste cliente</button>`
          : ''}
      </div>
    </div>
  `;

  if (mode === 'month') {
    const month = state.calMonth;
    const qs = new URLSearchParams({ month });
    if (filter !== 'all') qs.set('user_id', filter);
    const posts = (await api(`/api/social-posts?${qs.toString()}`)).filter(p => socialClientIds.has(Number(p.user_id)));
    state.calPostsCache = posts;
    const days = daysOfMonth(month);
    const first = dayOfWeekISO(month, 1);
    const [y, m] = month.split('-').map(Number);

    const cells = [];
    for (let i = 0; i < first; i++) cells.push(`<div class="cal-day other"></div>`);
    for (let d = 1; d <= days; d++) {
      const dateStr = `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      const dayPosts = posts.filter(p => p.date === dateStr);
      const isToday = dateStr === todayISO();
      cells.push(`
        <div class="cal-day ${isToday ? 'today' : ''}" onclick="openNewPostForDate('${dateStr}')">
          <div class="date">${d}</div>
          ${dayPosts.map(p => {
            const label = p.client_company || p.client_name || '';
            return `
            <div class="cal-post ${displayEditorialStatus(p)}"
                 title="${escapeHtml(label + ' · ' + p.text + ' · ' + displayEditorialStatus(p))}"
                 onclick="event.stopPropagation(); openEditPost(${p.id})">
              <span style="font-weight:600">${escapeHtml(label)}</span>
              <span style="opacity:.75">·</span>
              ${escapeHtml(p.text.slice(0, 18))}${p.text.length > 18 ? '…' : ''}
            </div>
          `;}).join('')}
          ${calendarStories.filter(s => s.calendarDay === dateStr).map(storyMini).join('')}
          ${calendarMetaJobs.filter(j => j.calendarDay === dateStr).map(metaMini).join('')}
        </div>
      `);
    }

    main.innerHTML = `
      ${pageHead}
      <div class="cal">
        <div class="cal-grid">
          ${['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map(d => `<div class="cal-dow">${d}</div>`).join('')}
          ${cells.join('')}
        </div>
      </div>
    `;
    return;
  }

  // DAILY MODE — fetch current month & next month if needed so hoje + amanhã covered
  const today = state.calDay;
  const tomorrow = addDaysISO(today, 1);
  const months = new Set([today.slice(0,7), tomorrow.slice(0,7)]);
  const all = [];
  for (const mo of months) {
    const qs = new URLSearchParams({ month: mo });
    if (filter !== 'all') qs.set('user_id', filter);
    const rows = await api(`/api/social-posts?${qs.toString()}`);
    all.push(...rows.filter(p => socialClientIds.has(Number(p.user_id))));
  }
  state.calPostsCache = all;
  // Vista diária funciona como to-do: só mostra os rascunhos pendentes.
  // Quando o admin avança o estado (Agendar / Publicado / Cancelar), o post sai daqui.
  const todayPosts    = all.filter(p => p.date === today    && p.status === 'draft').sort(sortByStatusThenNet);
  const tomorrowPosts = all.filter(p => p.date === tomorrow && p.status === 'draft').sort(sortByStatusThenNet);
  // Total real de posts agendados para cada dia (todos os estados) — usado para
  // distinguir "dia sem trabalho marcado" de "tudo feito".
  const todayTotal    = all.filter(p => p.date === today).length;
  const tomorrowTotal = all.filter(p => p.date === tomorrow).length;

  // A Meta e o editorial aparecem separadamente, inclusive quando
  // representam o mesmo conteúdo preparado na DUIT Media.
  const extrasForDay = dateStr => ({
    stories:calendarStories.filter(item=>item.calendarDay===dateStr),
    meta:calendarMetaJobs.filter(item=>item.calendarDay===dateStr)
  });
  main.innerHTML = `
    ${pageHead}
    <div class="grid" style="gap:18px;align-items:start">
      ${dayBlock('Hoje',today,todayPosts,todayTotal,extrasForDay(today),metaMini,storyMini)}
      ${dayBlock('Amanhã',tomorrow,tomorrowPosts,tomorrowTotal,extrasForDay(tomorrow),metaMini,storyMini)}
    </div>
  `;
}

function dayBlock(title, dateStr, drafts, totalForDay, extras={meta:[],stories:[]}, metaMini=()=>'', storyMini=()=>'',
  metaForPost=()=>'' ) {
  // Manter a mensagem de conclusão já existente quando todo o trabalho
  // do dia está tratado, incluindo as Stories e as publicações Meta.
  const extraCount=extras.meta.length+extras.stories.length;
  const totalContents=totalForDay+extraCount;
  const extrasPublished=extras.stories.every(s=>s.status==='published')
    && extras.meta.every(j=>j.status==='published');
  const allDone=totalContents>0 && drafts.length===0 && extrasPublished;
  const summary=drafts.length>0
    ? `${drafts.length} ${drafts.length===1?'rascunho por tratar':'rascunhos por tratar'}`
    : allDone
      ? `${totalContents} conteúdo${totalContents===1?'':'s'} tratado${totalContents===1?'':'s'}`
      : totalContents>0
        ? `${totalContents} conteúdo${totalContents===1?'':'s'} na agenda`
        : 'Sem posts agendados.';

  const extraHtml=allDone ? '' : [
    ...extras.stories.map(storyMini),
    ...extras.meta.map(metaMini)
  ].join('');
  let bodyHtml;
  if (allDone) {
    // Recuperar a celebração original, em vez de uma lista de cartões verdes.
    bodyHtml = `
      <div style="text-align:center; padding:36px 16px; color:var(--text);">
        <div style="font-size:42px; margin-bottom:6px; line-height:1;">🎉</div>
        <div style="font-family:'Clash Display'; font-size:20px; margin-bottom:4px;">
          Parabéns — já fizeste tudo ${title === 'Hoje' ? 'por hoje' : 'para amanhã'}!
        </div>
        <div style="color:var(--muted); font-size:13px;">
          ${totalContents} conteúdo${totalContents===1?'':'s'} ${title === 'Hoje' ? 'tratados' : 'já preparados'}.
        </div>
      </div>
    `;
  } else if (drafts.length>0) {
    bodyHtml = `<div class="day-list">${drafts.map(p => dayPostRow(p,metaForPost)).join('')}</div>`;
  } else if (extraCount>0) {
    bodyHtml = '';
  } else {
    bodyHtml = `<div class="empty" style="padding:30px 0;">Sem posts agendados para este dia.</div>`;
  }

  return `
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; gap:10px; flex-wrap:wrap;">
        <div>
          <h3 style="margin:0;">${title} <span style="color:var(--muted); font-weight:400; font-size:14px;">· ${fmtDate(dateStr, true)}</span></h3>
          <div style="font-size:12px; color:var(--muted); margin-top:4px;">${summary}</div>
        </div>
        <button class="btn btn-ghost btn-sm" onclick="openNewPostForDate('${dateStr}')">${svg('plus')} Adicionar</button>
      </div>
      ${bodyHtml}
      ${extraHtml ? `<div class="day-list" style="display:grid;gap:8px;margin-top:10px">${extraHtml}</div>` : ''}
    </div>
  `;
}

function copyPostField(id, field) {
  const p = (state.calPostsCache || []).find(x => Number(x.id) === Number(id));
  if (!p) { toast('Conteúdo não encontrado.', 'cancel'); return; }
  const value = String(p[field] || '').trim();
  if (!value) { toast('Este campo está vazio.', 'cancel'); return; }
  if (navigator.clipboard) {
    navigator.clipboard.writeText(value).then(
      () => toast('Conteúdo copiado.', 'check'),
      () => toast('Não foi possível copiar.', 'cancel')
    );
  } else {
    toast(value, 'check');
  }
}

function dayPostRow(p,metaForPost=()=>'' ) {
  // Botões disponíveis para o admin escolher consoante o estado atual.
  // - draft     → pode "Agendar" (transição normal) OU saltar para "Publicado"
  // - scheduled → pode "Publicado"
  // - cancelled → pode "Reativar" (volta a agendado)
  // - published → sem ações de progresso
  let actions = [];
  if (p.status === 'draft') {
    actions = [
      { key: 'scheduled', label: 'Agendar',     variant: 'ghost', title: 'Passar para agendado' },
      { key: 'published', label: '✓ Publicado', variant: 'ghost', title: 'Marcar como publicado (saltar agendamento)' },
    ];
  } else if (p.status === 'scheduled') {
    actions = [
      { key: 'published', label: '✓ Publicado', variant: 'ghost', title: 'Marcar como publicado' },
    ];
  } else if (p.status === 'cancelled') {
    actions = [
      { key: 'scheduled', label: 'Reativar', variant: 'ghost', title: 'Voltar a agendar' },
    ];
  }

  const actionButtons = actions.map(a => `
    <button class="btn btn-${a.variant} btn-sm" onclick="quickSetStatus(${p.id}, '${a.key}')" title="${a.title}">${a.label}</button>
  `).join('');

  const fieldRow = (label, field, value) => {
    const txt = String(value || '').trim();
    if (!txt) return '';
    return `
      <div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--line);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:4px;">
          <span class="eyebrow" style="font-size:10px;">${label}</span>
          <button class="btn btn-ghost btn-sm" type="button" onclick="event.stopPropagation(); copyPostField(${p.id}, '${field}')">Copiar</button>
        </div>
        <div style="font-size:13px;line-height:1.45;white-space:pre-wrap;">${escapeHtml(txt)}</div>
      </div>`;
  };

  return `
    <div class="day-post ${p.status}" style="align-items:flex-start;">
      <div class="dp-left" style="flex:1;min-width:0;">
        <div style="flex:1; min-width:0;">
          <div style="font-weight:500; display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <span>${escapeHtml(p.client_company || p.client_name || '')}</span>
            ${statusPill(p.status)}
          </div>
          ${metaForPost(p)}
          ${fieldRow('Legenda', 'text', p.text)}
          ${fieldRow('Inspiração', 'inspiration', p.inspiration)}
          ${fieldRow('Story', 'story', p.story)}
          ${p.client_suggestion ? `<div style="font-size:12px; margin-top:8px; color:var(--accent, #b88700);">💡 Sugestão: ${escapeHtml(p.client_suggestion)}</div>` : ''}
        </div>
      </div>
      <div class="dp-actions">
        ${actionButtons}
        <button class="btn btn-yellow btn-sm" type="button" onclick="subirPostListaParaMedia(${p.id})" title="Preparar este post na Duit Media">Subir para Media</button>
        <button class="btn btn-ghost btn-sm" onclick="openEditPost(${p.id})" title="Editar">${svg('edit')}</button>
        ${p.status !== 'cancelled' ? `<button class="btn btn-icon" title="Cancelar post" onclick="quickSetStatus(${p.id}, 'cancelled')">✕</button>` : ''}
      </div>
    </div>
  `;
}

// Ação direta da lista: abre a Duit Media com o cliente e a legenda deste post.
// Não modifica o planeamento nem publica automaticamente.
async function subirPostListaParaMedia(id) {
  const p=(state.calPostsCache||[]).find(item=>Number(item.id)===Number(id));
  if(!p){toast('Post não encontrado no calendário.','cancel');return;}
  const client=Number(p.user_id);
  if(!Number.isSafeInteger(client)||client<=0){
    toast('Este post não tem um cliente válido.','cancel');return;
  }
  await abrirPostEditorialNaMedia({
    client,date:p.date,kind:'post',
    handoff:{sourceId:Number(p.id),caption:String(p.text||''),
      inspiration:String(p.inspiration||''),story:String(p.story||'')}
  });
}

// Se já existe trabalho Media para o post, reabrir o mesmo ID e os
// ficheiros guardados. Nunca apresentar um novo formulário vazio.
async function abrirPostEditorialNaMedia(opts){
  try{
    const jobs=await api('/api/duit-social/publisher/jobs');
    const existing=(Array.isArray(jobs)?jobs:[]).find(j=>
      Number(j.source_post_id)===Number(opts.handoff?.sourceId) &&
      Number(j.client_id)===Number(opts.client));
    if(existing){
      if(existing.status==='published'){
        // O post editorial foi reposto em rascunho depois da publicação.
        // Criar um novo trabalho Meta, sem reutilizar o ficheiro já eliminado
        // e sem apagar o histórico da publicação anterior.
        const fresh=await api('/api/duit-social/publisher/jobs/'+existing.id+'/reprepare',{method:'POST'});
        openDuitMediaCalendar({client:opts.client,publication:fresh.id});
      }else{
        openDuitMediaCalendar({client:opts.client,publication:existing.id});
      }
      return;
    }
  }catch(e){
    toast('Não foi possível verificar o rascunho Media: '+e.message,'cancel');
    return;
  }
  openDuitMediaCalendar(opts);
}

async function quickSetStatus(id, status) {
  try {
    const post=(state.calPostsCache||[]).find(p=>Number(p.id)===Number(id));
    const saved=await api(`/api/social-posts/${id}`, { method: 'PATCH', body: { status } });
    if(saved?.status && saved.status!==status)
      throw Error('O estado guardado não corresponde ao selecionado. Atualize e tente novamente.');
    // Um post devolvido a rascunho regressa à data original do calendário.
    // O estado publicado da Meta não o pode esconder da lista editorial.
    if(status==='draft' && state.calMode==='day' && post?.date)
      state.calDay=post.date;
    toast(status==='draft'?'Post devolvido aos rascunhos.':'Post atualizado.', 'check');
    go('calendar');
  } catch (err) { toast(err.message, 'cancel'); }
}

function setCalMode(m) {
  state.calMode = m;
  if (m === 'day' && !state.calDay) state.calDay = todayISO();
  go('calendar');
}

function shiftCalDay(delta) {
  state.calDay = addDaysISO(state.calDay || todayISO(), delta);
  go('calendar');
}

function goToCalToday() {
  state.calDay = todayISO();
  state.calMonth = monthKey(new Date());
  go('calendar');
}

function addDaysISO(iso, delta) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
}

function sortByStatusThenNet(a, b) {
  const order = { scheduled: 0, draft: 1, published: 2, cancelled: 3 };
  const ao = order[a.status] ?? 9;
  const bo = order[b.status] ?? 9;
  if (ao !== bo) return ao - bo;
  return (a.network || '').localeCompare(b.network || '');
}

function setCalFilter(v) { state.calClientFilter = v; go('calendar'); }
function shiftAdminMonth(delta) {
  const [y, m] = state.calMonth.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  state.calMonth = monthKey(d);
  go('calendar');
}
function netCls(n) { return n === 'instagram' ? 'ig' : n === 'facebook' ? 'fb' : 'li'; }
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function openNewPostForDate(dateStr) {
  state.currentPostId = null;
  document.getElementById('modal-post-title').textContent = 'Novo post';
  document.getElementById('modal-post-lede').textContent = 'Agenda uma publicação. O cliente vai receber para aprovar.';
  document.getElementById('mp-id').value = '';
  document.getElementById('mp-date').value = dateStr || todayISO();
  document.getElementById('mp-text').value = '';
  document.getElementById('mp-inspiration').value = '';
  document.getElementById('mp-story').value = '';
  document.getElementById('mp-status').value = 'scheduled';
  const sel = document.getElementById('mp-user');
  sel.innerHTML = state.clients.filter(c => (c.social_subs || 0) > 0).map(c => `<option value="${c.id}">${escapeHtml(clientOptionLabel(c))}</option>`).join('');
  if (state.calClientFilter !== 'all') sel.value = state.calClientFilter;
  document.getElementById('mp-delete-btn').style.display = 'none';
  document.getElementById('mp-transfer-media-btn').style.display = 'none';
  const sw = document.getElementById('mp-suggestion-wrap');
  if (sw) sw.style.display = 'none';
  openModal('modal-post');
}

async function openEditPost(id) {
  state.currentPostId = id;
  let p = (state.calPostsCache || []).find(x => x.id === id);
  if (!p) {
    const posts = await api(`/api/social-posts?month=${encodeURIComponent(state.calMonth)}`);
    p = posts.find(x => x.id === id);
  }
  if (!p) { toast('Post não encontrado.', 'cancel'); return; }
  document.getElementById('modal-post-title').textContent = 'Editar post';
  document.getElementById('modal-post-lede').textContent = `${p.client_company || p.client_name || ''} · Post #${p.id}`;
  document.getElementById('mp-id').value = id;
  document.getElementById('mp-date').value = p.date;
  document.getElementById('mp-text').value = p.text;
  document.getElementById('mp-inspiration').value = p.inspiration || '';
  document.getElementById('mp-story').value = p.story || '';
  document.getElementById('mp-status').value = p.status;
  const sel = document.getElementById('mp-user');
  // Apenas clientes com plano de redes sociais — mas garante incluir o atual
  // (caso já tenha sido cancelado entretanto, para não desaparecer da edição).
  const eligible = state.clients.filter(c => (c.social_subs || 0) > 0 || c.id === p.user_id);
  sel.innerHTML = eligible.map(c => `<option value="${c.id}">${escapeHtml(clientOptionLabel(c))}</option>`).join('');
  sel.value = p.user_id;
  document.getElementById('mp-delete-btn').style.display = '';
  document.getElementById('mp-transfer-media-btn').style.display = '';
  const sw = document.getElementById('mp-suggestion-wrap');
  const sv = document.getElementById('mp-suggestion-view');
  if (sw && sv) {
    if (p.client_suggestion && p.client_suggestion.trim()) {
      sv.value = p.client_suggestion;
      sw.style.display = '';
    } else {
      sv.value = '';
      sw.style.display = 'none';
    }
  }
  openModal('modal-post');
}


async function openCalendarSheetLink() {
  if (state.calClientFilter === 'all') { toast('Escolha um cliente primeiro.', 'cancel'); return; }
  const userId = Number(state.calClientFilter);
  const client = state.clients.find(c => Number(c.id) === userId);
  if (!client) return;

  let cfg;
  try { cfg = await api('/api/calendar-sheet-links/' + userId); }
  catch (err) { toast(err.message, 'cancel'); return; }

  document.getElementById('calendar-sheet-modal')?.remove();
  const o = document.createElement('div');
  o.id = 'calendar-sheet-modal';
  o.className = 'overlay open';
  const lastSheet = cfg.last_sheet_event_at ? fmtDateTime(cfg.last_sheet_event_at) : '—';
  const lastPortal = cfg.last_portal_sync_at ? fmtDateTime(cfg.last_portal_sync_at) : '—';
  o.innerHTML = `
    <div class="modal wide" style="max-width:850px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
        <div>
          <div class="eyebrow">Calendário · Google Sheets</div>
          <h3 style="margin:4px 0">${escapeHtml(client.company || client.name)}</h3>
          <p class="lede">Sincronização bidirecional: alterações na folha atualizam o portal e alterações no portal atualizam a folha.</p>
        </div>
        <button class="btn btn-icon" onclick="document.getElementById('calendar-sheet-modal').remove()">✕</button>
      </div>

      <div class="field">
        <label>Google Sheet</label>
        <input id="cs-sheet-url" value="${escapeHtml(cfg.spreadsheet_url || '')}" placeholder="https://docs.google.com/spreadsheets/d/...">
      </div>
      <div class="field">
        <label>URL do Apps Script publicado</label>
        <input id="cs-script-url" value="${escapeHtml(cfg.apps_script_url || '')}" placeholder="https://script.google.com/macros/s/.../exec">
        <small style="display:block;color:var(--muted);margin-top:6px">O Apps Script faz a ponte entre a folha visual e o portal.</small>
      </div>

      <label style="display:flex;gap:8px;align-items:center;margin:10px 0 16px;text-transform:none;letter-spacing:0">
        <input id="cs-enabled" type="checkbox" ${Number(cfg.enabled)!==0?'checked':''} style="width:auto;margin:0">
        Ligação ativa
      </label>

      <div class="grid g-2" style="gap:10px;margin-bottom:16px">
        <div class="card" style="padding:12px">
          <div class="eyebrow">Última alteração da Sheet</div>
          <strong>${escapeHtml(lastSheet)}</strong>
        </div>
        <div class="card" style="padding:12px">
          <div class="eyebrow">Último envio do portal</div>
          <strong>${escapeHtml(lastPortal)}</strong>
        </div>
      </div>

      ${cfg.last_error ? `<div style="padding:10px 12px;background:#fff3f1;border-radius:10px;color:#b42318;font-size:12px;margin-bottom:14px">${escapeHtml(cfg.last_error)}</div>` : ''}
      <div id="calendar-sheet-test-result" hidden style="padding:12px;background:#fff3f1;border-radius:10px;white-space:pre-wrap;font-size:13px;margin-bottom:14px"></div>

      <div style="padding:14px;background:var(--bg-2);border-radius:12px;margin-bottom:16px">
        <strong style="display:block;margin-bottom:6px">Como ligar as células da folha</strong>
        <div style="font-size:12px;line-height:1.55;color:var(--muted)">
          Depois de instalar o script, aparece um menu <b>DUIT</b> na Google Sheet. Selecione uma célula e escolha
          <b>“Ligar célula selecionada a um post”</b>. Indique o ID do post e o campo:
          <code>text</code>, <code>inspiration</code>, <code>story</code>, <code>date</code> ou <code>status</code>.
        </div>
      </div>

      <div class="modal-actions" style="justify-content:space-between;flex-wrap:wrap">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-ghost" onclick="calendarSheetShowScript(${userId})">Ver script</button>
          <button class="btn btn-ghost" onclick="calendarSheetTest(${userId})">Testar ligação</button>
          ${cfg.spreadsheet_url ? `<a class="btn btn-ghost" target="_blank" href="${escapeHtml(cfg.spreadsheet_url)}">Abrir Sheet ↗</a>` : ''}
        </div>
        <button class="btn btn-yellow" onclick="saveCalendarSheetLink(${userId})">Guardar ligação</button>
      </div>
    </div>`;
  document.body.appendChild(o);
}

async function saveCalendarSheetLink(userId) {
  try {
    const cfg = await api('/api/calendar-sheet-links/' + userId, {
      method: 'PUT',
      body: {
        spreadsheet_url: document.getElementById('cs-sheet-url').value.trim(),
        apps_script_url: document.getElementById('cs-script-url').value.trim(),
        enabled: document.getElementById('cs-enabled').checked,
      }
    });
    toast('Ligação à Google Sheet guardada.', 'check');
    document.getElementById('calendar-sheet-modal')?.remove();
    openCalendarSheetLink();
  } catch (err) { toast(err.message, 'cancel'); }
}

async function calendarSheetShowScript(userId) {
  try {
    const r = await fetch('/api/calendar-sheet-links/' + userId + '/script', { credentials: 'include' });
    const txt = await r.text();
    if (!r.ok) throw new Error(txt || 'Não foi possível gerar o script.');
    document.getElementById('calendar-sheet-script-modal')?.remove();
    const o = document.createElement('div');
    o.id = 'calendar-sheet-script-modal';
    o.className = 'overlay open';
    o.innerHTML = `
      <div class="modal wide" style="max-width:900px">
        <div style="display:flex;justify-content:space-between;gap:12px">
          <div><div class="eyebrow">Google Apps Script</div><h3 style="margin:4px 0">Script da ligação</h3></div>
          <button class="btn btn-icon" onclick="document.getElementById('calendar-sheet-script-modal').remove()">✕</button>
        </div>
        <p class="lede">Na Google Sheet: Extensões → Apps Script. Cole este código, guarde e publique como Aplicação Web.</p>
        <textarea id="cs-script-code" rows="22" style="width:100%;font-family:monospace;font-size:11px;white-space:pre">${escapeHtml(txt)}</textarea>
        <div class="modal-actions">
          <button class="btn btn-ghost" onclick="navigator.clipboard.writeText(document.getElementById('cs-script-code').value).then(()=>toast('Script copiado.','check'))">Copiar script</button>
          <button class="btn btn-yellow" onclick="document.getElementById('calendar-sheet-script-modal').remove()">Fechar</button>
        </div>
      </div>`;
    document.body.appendChild(o);
  } catch (err) { toast(err.message, 'cancel'); }
}

async function calendarSheetTest(userId) {
  const box=document.getElementById('calendar-sheet-test-result');
  const render=(msg,success)=>{
    if(box){
      box.hidden=false;
      box.style.color=success?'#176B34':'#B42318';
      box.textContent=msg;
    }
    toast(success?'Ligação ao Apps Script confirmada.':'Falha na ligação. Veja o detalhe na janela do Google Sheet.',success?'check':'cancel');
  };
  try {
    // Ler a resposta HTTP diretamente: evita que o utilitário API descarte
    // detalhes do Google ou confunda o status HTTP do portal com o do Apps Script.
    const response=await fetch('/api/calendar-sheet-links/'+encodeURIComponent(userId)+'/test',{
      method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{'Content-Type':'application/json'}
    });
    const raw=await response.text();
    let result={};
    try{result=JSON.parse(raw)}catch(_){}
    if(response.ok&&result.ok===true){
      render('Ligação ao Google Apps Script confirmada. Resposta: '+(result.google_response||'ok'),true);
      return;
    }
    const base=result.message||result.error||'O portal não devolveu o detalhe esperado.';
    const google=result.google_response?
      '\\nResposta Google: '+String(result.google_response).replace(/<[^>]*>/g,' ').slice(0,260):'';
    const code='\\nHTTP portal: '+response.status+
      ' · HTTP Google: '+(result.status??'não indicado')+
      ' · Diagnóstico: '+(result.test_version||'versão anterior');
    render(base+google+code,false);
  }catch(err){
    render('Teste interrompido: '+String(err.message||err),false);
  }
}

function activeCalMonth() {
  return state.calMode === 'day' && state.calDay
    ? state.calDay.slice(0, 7)
    : state.calMonth;
}

function openClearClient() {
  if (state.calClientFilter === 'all') return;
  const client = state.clients.find(c => c.id == state.calClientFilter);
  if (!client) return;
  document.getElementById('mcc-client').textContent = `${client.name} · ${monthLabel(activeCalMonth())}`;
  openModal('modal-clear-client');
}

function openGenPosts() {
  if (state.calClientFilter === 'all') { toast('Escolha um cliente primeiro.', 'cancel'); return; }
  const client = state.clients.find(c => c.id == state.calClientFilter);
  if (!client) return;
  const mo = activeCalMonth();
  const lede = document.getElementById('mgp-lede');
  if (lede) lede.textContent = `Criar posts em branco para ${client.name} em ${monthLabel(mo)}. O conteúdo preenches depois.`;
  // reset checkboxes
  document.querySelectorAll('#modal-gen-posts .wd-chip input').forEach(i => { i.checked = false; });
  document.getElementById('mgp-net').value = 'instagram';
  document.getElementById('mgp-ppw').value = '3';
  document.getElementById('mgp-skip').checked = true;
  openModal('modal-gen-posts');
}

/* =========================================================================
   ORÇAMENTOS
   ========================================================================= */
async function viewQuotes(main) {
  const rows = await api('/api/quotes');
  state.quotes = rows;
  const unseen = rows.filter(q => q.unseen_response);

  const emailState=q=>{
    if(q.status==='draft')return '<span class="pill muted">Não enviado</span>';
    const st=String(q.email_status||'').toLowerCase();
    if(['opened','clicked'].includes(st))return '<span class="pill ok">Email aberto</span>';
    if(st==='delivered')return '<span class="pill ok">Entregue</span>';
    if(['bounced','failed','complained','suppressed'].includes(st))return '<span class="pill err">Falhou</span>';
    return '<span class="pill accent">Enviado</span>';
  };
  const viewState=q=>{
    if(Number(q.view_count||0)>0)return `<span class="pill ok">Visto · ${Number(q.view_count)}x</span><div style="font-size:11px;color:var(--muted);margin-top:3px">${fmtDateTime(q.first_viewed_at)}</div>`;
    if(q.status==='draft')return '<span class="pill muted">—</span>';
    return '<span class="pill muted">Por abrir</span>';
  };
  const paymentState=q=>{
    if(q.status!=='accepted')return '<span style="color:var(--muted)">—</span>';
    const paid=Number(q.paid_total||0),balance=Number(q.balance||0);
    const pct=Number(q.total||0)>0?Math.round((paid/Number(q.total))*100):0;
    if(Math.round(paid*100)>Math.round(Number(q.total||0)*100))return `<span class="pill warn">${pct}% pago · excesso</span><div style="font-size:11px;color:var(--muted);margin-top:3px">${fmtMoney(paid)} · excesso ${fmtMoney(paid-Number(q.total||0))}</div>`;
    if(balance<=0)return `<span class="pill ok">100% pago</span><div style="font-size:11px;color:var(--muted);margin-top:3px">${fmtMoney(paid)}</div>`;
    if(paid>0)return `<strong>${pct}% pago</strong><div style="font-size:11px;color:var(--muted)">${fmtMoney(paid)} · falta ${fmtMoney(balance)}</div>`;
    return `<span class="pill warn">Por pagar</span><div style="font-size:11px;color:var(--muted);margin-top:3px">Falta ${fmtMoney(q.total)}</div>`;
  };

  const documentCheck=(q,kind)=>{
    const info=q.fiz_send_state?.[kind],total=Number(info?.total||0),sent=Number(info?.sent||0);
    const green=total>0&&sent===total;
    const label=!info?'Estado de envio indisponível':total===0?'Nenhum documento emitido neste ciclo de teste':sent+' de '+total+' documento(s) de teste enviados';
    return '<span role="img" aria-label="'+escapeHtml(label)+'" title="'+escapeHtml(label)+'" style="display:inline-block;font-size:21px;font-weight:700;line-height:1;color:'+(green?'#16a34a':'#d1d5db')+'">✓</span>';
  };
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Propostas</div>
        <h1>Orçamentos</h1>
        <p class="lede">Guarde primeiro, reveja como o cliente verá, envie quando estiver pronto e acompanhe entrega, abertura, decisão e pagamentos.</p>
      </div>
      <div class="page-head-actions">
        <button class="btn btn-yellow" onclick="openNewQuote()">${svg('plus')} Novo orçamento</button>
      </div>
    </div>

    ${unseen.length ? `
      <div class="card" style="margin-bottom:14px;border-left:3px solid #ff3b30">
        <div class="eyebrow" style="margin-bottom:6px">Respostas por consultar</div>
        <p style="margin:0;font-size:14px">${unseen.length} orçamento(s) com resposta do cliente ainda por consultar.</p>
      </div>` : ''}

    <div class="card table-card">
      ${rows.length===0?'<div class="empty">Sem orçamentos.</div>':`
        <table class="table">
          <thead><tr>
            <th>Orçamento</th><th>Cliente</th><th>Total</th>
            <th>Email</th><th>Cliente viu</th><th>Estado</th><th>Pagamento</th><th title="Envio de faturas de teste" style="text-align:center">Fatura<small style="display:block;color:var(--muted);font-weight:400">Teste</small></th><th title="Envio de recibos de teste" style="text-align:center">Recibo<small style="display:block;color:var(--muted);font-weight:400">Teste</small></th><th style="text-align:right">Ações</th>
          </tr></thead>
          <tbody>
          ${rows.map(q=>{
            const preview=q.public_token?`${window.location.origin}/quote.html?v=20261106q4&token=${encodeURIComponent(q.public_token)}&preview=1`:'';
            return `<tr ${q.unseen_response?'style="background:rgba(255,59,48,.06)"':''}>
              <td>
                <strong>${escapeHtml(q.number)}</strong>
                <div style="font-size:12px;margin-top:3px">${escapeHtml(q.title)}</div>
                <div style="font-size:11px;color:var(--muted);margin-top:2px">${q.sent_at?'Enviado '+fmtDate(q.sent_at):'Rascunho'}${q.valid_until?' · válido até '+fmtDate(q.valid_until):''}</div>
              </td>
              <td><strong>${escapeHtml(clientAccountLabel(q))}</strong>${clientContactLabel(q) ? `<div style="font-size:11px;color:var(--muted)">${escapeHtml(clientContactLabel(q))}</div>` : ''}</td>
              <td><strong>${fmtMoney(q.total)}</strong><div style="font-size:11px;color:var(--muted)">c/ IVA</div></td>
              <td>${emailState(q)}</td>
              <td>${viewState(q)}</td>
              <td>${statusPill(q.status)}${q.responded_at?`<div style="font-size:11px;color:var(--muted);margin-top:3px">${fmtDate(q.responded_at)}</div>`:''}</td>
              <td>${paymentState(q)}</td>
              <td style="text-align:center">${documentCheck(q,'invoice')}</td>
              <td style="text-align:center">${documentCheck(q,'receipt')}</td>
              <td style="text-align:right">
                <div style="display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:6px;min-width:220px">
                ${preview?`<button class="btn btn-ghost btn-sm" title="Ver como cliente" onclick="window.open('${preview}','_blank')">Ver orçamento</button>`:''}
                ${q.status==='draft'
                  ?`<button class="btn btn-yellow btn-sm" onclick="sendQuote(${q.id})">Enviar</button>`
                  :`<button class="btn btn-ghost btn-sm" title="Reenviar email" onclick="resendQuote(${q.id})">Reenviar</button>`}
                ${q.status==='accepted'?`<button class="btn btn-ghost btn-sm" title="Pagamentos e faturação" onclick="openQuotePayments(${q.id})">Pagamentos</button>`:''}
                <button class="btn btn-ghost btn-sm" onclick="openEditQuote(${q.id})">Editar</button>
                </div>
              </td>
            </tr>`;
          }).join('')}
          </tbody>
        </table>`}
    </div>
  `;
}

async function sendQuote(id){
  if(!await window.duitConfirm('Enviar este orçamento ao cliente agora?'))return;
  try{
    await api(`/api/quotes/${id}/send`,{method:'POST'});
    toast('Orçamento enviado ao cliente.','check');
    go('quotes');
  }catch(err){toast(err.message,'cancel')}
}

// Uses the existing sandbox endpoints, including reconciliation and duplicate guards.
function defaultQuoteInvoiceDescription(q,grossCents){
  const clean=value=>String(value||'').replace(/\s+/g,' ').trim();
  const labels=(q.items||[]).map(it=>clean(it.label)).filter(Boolean);
  const base=labels.join(' / ')||clean(q.title)||'Prestação de serviços';
  const total=Math.round(Number(q.total||0)*100);
  const percent=total>0&&grossCents>0&&grossCents<total?' · '+(grossCents*100/total).toLocaleString('pt-PT',{maximumFractionDigits:2})+'%':'';
  const suffix=percent+(q.number?' · Orç. '+clean(q.number):'');
  const available=Math.max(0,120-suffix.length);
  return (base.length>available?base.slice(0,Math.max(0,available-1)).trimEnd()+'…':base)+suffix.slice(0,119);
}
async function issueQuotePaymentTestInvoice(request,quoteId,grossCents,cae,testCycle,onProgress=()=>{},description){
  const path='/api/fiz/quotes/'+encodeURIComponent(String(quoteId));
  onProgress('A preparar fatura de teste…');
  const prepared=await request(path+'/prepare',{method:'POST',body:{confirm:true,type:'INVOICE',gross_cents:grossCents,cae,test_cycle:testCycle,...(description!=null?{description}:{})}});
  if(!Number.isSafeInteger(Number(prepared.invoice_id))||Number(prepared.invoice_id)<=0)throw Error('Rascunho não confirmado. Consulte a faturação antes de repetir.');
  const id=Number(prepared.invoice_id);
  const read=()=>request(path+'?invoice_id='+id);
  onProgress('A confirmar os valores com o FIZ…');
  const draft=await read();
  if(draft.document?.id!==id||draft.document.snapshot?.total!==grossCents||(description!=null&&draft.document.snapshot?.description!==description)||!draft.remote?.matches||!draft.remote?.unchanged)throw Error('Rascunho por reconciliar. Consulte a faturação antes de repetir.');
  if(draft.document.state!=='ISSUED'){
    if(draft.document.state!=='DRAFT'||draft.remote.status!=='DRAFT'||!draft.remote.revision)throw Error('Rascunho não disponível para emissão. Consulte a faturação.');
    onProgress('A emitir fatura de teste…');
    await request(path+'/issue',{method:'POST',body:{confirm:true,invoice_id:id,revision:draft.remote.revision}});
  }
  const issued=await read();
  if(issued.document?.id!==id||issued.document.state!=='ISSUED'||issued.document.snapshot?.total!==grossCents||(description!=null&&issued.document.snapshot?.description!==description)||!issued.document.remote_id||!issued.document.number||!issued.remote?.matches)throw Error('Emissão por confirmar. Consulte a faturação antes de repetir.');
  return issued;
}
async function openQuotePayments(id){
  let q;
  try{q=await api(`/api/quotes/${id}`)}catch(err){toast(err.message,'cancel');return}
  document.getElementById('modal-quote-payments')?.remove();
  const wrap=document.createElement('div');
  wrap.className='overlay open';wrap.id='modal-quote-payments';
  wrap.innerHTML=`<div class="modal" style="max-width:720px">
    <div style="display:flex;justify-content:space-between;gap:14px;align-items:start">
      <div><div class="eyebrow">Pagamentos e faturação</div><h3 style="margin:4px 0">${escapeHtml(q.number)} · ${escapeHtml(q.title)}</h3></div>
      <button id="qp-close" class="btn btn-icon" type="button" onclick="document.getElementById('modal-quote-payments').remove()">✕</button>
    </div>
    <div class="grid g-3" style="margin:18px 0">
      <div class="card" style="padding:14px"><small style="color:var(--muted)">Total</small><b style="display:block;font-size:20px">${fmtMoney(q.total)}</b></div>
      <div class="card" style="padding:14px"><small style="color:var(--muted)">Pago</small><b style="display:block;font-size:20px">${Number(q.total||0)>0?Math.round((Number(q.paid_total||0)/Number(q.total))*100):0}%</b><div style="font-size:11px;color:var(--muted);margin-top:3px">${fmtMoney(q.paid_total)}</div></div>
      <div class="card" style="padding:14px"><small style="color:var(--muted)">Em falta</small><b style="display:block;font-size:20px">${fmtMoney(q.balance)}</b></div>
    </div>
    <form id="quotePaymentForm">
      <div class="grid g-3" style="gap:10px">
        <div class="field"><label>Percentagem do orçamento</label><input id="qp-percent" type="number" step="0.01" min="0.01" max="100" placeholder="Ex.: 50"></div>
        <div class="field"><label>Valor</label><input id="qp-amount" type="number" step="0.01" min="0.01" placeholder="Calculado automaticamente"></div>
        <div class="field"><label>Data</label><input id="qp-date" type="date"></div>
      </div>
      <div class="grid g-2" style="gap:10px">
        <div class="field"><label>Meio</label><select id="qp-method"><option value="">—</option><option>Transferência</option><option>MB Way</option><option>Numerário</option><option>Outro</option></select></div>
        <div class="field"><label>Nota</label><input id="qp-note" placeholder="Ex.: 50% adjudicação"></div>
      </div>
      <div style="font-size:12px;color:var(--muted);margin-top:-2px;margin-bottom:12px">
        Pode indicar percentagem ou valor. O outro campo é calculado automaticamente sobre o total do orçamento.
      </div>
      <p id="qp-payment-hint" class="lede" style="font-size:12px;" role="status"></p>
      <div class="modal-actions"><button id="qp-register" class="btn btn-ghost" type="submit">Registar pagamento</button></div>
    </form>
    <div style="margin-top:16px;border-top:1px solid var(--line-2);padding-top:14px;">
      <div style="margin-bottom:14px"><button type="button" class="btn btn-ghost" id="qp-real-open">Preparar faturação real</button><div id="qp-real-panel" hidden></div></div>
      <h4 style="margin:0 0 6px;">Faturação · Sandbox</h4>
      <p class="lede" id="qp-fiz-summary" role="status">A verificar saldo disponível para faturar…</p>
      <div id="qp-fiz-totals" class="grid g-3" style="gap:8px;margin:12px 0;" hidden></div>
      <div class="field"><label for="qp-fiz-description">Descrição da fatura</label><input id="qp-fiz-description" type="text" maxlength="120" placeholder="Descrição do serviço"><button type="button" class="btn btn-ghost btn-sm" id="qp-fiz-description-reset" style="align-self:flex-end;margin-top:4px">Usar descrição do orçamento</button></div>
      <div id="qp-fiz-cae-wrap" class="field" hidden style="display:none;"><label for="qp-fiz-cae">CAE</label><select id="qp-fiz-cae"></select></div>
      <div style="display:flex;gap:8px;align-items:center;justify-content:flex-end;flex-wrap:wrap;">
        <button id="qp-fiz-use-balance" class="btn btn-ghost btn-sm" type="button" hidden>Usar saldo por faturar</button>
        <button id="qp-fiz-detail" class="btn btn-ghost btn-sm" type="button">Consultar faturas</button>
        <button id="qp-fiz-cycle" class="btn btn-ghost btn-sm" type="button" hidden disabled>Novo ciclo de teste</button>
        <button id="qp-fiz-issue" class="btn btn-yellow" type="button" disabled>Faturar valor indicado · teste</button>
      </div>
      <p id="qp-fiz-hint" class="lede" style="font-size:12px;" role="status"></p>
      <div id="qp-fiz-result" style="margin-top:8px;" aria-live="polite"></div>
      <p class="lede" style="font-size:12px;margin-top:8px;">Faturar utiliza o valor indicado acima, sem registar outro pagamento, emitir recibo ou enviar email automaticamente. Sem validade fiscal.</p>
    </div>
    <div style="margin-top:18px;border-top:1px solid var(--line-2);padding-top:12px">
      ${(q.payments||[]).length?(q.payments||[]).map(p=>`<div style="display:flex;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid var(--line-2)">
        <div><strong>${fmtMoney(p.amount)}</strong><div style="font-size:11px;color:var(--muted)">${fmtDate(p.paid_at)}${p.method?' · '+escapeHtml(p.method):''}${p.note?' · '+escapeHtml(p.note):''}</div></div>
        <div style="display:flex;align-items:center;gap:6px;"><button type="button" class="btn btn-ghost btn-sm qp-pick-payment" data-cents="${Math.round(Number(p.amount)*100)}">Usar valor</button><button class="btn btn-icon qp-delete-payment" onclick="deleteQuotePayment(${q.id},${p.id})">${svg('trash')}</button></div>
      </div>`).join(''):'<div class="empty">Ainda não há pagamentos registados.</div>'}
    </div>
  </div>`;
  document.body.appendChild(wrap);
  document.getElementById('qp-date').value=new Date().toISOString().slice(0,10);
  const pctEl=document.getElementById('qp-percent');
  const amtEl=document.getElementById('qp-amount');
  const issueBtn=wrap.querySelector('#qp-fiz-issue'),cycleBtn=wrap.querySelector('#qp-fiz-cycle'),detailBtn=wrap.querySelector('#qp-fiz-detail');
  const caeEl=wrap.querySelector('#qp-fiz-cae'),caeWrap=wrap.querySelector('#qp-fiz-cae-wrap'),fizSummary=wrap.querySelector('#qp-fiz-summary'),fizResult=wrap.querySelector('#qp-fiz-result');
  const registerBtn=wrap.querySelector('#qp-register'),closeBtn=wrap.querySelector('#qp-close');
  const realOpen=wrap.querySelector('#qp-real-open'),realPanel=wrap.querySelector('#qp-real-panel');
  const descEl=wrap.querySelector('#qp-fiz-description'),descReset=wrap.querySelector('#qp-fiz-description-reset');
  let descEdited=false;
  const fizTotals=wrap.querySelector('#qp-fiz-totals'),fizHint=wrap.querySelector('#qp-fiz-hint'),paymentHint=wrap.querySelector('#qp-payment-hint'),useBalanceBtn=wrap.querySelector('#qp-fiz-use-balance');
  const paymentBalance=Math.max(0,Math.round(Number(q.balance||0)*100));
  let billing=null,fizBusy=false,paymentBusy=false;
  const amountCents=()=>Math.round(Number(amtEl.value)*100);
  const amountValid=()=>amtEl.value.trim()!==''&&Number.isSafeInteger(amountCents())&&amountCents()>0;
  const ready=()=>billing?.config?.sandboxReady&&billing.snapshot&&!billing.blocker&&!billing.connectionError&&!billing.reserved&&billing.remaining>0;
  function refreshFizButtons(){
    if(!descEdited)descEl.value=defaultQuoteInvoiceDescription(q,amountCents());
    issueBtn.disabled=Boolean(fizBusy||paymentBusy||!ready()||!amountValid()||amountCents()>billing?.remaining||!caeEl.value||!descEl.value.trim());
    descEl.disabled=descReset.disabled=fizBusy||paymentBusy;
    cycleBtn.disabled=Boolean(fizBusy||paymentBusy||!billing?.canStartCycle||!billing?.config?.sandboxReady||billing?.remaining!==0);
    detailBtn.disabled=fizBusy||paymentBusy;
    registerBtn.disabled=fizBusy||paymentBusy||!amountValid()||amountCents()>paymentBalance;
    paymentHint.textContent=paymentBalance===0?'Não há saldo de pagamento em falta.':amountValid()&&amountCents()>paymentBalance?'O pagamento indicado excede o saldo em falta de '+fmtMoney(paymentBalance/100)+'.':'';
    useBalanceBtn.hidden=!ready();useBalanceBtn.style.display=useBalanceBtn.hidden?'none':'';
    useBalanceBtn.disabled=fizBusy||paymentBusy||!ready();
    fizHint.textContent=!fizBusy&&ready()&&amountValid()&&amountCents()>billing.remaining?'O valor indicado excede o saldo por faturar de '+fmtMoney(billing.remaining/100)+'. Use o saldo ou indique um valor inferior.':'';
    issueBtn.style.opacity=issueBtn.disabled?'0.5':'1';
    closeBtn.disabled=fizBusy||paymentBusy;
    realOpen.disabled=fizBusy||paymentBusy;
    pctEl.disabled=amtEl.disabled=caeEl.disabled=fizBusy||paymentBusy;
    wrap.querySelectorAll('.qp-pick-payment,.qp-delete-payment').forEach(b=>b.disabled=fizBusy||paymentBusy);
    wrap.querySelectorAll('.qp-fiz-email').forEach(b=>b.disabled=Boolean(fizBusy||paymentBusy||!billing?.config?.sandboxEmailReady));
    wrap.querySelectorAll('.qp-receipt-open,.qp-receipt-confirm,.qp-receipt-payment,.qp-receipt-method,.qp-receipt-amount').forEach(b=>b.disabled=Boolean(fizBusy||paymentBusy||!billing?.config?.sandboxReady||b.dataset.blocked==='true'));
    issueBtn.textContent=amountValid()?'Faturar '+fmtMoney(amountCents()/100)+' · teste':'Faturar valor indicado · teste';
  }
  function showFizInfo(data){
    billing=data;
    const previous=caeEl.value;
    caeEl.replaceChildren();
    const caes=Array.isArray(data.caes)?data.caes:[];
    if(caes.length!==1)caeEl.add(new Option('Selecionar CAE',''));
    caes.forEach(v=>caeEl.add(new Option(String(v),String(v))));
    if(caes.includes(previous))caeEl.value=previous;
    if(caes.length===1)caeEl.value=String(caes[0]);
    caeWrap.hidden=caes.length<2;caeWrap.style.display=caes.length<2?'none':'';
    cycleBtn.hidden=!(data.canStartCycle&&data.remaining===0);
    cycleBtn.style.display=cycleBtn.hidden?'none':'';
    if(data.connectionError||data.blocker)fizSummary.textContent=data.connectionError||data.blocker;
    else if(!data.config?.sandboxReady)fizSummary.textContent='Configure a ligação Sandbox no módulo Faturação.';
    else if(data.reserved)fizSummary.textContent='Há uma fatura pendente. Utilize Consultar faturas para a concluir.';
    else if(!caes.length)fizSummary.textContent='Não foi possível confirmar o CAE no FIZ.';
    else if(!data.remaining)fizSummary.textContent='Ciclo '+data.test_cycle+' concluído: já foi faturado o total do orçamento neste teste. Inicie outro ciclo para repetir.';
    else fizSummary.textContent='Ciclo de teste '+data.test_cycle+' · disponível para faturar: '+fmtMoney(data.remaining/100)+'.';
    fizTotals.hidden=!data.snapshot;fizTotals.style.display=data.snapshot?'':'none';
    fizTotals.innerHTML=[['Faturado neste teste',data.billed],['Em preparação',data.reserved],['Por faturar',data.remaining]].map(([label,value])=>'<div class="card" style="padding:10px;"><small style="color:var(--muted)">'+label+'</small><b style="display:block;font-size:16px;">'+fmtMoney(Number(value||0)/100)+'</b></div>').join('');
    const docs=(data.documents||[]).filter(doc=>Number(doc.test_cycle)===Number(data.test_cycle));
    const emailBadge=doc=>doc.email_status==='pending'?'<span class="pill warn">Envio por confirmar</span>':doc.email_sent?'<span class="pill ok" title="Aceite pelo Resend; não confirma entrega na caixa de correio.">✓ Email enviado</span>':doc.email_status==='failed'?'<span class="pill err">Falha no envio</span>':'<span class="pill muted">Por enviar</span>';
    const pdfAndEmail=(doc,invoiceId)=>{
      if(doc.state!=='ISSUED'||!doc.remote_id)return '';
      const url='/api/fiz/pdf/'+encodeURIComponent(doc.remote_id)+'?environment=sandbox';
      return ' <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="'+escapeHtml(url)+'">Ver PDF</a> <button type="button" class="btn btn-ghost btn-sm qp-fiz-email" data-invoice="'+Number(invoiceId)+'" data-remote="'+escapeHtml(doc.remote_id)+'"'+(!data.config?.sandboxEmailReady?' disabled title="Configure o destinatário de teste e o Resend no módulo Faturação."':'')+'>'+(doc.email_sent?'Reenviar PDF de teste':'Enviar PDF de teste')+'</button>';
    };
    fizResult.innerHTML=docs.map(doc=>{
      const issued=doc.state==='ISSUED',options=doc.receipt_options||[],invoiceId=Number(doc.id);
      const rows=(doc.invoice_receipts||[]).map(r=>'<div style="padding:10px 0 0;margin-top:8px;border-top:1px solid var(--line-2)"><strong>'+ (r.state==='ISSUED'?'Recibo de teste emitido':'Recibo por confirmar')+' · '+escapeHtml(r.number||'')+'</strong> '+(r.state==='ISSUED'?emailBadge(r):'')+'<div style="margin-top:4px">'+fmtMoney(Number(r.snapshot?.cents||0)/100)+pdfAndEmail(r,invoiceId)+'</div></div>').join('');
      const receiptAction=issued&&doc.snapshot?.type==='INVOICE'?'<button type="button" class="btn btn-ghost btn-sm qp-receipt-open" data-invoice="'+invoiceId+'" data-blocked="'+(!options.length)+'"'+(!options.length?' disabled':'')+'>Emitir recibo de teste</button>':'';
      const reason=issued&&doc.snapshot?.type==='INVOICE'&&doc.receipt_blocker?'<div style="font-size:12px;color:var(--muted);margin-top:4px">'+escapeHtml(doc.receipt_blocker)+'</div>':'';
      return '<div class="card" style="padding:10px;margin-bottom:6px;"><strong>'+ (issued?'Fatura de teste emitida':'Fatura de teste pendente')+' · '+escapeHtml(doc.number||'Por confirmar')+'</strong> '+(issued?emailBadge(doc):'')+(doc.snapshot?.description?'<div style="font-size:13px;margin-top:4px">'+escapeHtml(doc.snapshot.description)+'</div>':'')+'<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:6px">'+fmtMoney(Number(doc.snapshot?.total||0)/100)+pdfAndEmail(doc,invoiceId)+receiptAction+'</div>'+reason+'<div class="qp-receipt-form" data-invoice="'+invoiceId+'"></div>'+rows+'</div>';
    }).join('');
    fizResult.querySelectorAll('.qp-receipt-open').forEach(btn=>btn.onclick=()=>{
      if(btn.disabled||fizBusy||paymentBusy)return;
      const invoiceId=Number(btn.dataset.invoice),doc=docs.find(d=>Number(d.id)===invoiceId),options=doc?.receipt_options||[];
      const panel=fizResult.querySelector('.qp-receipt-form[data-invoice="'+invoiceId+'"]');
      if(!panel||!options.length)return;
      if(panel.innerHTML){panel.innerHTML='';return;}
      panel.innerHTML='<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line-2)"><div class="field"><label>Pagamento registado</label><select class="qp-receipt-payment">'+options.map(p=>'<option value="'+Number(p.id)+'">'+escapeHtml(fmtDate(p.date))+' · disponível '+fmtMoney(p.max_cents/100)+'</option>').join('')+'</select></div><div class="grid g-2"><div class="field"><label>Valor do recibo</label><input class="qp-receipt-amount" type="number" step="0.01" min="0.01"></div><div class="field"><label>Meio de pagamento</label><select class="qp-receipt-method"><option value="">Escolher meio de pagamento</option>'+Object.keys(data.paymentMethods||{}).map(m=>'<option value="'+escapeHtml(m)+'">'+escapeHtml(m)+'</option>').join('')+'</select></div></div><div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn btn-ghost btn-sm qp-receipt-cancel">Cancelar</button><button type="button" class="btn btn-yellow btn-sm qp-receipt-confirm">Emitir recibo</button></div></div>';
      const payment=panel.querySelector('.qp-receipt-payment'),amount=panel.querySelector('.qp-receipt-amount'),method=panel.querySelector('.qp-receipt-method'),submit=panel.querySelector('.qp-receipt-confirm');
      const selected=()=>options.find(p=>Number(p.id)===Number(payment.value));
      const sync=()=>{const p=selected();if(!p)return;amount.max=(p.max_cents/100).toFixed(2);amount.value=amount.max;method.value=p.method||'';method.dataset.blocked=String(!!p.method);refreshFizButtons();};
      payment.onchange=sync;sync();
      panel.querySelector('.qp-receipt-cancel').onclick=()=>{if(!fizBusy&&!paymentBusy)panel.innerHTML='';};
      submit.onclick=async()=>{
        if(submit.disabled||fizBusy||paymentBusy)return;
        const p=selected(),cents=Math.round(Number(amount.value)*100),chosen=method.value;
        if(!p||!Number.isSafeInteger(cents)||cents<=0||cents>p.max_cents||!Object.hasOwn(data.paymentMethods||{},chosen)||(p.method&&chosen!==p.method)){toast('Indique um valor e meio de pagamento válidos.','cancel');return;}
        if(!await window.duitConfirm('Emitir recibo de teste de '+fmtMoney(cents/100)+' para a fatura '+doc.number+'? Não regista outro pagamento nem envia email automaticamente.'))return;
        if(fizBusy||paymentBusy||!panel.isConnected||!submit.isConnected||billing!==data||selected()?.id!==p.id||Math.round(Number(amount.value)*100)!==cents||method.value!==chosen)return;
        fizBusy=true;refreshFizButtons();submit.textContent='A emitir…';
        try{
          await api('/api/fiz/quotes/'+Number(id)+'/receipt',{method:'POST',body:{confirm:true,invoice_id:invoiceId,payment_id:Number(p.id),receipt_cents:cents,payment_method:chosen}});
          toast('Recibo de teste emitido.','check');await loadFizInfo();
          if(state.view==='quotes')await go('quotes');
        }catch(err){toast(err.message,'cancel');await loadFizInfo();}
        finally{fizBusy=false;refreshFizButtons();if(submit.isConnected)submit.textContent='Emitir recibo';}
      };
    });
    fizResult.querySelectorAll('.qp-fiz-email').forEach(btn=>btn.onclick=async()=>{
      if(btn.disabled||fizBusy||paymentBusy)return;
      const invoiceId=Number(btn.dataset.invoice),remoteId=btn.dataset.remote;
      if(!Number.isSafeInteger(invoiceId)||invoiceId<=0||!remoteId)return;
      if(!await window.duitConfirm('Enviar ou reenviar o PDF de teste apenas ao endereço interno configurado?'))return;
      if(fizBusy||paymentBusy||!wrap.isConnected||!btn.isConnected||!billing?.config?.sandboxEmailReady)return;
      const originalLabel=btn.textContent;
      fizBusy=true;refreshFizButtons();btn.textContent='A enviar…';
      try{
        await api('/api/fiz/quotes/'+Number(id)+'/email',{method:'POST',body:{confirm:true,invoice_id:invoiceId,remote_id:remoteId}});
        toast('Email aceite pelo Resend. Consulte a entrega no histórico de faturação.','check');
        await loadFizInfo();
        if(state.view==='quotes')await go('quotes');
      }catch(err){toast(err.message,'cancel');await loadFizInfo();}
      finally{if(btn.isConnected)btn.textContent=originalLabel;fizBusy=false;refreshFizButtons();}
    });
    refreshFizButtons();
  }
  async function loadFizInfo(){
    try{
      const data=await api('/api/fiz/quotes/'+Number(id));
      if(wrap.isConnected)showFizInfo(data);
    }catch(err){
      billing=null;fizTotals.hidden=true;fizTotals.style.display='none';fizResult.textContent='';fizSummary.textContent='Faturação indisponível: '+err.message;refreshFizButtons();
    }
  }
  realOpen.onclick=async()=>{
    if(fizBusy||paymentBusy)return;
    realPanel.hidden=!realPanel.hidden;
    if(realPanel.hidden)return;
    const base='/api/fiz/real/quotes/'+Number(id);
    realPanel.innerHTML='<div class="card" style="padding:12px;margin-top:8px;border-left:3px solid #e6b800"><h4>Faturação real · FIZ</h4><div id="qr-state" role="status">A carregar…</div><div class="field"><label>NIF do cliente</label><input id="qr-nif" maxlength="9" inputmode="numeric"><small id="qr-nif-hint" class="lede"></small></div><button class="btn btn-sm" type="button" id="qr-check">Verificar cliente e séries</button><div id="qr-form"></div><div id="qr-docs"></div></div>';
    const el=x=>realPanel.querySelector('#qr-'+x),esc=x=>escapeHtml(String(x??'')),money=x=>fmtMoney(x/100);
    let fiscal=null,realData=null;
    const op=async(fn)=>{if(fizBusy||paymentBusy)return;fizBusy=true;refreshFizButtons();realPanel.querySelectorAll('button,input,select').forEach(x=>x.disabled=true);try{await fn();}catch(e){toast(e.message,'cancel');}finally{fizBusy=false;refreshFizButtons();if(realPanel.isConnected){realPanel.querySelectorAll('button,input,select').forEach(x=>x.disabled=x.dataset.blocked==='true');}}};
    const post=(path,body)=>api(base+path,{method:'POST',body:{...body,confirm:true}});
    const preview=async(invoice,remote)=>{const w=window.open('about:blank','_blank');if(!w){toast('Permita a abertura do PDF.','cancel');return;}w.opener=null;try{const p=await api(base+'/pdf?invoice_id='+invoice+'&remote_id='+encodeURIComponent(remote));w.location.href=p.url;}catch(e){w.close();toast(e.message,'cancel');}};
    const status=x=>x==='sent'?'<span class="pill ok">✓ Email enviado</span>':x==='pending'?'<span class="pill warn">Envio por confirmar</span>':'<span class="pill">Email não enviado</span>';
    async function reload(){
      const d=await api(base+'/state');if(!realPanel.isConnected)return;realData=d;
      if(d.client_nif){el('nif').value=d.client_nif;el('nif').readOnly=true;el('nif-hint').textContent='NIF da ficha do cliente. Para alterar, vá a Clientes.';el('check').textContent='Verificar cliente e séries';}else{el('nif').readOnly=false;el('nif-hint').textContent='NIF em falta. Ao guardar, fica registado na ficha do cliente.';el('check').textContent='Guardar NIF e verificar';}
      const enabled=d.config.manualEnabled;
      el('state').innerHTML='<p class="lede">'+(enabled?'Emissão fiscal real ativa · confirmação manual.':'Emissão fiscal real bloqueada · preparação de rascunhos disponível.')+'</p><p><strong>Faturado: '+money(d.billed)+'</strong> · Por faturar: '+money(d.total-d.billed-d.reserved)+' · Em preparação: '+money(d.reserved)+'</p><p class="lede">Email de envio: '+(d.billing_email?esc(d.billing_email)+(d.billing_email_custom?' · faturação':' · contacto'):'Não configurado. Edite a ficha do cliente.')+'</p>';
      const button=(action,label,invoice,remote='',blocked=false)=>'<button type="button" class="btn btn-sm" data-action="'+action+'" data-invoice="'+invoice+'" data-remote="'+esc(remote)+'" data-blocked="'+blocked+'" '+(blocked?'disabled':'')+'>'+label+'</button>';
      el('docs').innerHTML=d.documents.map(x=>{
        const canSend=enabled&&!!d.billing_email&&x.email_status!=='pending';
        let html='<div class="card" style="padding:10px;margin-top:8px"><strong>'+esc(x.number||'Rascunho de fatura')+' · '+money(x.total)+'</strong><p class="lede">'+esc(x.description)+' · '+esc(({service:'Serviço',advance:'Adiantamento',final:'Fatura final'})[x.mode]||x.mode)+' · '+esc(x.state)+'</p>';
        if(x.error)html+='<p>'+esc(x.error)+'</p>';
        if(x.state==='DRAFT')html+=button('pdf','Ver rascunho PDF',x.id,x.remote_id)+' '+button('issue','Emitir fatura real',x.id,'',!enabled);
        if(x.state==='ISSUED')html+=status(x.email_status)+ ' '+button('pdf','Ver PDF',x.id,x.remote_id)+' '+button('email',x.email_status==='sent'?'Reenviar email':'Enviar email',x.id,x.remote_id,!canSend);
        if(x.receipt_options.length){html+='<div class="field"><label>Pagamento para recibo</label><select data-payment="'+x.id+'">'+x.receipt_options.map(p=>'<option value="'+p.id+'" data-max="'+p.max_cents+'">'+esc(p.date)+' · '+esc(p.method)+' · '+money(p.max_cents)+'</option>').join('')+'</select><label>Valor do recibo (€)</label><input type="number" step="0.01" min="0.01" data-value="'+x.id+'" value="'+(x.receipt_options[0].max_cents/100).toFixed(2)+'"></div>'+button('receipt','Emitir recibo real',x.id,'',!enabled);}
        for(const r of x.receipts){html+='<div style="margin-top:8px;border-top:1px solid #eee;padding-top:8px"><strong>'+esc(r.number||'Recibo por confirmar')+' · '+money(r.total)+'</strong> '+status(r.email_status);if(r.state==='ISSUED')html+=' '+button('pdf','Ver PDF',x.id,r.remote_id)+' '+button('email',r.email_status==='sent'?'Reenviar recibo':'Enviar recibo',x.id,r.remote_id,!enabled||!d.billing_email||r.email_status==='pending');html+='</div>';}
        return html+'</div>';
      }).join('');
      el('docs').querySelectorAll('select[data-payment]').forEach(x=>x.onchange=()=>{el('docs').querySelector('[data-value="'+x.dataset.payment+'"]').value=(Number(x.selectedOptions[0].dataset.max)/100).toFixed(2);});
      el('docs').querySelectorAll('button[data-action]').forEach(b=>b.onclick=async()=>{
        if(b.disabled||fizBusy||paymentBusy)return;const x=d.documents.find(x=>x.id===Number(b.dataset.invoice));if(!x)return;const action=b.dataset.action,remote=b.dataset.remote;
        if(action==='pdf')return preview(x.id,remote);
        let payload={invoice_id:x.id};
        if(action==='issue'){if(!await window.duitConfirm('Emitir efetivamente a fatura REAL de '+money(x.total)+' para '+x.customer.name+'? Esta emissão tem validade fiscal.'))return;payload.fiscal_confirmation='EMITIR FATURA REAL';}
        if(action==='receipt'){const select=el('docs').querySelector('[data-payment="'+x.id+'"]'),v=Math.round(Number(el('docs').querySelector('[data-value="'+x.id+'"]').value)*100),p=x.receipt_options.find(o=>o.id===Number(select.value));if(!p||!Number.isSafeInteger(v)||v<=0||v>p.max_cents){toast('Valor inválido.','cancel');return;}if(!await window.duitConfirm('Emitir recibo REAL de '+money(v)+' para '+x.number+'?'))return;Object.assign(payload,{payment_id:p.id,receipt_cents:v,fiscal_confirmation:'EMITIR RECIBO REAL'});}
        if(action==='email'){if(!d.billing_email||!await window.duitConfirm('Enviar PDF real com template DUIT para '+d.billing_email+'?'))return;Object.assign(payload,{remote_id:remote,recipient:d.billing_email});}
        if(!b.isConnected)return;await op(async()=>{try{await post('/'+action,payload);toast('Operação concluída.','check');}finally{await reload();}});
      });
    }
    el('check').onclick=()=>op(async()=>{
      const nif=el('nif').value.trim();if(!/^\d{9}$/.test(nif))throw Error('Indique o NIF do cliente.');
      el('form').textContent='';
      if(!realData?.client_nif){await post('/nif',{nif});await reload();toast('NIF guardado na ficha do cliente.','check');}
      fiscal=await api(base+'/preflight');
      const f=fiscal,clients=f.customers.filter(c=>c.complete&&!c.mismatches?.length),series=f.series.filter(s=>s.receiptVerified);
      const issues=f.customers.length?f.customers.filter(c=>!c.complete||c.mismatches?.length).map(c=>esc(c.name)+': '+esc(!c.complete?'ficha fiscal incompleta no FIZ':'dados diferentes: '+c.mismatches.join(', '))).join(' · '):'Não foi encontrado um cliente com este NIF no FIZ.';
      const fiscalWarning=issues?'<p class="lede" style="color:#9a6600">'+issues+' Corrija os dados antes de faturar.</p>':'';
      el('form').innerHTML='<div style="margin:10px 0"><p class="lede">'+esc(f.company.name)+' · '+esc(f.quote.client)+'</p>'+fiscalWarning+'<div class="field"><label>Ficha fiscal FIZ</label><select id="qr-customer"><option value="">Selecionar cliente</option>'+clients.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+' · '+esc(c.nif)+' · '+esc(c.address)+'</option>').join('')+'</select><label>CAE</label><select id="qr-cae">'+f.company.cae.map(c=>'<option>'+esc(c)+'</option>').join('')+'</select><label>Série FT / RG</label><select id="qr-series">'+series.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join('')+'</select><label>Tipo de faturação</label><select id="qr-mode"><option value="service">Serviço prestado · fatura</option><option value="advance">Adiantamento recebido · fatura</option><option value="final">Fatura final com dedução de adiantamentos</option></select><label>Data da prestação do serviço</label><input id="qr-date" type="date"><label>Descrição da fatura</label><input id="qr-description" maxlength="120" value="'+esc(descEl.value)+'"><label>Valor final com IVA (€)</label><input id="qr-amount" type="number" min="0" step="0.01" value="'+(amountCents()/100||0).toFixed(2)+'"><button class="btn btn-sm" type="button" id="qr-balance">Usar saldo por faturar</button></div><label style="display:block;margin:8px 0"><input type="checkbox" id="qr-tax"> Confirmo IVA normal 23% sem retenção na fonte.</label><label style="display:block;margin:8px 0"><input type="checkbox" id="qr-external"> Confirmei que não há faturas externas deste orçamento por conciliar.</label><button class="btn btn-yellow" type="button" id="qr-prepare" '+(!clients.length||!series.length?'disabled data-blocked="true"':'')+'>Preparar fatura real</button></div>';
      if(clients.length===1)el('customer').value=clients[0].id;
      el('date').value=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      el('balance').onclick=()=>{if(realData)el('amount').value=((realData.total-realData.billed-realData.reserved)/100).toFixed(2);};
      el('mode').onchange=()=>{el('date').disabled=el('mode').value==='advance';if(el('mode').value==='final')el('balance').click();};
      el('prepare').onclick=async()=>{
        if(fizBusy||paymentBusy)return;const c=clients.find(c=>c.id===el('customer').value);if(!c){toast('Selecione a ficha fiscal.','cancel');return;}
        const gross=Math.round(Number(el('amount').value)*100);const payload={nif:c.nif,customer_id:c.id,customer_name:c.name,cae:el('cae').value,series:el('series').value,description:el('description').value.trim(),mode:el('mode').value,supply_date:el('date').value,gross_cents:gross,tax_confirmed:el('tax').checked,no_external_invoice:el('external').checked};
        if(!payload.tax_confirmed||!payload.no_external_invoice||!payload.description||!Number.isSafeInteger(gross)||gross<0){toast('Confirme os dados da fatura.','cancel');return;}
        if(!await window.duitConfirm('Criar rascunho na conta REAL do FIZ para '+c.name+' no valor de '+money(gross)+'? Não emite nem envia email.'))return;
        if(!el('prepare').isConnected)return;await op(async()=>{try{await post('/prepare',payload);toast('Rascunho preparado.','check');}finally{await reload();}});
      };
    });
    try{await reload();if(realData?.client_nif&&realPanel.isConnected)await el('check').onclick();}catch(e){el('state').textContent=e.message;}
  };
  detailBtn.onclick=()=>{if(fizBusy||paymentBusy)return;wrap.remove();duitOpenFizQuote(Number(id));};
  caeEl.onchange=refreshFizButtons;
  descEl.oninput=()=>{descEdited=true;refreshFizButtons();};
  descReset.onclick=()=>{descEdited=false;refreshFizButtons();};
  useBalanceBtn.onclick=()=>{if(useBalanceBtn.disabled)return;amtEl.value=(billing.remaining/100).toFixed(2);amtEl.dispatchEvent(new Event('input',{bubbles:true}));};
  cycleBtn.onclick=async()=>{
    if(cycleBtn.disabled||!await window.duitConfirm('Iniciar um novo ciclo de teste neste orçamento? Os documentos anteriores ficam no histórico. Não altera pagamentos reais.'))return;
    if(fizBusy||paymentBusy)return;
    fizBusy=true;refreshFizButtons();
    try{
      await api('/api/fiz/quotes/'+Number(id)+'/new-cycle',{method:'POST',body:{confirm:true,test_cycle:billing.test_cycle}});
      await loadFizInfo();toast('Novo ciclo de teste iniciado.','check');
      if(state.view==='quotes')await go('quotes');
    }catch(err){toast(err.message,'cancel');await loadFizInfo();}
    finally{fizBusy=false;refreshFizButtons();}
  };
  issueBtn.onclick=async()=>{
    if(issueBtn.disabled)return;
    const gross=amountCents(),cae=caeEl.value,cycle=billing.test_cycle,description=descEl.value.trim();
    if(!await window.duitConfirm('Emitir uma fatura de teste de '+fmtMoney(gross/100)+' (IVA incluído), apenas na Sandbox? Descrição: '+description+'. Não regista pagamento nem envia email.'))return;
    if(fizBusy||paymentBusy||gross!==amountCents()||cae!==caeEl.value||cycle!==billing?.test_cycle||description!==descEl.value.trim())return;
    fizBusy=true;refreshFizButtons();fizResult.textContent='';
    try{
      const issued=await issueQuotePaymentTestInvoice(api,Number(id),gross,cae,cycle,msg=>{fizSummary.textContent=msg;},description);
      descEdited=false;
      showFizInfo(issued);
      toast('Fatura de teste emitida: '+issued.document.number,'check');
      if(state.view==='quotes')await go('quotes');
    }catch(err){
      toast(err.message,'cancel');await loadFizInfo();
      if(billing?.reserved)fizSummary.textContent='A emissão ficou pendente. Consulte a faturação antes de repetir.';
    }finally{fizBusy=false;refreshFizButtons();}
  };
  wrap.querySelectorAll('.qp-pick-payment').forEach(b=>b.onclick=()=>{
    if(fizBusy||paymentBusy)return;
    amtEl.value=(Number(b.dataset.cents)/100).toFixed(2);
    amtEl.dispatchEvent(new Event('input',{bubbles:true}));
  });
  let syncingPayment=false;
  pctEl?.addEventListener('input',()=>{
    if(syncingPayment)return;
    syncingPayment=true;
    const pct=Number(pctEl.value||0);
    amtEl.value=pct>0?((Number(q.total||0)*pct)/100).toFixed(2):'';
    syncingPayment=false;refreshFizButtons();
  });
  amtEl?.addEventListener('input',()=>{
    if(syncingPayment)return;
    syncingPayment=true;
    const amt=Number(amtEl.value||0),total=Number(q.total||0);
    pctEl.value=amt>0&&total>0?((amt/total)*100).toFixed(2):'';
    syncingPayment=false;refreshFizButtons();
  });
  document.getElementById('quotePaymentForm').addEventListener('submit',async e=>{
    e.preventDefault();
    if(registerBtn.disabled||fizBusy||paymentBusy)return;
    paymentBusy=true;refreshFizButtons();
    try{
      await api(`/api/quotes/${id}/payments`,{method:'POST',body:{
        amount:Number(document.getElementById('qp-amount').value||0),
        paid_at:document.getElementById('qp-date').value||null,
        method:document.getElementById('qp-method').value||null,
        note:document.getElementById('qp-note').value.trim()||null
      }});
      toast('Pagamento registado.','check');
      document.getElementById('modal-quote-payments')?.remove();
      await openQuotePayments(id);
      go('quotes');
    }catch(err){toast(err.message,'cancel')}
    finally{paymentBusy=false;refreshFizButtons();}
  });
  refreshFizButtons();loadFizInfo();
}

async function deleteQuotePayment(quoteId,paymentId){
  if(!await window.duitConfirm('Apagar este pagamento?'))return;
  try{
    await api(`/api/quotes/${quoteId}/payments/${paymentId}`,{method:'DELETE'});
    document.getElementById('modal-quote-payments')?.remove();
    await openQuotePayments(quoteId);
    go('quotes');
  }catch(err){toast(err.message,'cancel')}
}

async function resendQuote(id) {
  if (!await window.duitConfirm('Reenviar este orçamento ao cliente? O motivo de rejeição anterior será limpo e o estado volta a "enviado".')) return;
  try {
    await api(`/api/quotes/${id}/resend`, { method: 'POST' });
    toast('Orçamento reenviado ao cliente.', 'check');
    go('quotes');
  } catch (err) { toast(err.message, 'cancel'); }
}

function openNewQuote() {
  const sel = document.getElementById('q-user');
  sel.innerHTML = state.clients.map(c => `<option value="${c.id}">${escapeHtml(clientOptionLabel(c))}</option>`).join('');
  sel.disabled = false;
  const today = new Date(); const thirty = new Date(Date.now() + 30*86400000);
  document.getElementById('modal-quote-title').textContent = 'Novo orçamento';
  document.getElementById('q-submit').textContent = 'Guardar orçamento';
  document.getElementById('q-id').value = '';
  document.getElementById('q-number').value = `${today.getFullYear()}-${String(Math.floor(Math.random()*900+100))}`;
  document.getElementById('q-valid').value = thirty.toISOString().slice(0,10);
  document.getElementById('q-title').value = '';
  document.getElementById('q-description').value = '';
  document.getElementById('q-items').innerHTML = '';
  const statusWrap = document.getElementById('q-status-wrap');
  if (statusWrap) statusWrap.style.display = 'none';
  const rejWrap = document.getElementById('q-rejection-wrap');
  if (rejWrap) rejWrap.style.display = 'none';
  const resendBtn = document.getElementById('q-resend-btn');
  if (resendBtn) resendBtn.style.display = 'none';

  // Reset toggle prospect/cliente — por defeito cliente existente
  setQuoteRecipientMode('client');
  ['q-prospect-name','q-prospect-email','q-prospect-company','q-prospect-phone'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  // Em edição não permitimos mudar o destinatário; em "novo" sim.
  const togWrap = document.getElementById('q-recipient-toggle-wrap');
  if (togWrap) togWrap.style.display = '';
  // Esconde a info-box que possa ter ficado de uma edição anterior
  const infoBox = document.getElementById('q-recipient-info');
  if (infoBox) infoBox.style.display = 'none';
  document.getElementById('q-user').disabled = false;

  addQuoteItem();
  recomputeQuoteTotals();
  openModal('modal-quote');
}

function setQuoteRecipientMode(mode) {
  const isProspect = mode === 'prospect';
  document.getElementById('q-user-wrap').style.display = isProspect ? 'none' : '';
  document.getElementById('q-prospect-wrap').style.display = isProspect ? '' : 'none';
  document.getElementById('q-user').required = !isProspect;
  ['q-prospect-name','q-prospect-email'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.required = isProspect;
  });
  // Atualiza o botão segmentado
  document.querySelectorAll('#q-recipient-toggle-wrap .seg-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.mode === mode);
  });
  state._quoteMode = mode;
}

async function openEditQuote(id) {
  let full;
  try { full = await api(`/api/quotes/${id}`); }
  catch (err) { toast(err.message, 'cancel'); return; }

  // Em edição o destinatário nunca muda — escondemos o toggle prospect/cliente.
  const togWrap = document.getElementById('q-recipient-toggle-wrap');
  if (togWrap) togWrap.style.display = 'none';

  const isProspect = full.client_is_prospect === 1;
  state._quoteMode = isProspect ? 'prospect' : 'client';

  // Mostra a info do destinatário em read-only (numa caixa) em vez do dropdown
  // — independentemente de ser cliente ou prospect, o destinatário não é editável aqui.
  document.getElementById('q-user-wrap').style.display = 'none';
  document.getElementById('q-prospect-wrap').style.display = 'none';
  document.getElementById('q-user').required = false;
  ['q-prospect-name','q-prospect-email'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.required = false;
  });

  // Injecta uma "card" informativa do destinatário no topo do form.
  let infoBox = document.getElementById('q-recipient-info');
  if (!infoBox) {
    infoBox = document.createElement('div');
    infoBox.id = 'q-recipient-info';
    infoBox.style = 'padding:10px 14px; background:var(--bg-2); border-radius:10px; margin-bottom:12px; font-size:13px; line-height:1.5;';
    const userWrap = document.getElementById('q-user-wrap');
    userWrap.parentNode.insertBefore(infoBox, userWrap);
  }
  infoBox.innerHTML = `
    <div class="eyebrow" style="margin-bottom:4px;">${isProspect ? 'Prospect (sem conta ativa)' : 'Cliente'}</div>
    <div><strong>${escapeHtml(clientAccountLabel(full))}</strong>${clientContactLabel(full) ? ' · ' + escapeHtml(clientContactLabel(full)) : ''}</div>
    <div style="color:var(--muted); font-size:12px;">${escapeHtml(full.client_email || '')}${full.client_phone ? ' · ' + escapeHtml(full.client_phone) : ''}</div>
  `;
  infoBox.style.display = '';

  // Mantemos um valor "fantasma" no select para não falhar no submit (mesmo que ignorado).
  const sel = document.getElementById('q-user');
  sel.innerHTML = `<option value="${full.user_id}">${escapeHtml(full.client_company || full.client_name || '')}</option>`;
  sel.value = full.user_id;
  sel.disabled = true;
  document.getElementById('modal-quote-title').textContent = `Editar orçamento ${full.number || ''}`.trim();
  document.getElementById('q-submit').textContent = 'Guardar alterações';
  document.getElementById('q-id').value = full.id;
  document.getElementById('q-number').value = full.number || '';
  document.getElementById('q-valid').value = full.valid_until ? String(full.valid_until).slice(0,10) : '';
  document.getElementById('q-title').value = full.title || '';
  document.getElementById('q-description').value = full.description || '';
  const statusWrap = document.getElementById('q-status-wrap');
  if (statusWrap) {
    statusWrap.style.display = '';
    document.getElementById('q-status').value = full.status || 'draft';
  }

  // Mostrar motivo de rejeição se existir
  const rejWrap = document.getElementById('q-rejection-wrap');
  const rejText = document.getElementById('q-rejection-text');
  if (rejWrap && rejText) {
    if (full.status === 'rejected' && full.rejection_reason) {
      rejText.textContent = full.rejection_reason;
      rejWrap.style.display = '';
    } else {
      rejWrap.style.display = 'none';
    }
  }

  // Botão de reenvio só aparece para orçamentos rejeitados
  const resendBtn = document.getElementById('q-resend-btn');
  if (resendBtn) resendBtn.style.display = full.status === 'rejected' ? '' : 'none';

  document.getElementById('q-items').innerHTML = '';
  const items = Array.isArray(full.items) ? full.items : [];
  if (items.length === 0) addQuoteItem();
  else items.forEach(it => {
    addQuoteItem();
    const rows = document.querySelectorAll('#q-items .quote-item');
    const row = rows[rows.length - 1];
    row.querySelector('.q-label').value = it.label || '';
    row.querySelector('.q-detail').value = it.detail || '';
    row.querySelector('.q-amount').value = it.amount ?? 0;
  });
  recomputeQuoteTotals();
  openModal('modal-quote');
}

function addQuoteItem() {
  const wrap = document.getElementById('q-items');
  const row = document.createElement('div');
  row.className = 'quote-item';
  row.style = 'padding:8px 0; border-bottom:1px solid var(--line-2); gap:8px; display:flex; flex-wrap:wrap;';
  row.innerHTML = `
    <input placeholder="Linha" class="q-label" style="flex:2; min-width:160px;">
    <input placeholder="Detalhe" class="q-detail" style="flex:3; min-width:160px;">
    <input type="number" step="0.01" placeholder="€ s/ IVA" class="q-amount" style="flex:1; min-width:100px;" oninput="recomputeQuoteTotals()">
    <button type="button" class="btn btn-icon" onclick="this.parentElement.remove(); recomputeQuoteTotals()" title="Remover">${svg('trash')}</button>
  `;
  wrap.appendChild(row);
}

function recomputeQuoteTotals() {
  const rows = document.querySelectorAll('#q-items .quote-item .q-amount');
  let subtotal = 0;
  rows.forEach(input => {
    const v = parseFloat(input.value);
    if (!isNaN(v)) subtotal += v;
  });
  const iva = +(subtotal * 0.23).toFixed(2);
  const total = +(subtotal + iva).toFixed(2);
  const elSub = document.getElementById('q-subtotal');
  const elIva = document.getElementById('q-iva');
  const elTotal = document.getElementById('q-total');
  if (elSub) elSub.textContent = fmtMoney(subtotal);
  if (elIva) elIva.textContent = fmtMoney(iva);
  if (elTotal) elTotal.textContent = fmtMoney(total);
}

async function resendQuoteFromModal() {
  const id = document.getElementById('q-id').value;
  if (!id) return;
  if (!await window.duitConfirm('Reenviar este orçamento ao cliente? O motivo de rejeição será limpo e o estado volta a "enviado".')) return;
  try {
    await api(`/api/quotes/${id}/resend`, { method: 'POST' });
    toast('Orçamento reenviado ao cliente.', 'check');
    closeModal('modal-quote');
    go('quotes');
  } catch (err) { toast(err.message, 'cancel'); }
}

/* =========================================================================
   FATURAS
   ========================================================================= */
async function viewInvoices(main) {
  const rows = await api('/api/invoices');
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Finanças</div>
        <h1>Faturas</h1>
        <p class="lede">Emissão de faturas e acompanhamento de pagamentos.</p>
      </div>
      <div class="page-head-actions">
        <button class="btn btn-yellow" onclick="openNewInvoice()">${svg('plus')} Nova fatura</button>
      </div>
    </div>
    <div class="card table-card">
      ${rows.length === 0 ? `<div class="empty">Sem faturas.</div>` : `
        <table class="table">
          <thead><tr><th>Nº</th><th>Cliente</th><th>Descrição</th><th>Data</th><th>Valor</th><th>Estado</th></tr></thead>
          <tbody>
            ${rows.map(i => `
              <tr>
                <td><strong>${i.number}</strong></td>
                <td><strong>${escapeHtml(clientAccountLabel(i))}</strong>${clientContactLabel(i) ? `<div style="font-size:11px;color:var(--muted)">${escapeHtml(clientContactLabel(i))}</div>` : ''}</td>
                <td>${escapeHtml(i.description)}</td>
                <td>${fmtDate(i.issued_at)}</td>
                <td><strong>${fmtMoney(i.amount)}</strong></td>
                <td>${statusPill(i.status)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `}
    </div>
  `;
}

function openNewInvoice() {
  const sel = document.getElementById('i-user');
  sel.innerHTML = state.clients.map(c => `<option value="${c.id}">${escapeHtml(clientOptionLabel(c))}</option>`).join('');
  const today = new Date();
  document.getElementById('i-number').value = `${today.getFullYear()}/${String(Math.floor(Math.random()*900+100))}`;
  openModal('modal-invoice');
}

/* =========================================================================
   CANCELAMENTOS
   ========================================================================= */
async function viewCancels(main) {
  const rows = await api('/api/cancellations');
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Queue</div>
        <h1>Pedidos de cancelamento</h1>
        <p class="lede">Decida se aprova, pausa ou recusa. O cliente é notificado por email em qualquer caso.</p>
      </div>
    </div>
    <div class="grid" style="gap:14px;">
      ${rows.length === 0 ? `<div class="empty">Sem pedidos.</div>` : rows.map(c => {
        const items = Array.isArray(c.items) ? c.items : [];
        const partial = items.length > 0;  // todos os pedidos novos têm items; só os legados não.
        const itemsTotalCount = items.length;
        return `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:14px; flex-wrap:wrap;">
            <div style="flex:1; min-width:260px;">
              <div style="font-family:'Clash Display'; font-size:22px;">${escapeHtml(clientAccountLabel(c))}</div>
              <div style="color:var(--muted); font-size:13px; margin-bottom:10px;">${clientContactLabel(c) ? escapeHtml(clientContactLabel(c)) : ''}${c.client_email ? (clientContactLabel(c) ? ' · ' : '') + escapeHtml(c.client_email) : ''}</div>

              <div style="padding:10px 14px; background:var(--bg-2); border-radius:10px; margin-bottom:10px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
                  <div style="font-weight:500; font-size:14px;">${escapeHtml(c.service_name)}</div>
                  ${partial ? `<span class="pill warn" style="font-size:11px;">cancelar ${itemsTotalCount} de ${escapeHtml(c.service_name)}</span>` : ''}
                </div>
                ${partial ? `
                  <div style="font-size:12px; color:var(--muted); margin-bottom:6px;">Serviços a cancelar:</div>
                  <ul style="margin:0; padding-left:18px; font-size:13px; line-height:1.55;">
                    ${items.map(it => `
                      <li>
                        <strong>${escapeHtml(it.label || '—')}</strong>
                        <span style="color:var(--muted);"> · ${fmtMoney(it.price || 0)}/${it.period || 'mês'}</span>
                      </li>
                    `).join('')}
                  </ul>
                ` : `
                  <div style="font-size:12px; color:var(--muted);">${fmtMoney(c.service_price || 0)}/${c.service_period || 'mês'}</div>
                `}
                <div style="font-size:11px; color:var(--muted); margin-top:8px;">pedido em ${fmtDateTime(c.created_at)}</div>
              </div>

              <div style="font-size:13px; margin-bottom:4px;"><strong>Razão:</strong> ${escapeHtml(c.reason || '—')}</div>
              ${c.comment ? `<div style="font-size:13px; color:var(--muted);">"${escapeHtml(c.comment)}"</div>` : ''}
            </div>
            <div style="display:flex; flex-direction:column; gap:6px; min-width:180px;">
              ${statusPill(c.status)}
              ${c.status === 'pending' ? `
                <button class="btn btn-yellow btn-sm" onclick="decideCancel(${c.id},'approved')">${svg('check')} Aprovar</button>
                <button class="btn btn-ghost btn-sm" onclick="decideCancel(${c.id},'paused')">Oferecer pausa</button>
                <button class="btn btn-ghost btn-sm" onclick="decideCancel(${c.id},'rejected')">Recusar</button>
              ` : `<span style="font-size:11px; color:var(--muted); text-align:right;">Decidido ${fmtDateTime(c.decided_at)}</span>`}
            </div>
          </div>
        </div>
      `;}).join('')}
    </div>
  `;
}

async function decideCancel(id, status) {
  try {
    await api(`/api/cancellations/${id}`, { method: 'PATCH', body: { status } });
    toast(status === 'approved' ? 'Cancelamento aprovado.' :
          status === 'paused'   ? 'Pausa proposta ao cliente.' :
                                  'Pedido recusado.');
    go('cancels');
  } catch (err) { toast(err.message, 'cancel'); }
}

/* =========================================================================
   SUPORTE
   ========================================================================= */
async function viewSupport(main) {
  const tickets = await api('/api/tickets');
  const unreadCount = tickets.filter(t => t.unread_count > 0).length;
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Atendimento</div>
        <h1>Suporte</h1>
        <p class="lede">Tickets dos clientes. ${unreadCount > 0 ? `Há ${unreadCount} ticket${unreadCount === 1 ? '' : 's'} com mensagens novas por ler.` : 'Tudo lido — bom trabalho.'}</p>
      </div>
    </div>
    <div class="card table-card">
      ${tickets.length === 0 ? `<div class="empty">Caixa limpa.</div>` : tickets.map(t => `
        <div class="project-row" onclick="openTicket(${t.id})" style="cursor:pointer; ${t.unread_count > 0 ? 'background:rgba(255,59,48,0.06);' : ''}">
          <div style="flex:1; min-width:240px;">
            <div class="project-title" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span>${escapeHtml(t.subject)}</span>
              ${t.unread_count > 0 ? `<span class="badge-alert" title="${t.unread_count} mensagem(ns) por ler">${t.unread_count}</span>` : ''}
            </div>
            <div class="project-meta">${escapeHtml(clientAccountLabel(t))}${clientContactLabel(t) ? ' · ' + escapeHtml(clientContactLabel(t)) : ''} · ${fmtDateTime(t.updated_at)} · ${t.message_count} ${t.message_count === 1 ? 'mensagem' : 'mensagens'}</div>
          </div>
          ${priorityPill(t.priority)}
          ${statusPill(t.status)}
        </div>
      `).join('')}
    </div>
  `;
}

async function openTicket(id) {
  const t = await api(`/api/tickets/${id}`);
  state.currentTicket = t;
  const main = document.getElementById('main');
  main.innerHTML = `
    <div class="page-head">
      <div>
        <button class="btn btn-ghost btn-sm" onclick="go('support')">← Voltar</button>
        <h1 style="margin-top:8px;">${escapeHtml(t.subject)}</h1>
        <p class="lede">${escapeHtml(clientAccountLabel(t))}${clientContactLabel(t) ? ' · ' + escapeHtml(clientContactLabel(t)) : ''} · ${escapeHtml(t.client_email)} · ${priorityPill(t.priority)}</p>
      </div>
      <div style="display:flex; gap:6px;">
        <select onchange="setTicketStatus(${t.id}, this.value)" style="padding:8px; border:1px solid var(--line); border-radius:10px;">
          <option value="open"        ${t.status === 'open' ? 'selected' : ''}>Aberto</option>
          <option value="in_progress" ${t.status === 'in_progress' ? 'selected' : ''}>Em curso</option>
          <option value="closed"      ${t.status === 'closed' ? 'selected' : ''}>Fechado</option>
        </select>
      </div>
    </div>
    <div class="card">
      <div class="thread">
        ${t.messages.map((m, i) => {
          const prev = t.messages[i - 1];
          const sameSender = prev && prev.user_id === m.user_id
            && (new Date(m.created_at) - new Date(prev.created_at)) < 5 * 60 * 1000;
          const mine = m.author_role === 'admin';
          return `
            <div class="bubble ${mine ? 'mine' : ''}">
              ${sameSender ? '' : `<div class="author">${escapeHtml(m.author_name)} · ${fmtDateTime(m.created_at)}</div>`}
              <div>${escapeHtml(m.body).replace(/\n/g,'<br>')}</div>
            </div>
          `;
        }).join('')}
      </div>
      ${t.status !== 'closed' ? `
        <form id="msgForm" style="margin-top:20px;">
          <div class="field"><label>Responder</label><textarea id="msg-body" rows="3" required placeholder="Escreva a resposta..."></textarea></div>
          <div class="modal-actions"><button class="btn btn-yellow" type="submit">Enviar ${svg('arrow')}</button></div>
        </form>
      ` : ''}
    </div>
  `;
}

async function setTicketStatus(id, status) {
  try {
    await api(`/api/tickets/${id}`, { method: 'PATCH', body: { status } });
    toast('Estado atualizado.');
    await openTicket(id);
  } catch (err) { toast(err.message, 'cancel'); }
}

/* =========================================================================
   NOTIFICAÇÕES
   ========================================================================= */
/* =========================================================================
   META ADS — gestão de campanhas, conjuntos e anúncios (Facebook/Instagram).
   Todas as listas (produto/objetivo/público/segmentação/formato/país/temperatura)
   são geridas dinamicamente na secção "Vocabulário".
   ========================================================================= */
async function ensureAdVocab() {
  if (!state.adVocab) {
    try { state.adVocab = await api('/api/ad-vocabularies'); }
    catch (e) { state.adVocab = {}; }
  }
  return state.adVocab;
}

async function ensureAdAreas() {
  if (!state.adAreas) {
    try {
      const rows = await api('/api/crm/prospect-sectors');
      state.adAreas = Array.isArray(rows) ? rows.map(x => x.sector).filter(Boolean) : [];
    } catch (e) { state.adAreas = []; }
  }
  return state.adAreas;
}
function adAreaOptions(selected) {
  const list = state.adAreas || [];
  let html = '<option value="">— sem área —</option>';
  let found = false;
  for (const area of list) {
    const sel = area === selected ? 'selected' : '';
    if (sel) found = true;
    html += `<option value="${escapeHtml(area)}" ${sel}>${escapeHtml(area)}</option>`;
  }
  if (selected && !found) {
    html = `<option value="${escapeHtml(selected)}" selected>${escapeHtml(selected)} (descontinuada)</option>` + html;
  }
  return html;
}
function vocabOptions(category, selected) {
  const list = (state.adVocab && state.adVocab[category]) || [];
  if (list.length === 0) return `<option value="">— sem opções (vá a Vocabulário) —</option>`;
  let html = '';
  let found = false;
  for (const v of list) {
    const sel = v.value === selected ? 'selected' : '';
    if (sel) found = true;
    html += `<option value="${escapeHtml(v.value)}" ${sel}>${escapeHtml(v.value)}</option>`;
  }
  // Se o valor guardado não estiver na lista atual, mostra-o como opção extra
  if (selected && !found) {
    html = `<option value="${escapeHtml(selected)}" selected>${escapeHtml(selected)} (descontinuado)</option>` + html;
  }
  return html;
}

async function viewMetaAds(main) {
  let rows = [];
  try { rows = await api('/api/ad-campaigns'); }
  catch (e) { main.innerHTML = `<div class="empty">Erro: ${escapeHtml(e.message)}</div>`; return; }
  state.adCampaigns = rows;
  await ensureClientsLoaded();
  await ensureAdVocab();
  await ensureAdAreas();

  // Totais agregados — apenas campanhas ativas contam para os KPIs do topo.
  const activeRows = rows.filter(c => c.status === 'active');
  const totalBudget  = activeRows.reduce((t, c) => t + (Number(c.budget) || 0), 0);
  const totalSpent   = activeRows.reduce((t, c) => t + (Number(c.spent) || 0), 0);
  const totalClicks  = activeRows.reduce((t, c) => t + (Number(c.clicks) || 0), 0);
  const avgCpc       = totalClicks > 0 ? totalSpent / totalClicks : 0;

  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Performance</div>
        <h1>Meta Ads</h1>
        <p class="lede">Gestão de campanhas no Facebook e Instagram — nomenclatura automática, orçamento previsto vs. gasto, e estatísticas por anúncio.</p>
      </div>
      <div class="page-head-actions">
        <button class="btn btn-ghost" onclick="openVocabEditor()">${svg('edit')} Vocabulário</button>
        <button class="btn btn-yellow" onclick="openNewAdCampaign()">${svg('plus')} Nova campanha</button>
      </div>
    </div>

    <div class="grid g-4" style="margin-bottom:14px;">
      <div class="card stat y">
        <div class="eyebrow">Campanhas ativas</div>
        <div class="value">${activeRows.length}</div>
        <div class="delta">${rows.length - activeRows.length} inativas no histórico</div>
      </div>
      <div class="card stat">
        <div class="eyebrow">Orçamento total</div>
        <div class="value">${fmtMoney(totalBudget)}</div>
        <div class="delta">apenas ativas</div>
      </div>
      <div class="card stat">
        <div class="eyebrow">Gasto total</div>
        <div class="value">${fmtMoney(totalSpent)}</div>
        <div class="delta">${totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) + '% do orçamento' : '—'}</div>
      </div>
      <div class="card stat">
        <div class="eyebrow">CPC médio</div>
        <div class="value">${fmtMoney(avgCpc)}</div>
        <div class="delta">${totalClicks.toLocaleString('pt-PT')} cliques · ativas</div>
      </div>
    </div>

    ${rows.length === 0 ? `
      <div class="card"><div class="empty" style="padding:40px 0;">
        Ainda não tem campanhas registadas. Use o botão acima para criar a primeira.
      </div></div>
    ` : `
      <div class="card table-card">
        <table class="table">
          <thead><tr>
            <th>Campanha</th>
            <th>Cliente</th>
            <th>Objetivo</th>
            <th>Estado</th>
            <th>Orçamento</th>
            <th>Gasto</th>
            <th>Cliques</th>
            <th>CPC</th>
            <th></th>
          </tr></thead>
          <tbody>
            ${rows.map(c => `
              <tr class="interactive" onclick="openMetaAdDetail(${c.id})">
                <td>
                  <div style="font-weight:500;">${escapeHtml(c.produto)}</div>
                  <div style="font-size:11px; color:var(--muted); font-family:monospace; word-break:break-all;">${escapeHtml(c.nomenclature || '')}</div>
                </td>
                <td>${escapeHtml(c.empresa)}</td>
                <td><span class="pill">${escapeHtml(c.objetivo)}</span></td>
                <td>
                  ${c.status === 'active'
                    ? '<span class="pill ok">Ativa</span>'
                    : '<span class="pill muted">Inativa</span>'}
                </td>
                <td>${fmtMoney(c.budget)}</td>
                <td><strong>${fmtMoney(c.spent || 0)}</strong></td>
                <td>${(c.clicks || 0).toLocaleString('pt-PT')}</td>
                <td>${c.cpc != null ? fmtMoney(c.cpc) : '—'}</td>
                <td style="text-align:right; white-space:nowrap;">
                  <button class="btn btn-icon" title="${c.status === 'active' ? 'Marcar como inativa' : 'Reativar campanha'}" onclick="event.stopPropagation(); toggleAdCampaignStatus(${c.id})">${c.status === 'active' ? '⏸' : '▶'}</button>
                  <button class="btn btn-icon" title="Editar campanha" onclick="event.stopPropagation(); openEditAdCampaign(${c.id})">${svg('edit')}</button>
                  <button class="btn btn-icon" title="Apagar" onclick="event.stopPropagation(); deleteAdCampaign(${c.id}, '${escapeHtml(c.produto).replace(/'/g,"\\'")}')">${svg('trash')}</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `}
  `;
}

async function openMetaAdDetail(id) {
  state._currentCampaignId = id;
  state.view = 'metaads-detail';
  setActive();
  const main = document.getElementById('main');
  main.innerHTML = `<div class="empty">A carregar campanha…</div>`;
  try { await viewMetaAdDetail(main, id); }
  catch (e) { main.innerHTML = `<div class="empty">Erro: ${escapeHtml(e.message)}</div>`; }
}

async function viewMetaAdDetail(main, id) {
  if (!id) { main.innerHTML = '<div class="empty">Campanha não encontrada.</div>'; return; }
  let c;
  try { c = await api(`/api/ad-campaigns/${id}`); }
  catch (e) { main.innerHTML = `<div class="empty">Erro: ${escapeHtml(e.message)}</div>`; return; }
  state._currentCampaign = c;

  const budget = Number(c.budget) || 0;
  const spent  = Number(c.spent) || 0;
  const clicks = Number(c.clicks) || 0;
  const remaining = +(budget - spent).toFixed(2);
  const pct = budget > 0 ? Math.round((spent / budget) * 100) : 0;

  main.innerHTML = `
    <div class="page-head">
      <div>
        <button class="btn btn-ghost btn-sm" onclick="go('metaads')">← Voltar</button>
        <h1 style="margin-top:8px;">${escapeHtml(c.produto)}</h1>
        <p class="lede">${escapeHtml(c.empresa)}${c.area ? ' · ' + escapeHtml(c.area) : ''} · ${escapeHtml(c.objetivo)} · ${escapeHtml(capitalize(c.temperatura))} · ${escapeHtml(c.country || '')}</p>
      </div>
      <div class="page-head-actions">
        <button class="btn btn-ghost btn-sm" onclick="openEditAdCampaign(${c.id})">${svg('edit')} Editar campanha</button>
        <button class="btn btn-yellow" onclick="openNewAdSet(${c.id})">${svg('plus')} Novo conjunto</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:14px;">
      <div class="eyebrow" style="margin-bottom:6px;">Nomenclatura da campanha</div>
      <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
        <code style="background:var(--bg-2); padding:8px 12px; border-radius:8px; font-size:13px; word-break:break-all; flex:1; min-width:0;">${escapeHtml(c.nomenclature)}</code>
        <button class="btn btn-ghost btn-sm" onclick="copyToClipboard('${escapeHtml(c.nomenclature).replace(/'/g, "\\'")}')">Copiar</button>
      </div>
    </div>

    <div class="grid g-4" style="margin-bottom:18px;">
      <div class="card stat y">
        <div class="eyebrow">Orçamento</div>
        <div class="value">${fmtMoney(budget)}</div>
        <div class="delta">previsto</div>
      </div>
      <div class="card stat">
        <div class="eyebrow">Gasto</div>
        <div class="value">${fmtMoney(spent)}</div>
        <div class="delta">${pct}% do orçamento</div>
      </div>
      <div class="card stat">
        <div class="eyebrow">Restante</div>
        <div class="value">${fmtMoney(remaining)}</div>
        <div class="delta">${remaining < 0 ? 'em excesso' : 'disponível'}</div>
      </div>
      <div class="card stat">
        <div class="eyebrow">CPC</div>
        <div class="value">${c.cpc != null ? fmtMoney(c.cpc) : '—'}</div>
        <div class="delta">${clicks.toLocaleString('pt-PT')} cliques · CTR ${c.ctr != null ? c.ctr.toFixed(2) + '%' : '—'}</div>
      </div>
    </div>

    ${c.sets.length === 0 ? `
      <div class="card"><div class="empty" style="padding:40px 0;">
        Sem conjuntos de anúncios. Crie o primeiro para começar a registar anúncios.
      </div></div>
    ` : c.sets.map(s => `
      <div class="card" style="margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:14px; flex-wrap:wrap; margin-bottom:14px;">
          <div style="flex:1; min-width:240px;">
            <div style="font-family:'Clash Display'; font-size:18px;">Conjunto · ${escapeHtml(s.audience_name)} · ${escapeHtml(s.segmentation)}</div>
            <div style="display:flex; align-items:center; gap:8px; margin-top:6px;">
              <code style="background:var(--bg-2); padding:4px 8px; border-radius:6px; font-size:12px;">${escapeHtml(s.nomenclature)}</code>
              <button class="btn btn-icon" title="Copiar" onclick="copyToClipboard('${escapeHtml(s.nomenclature).replace(/'/g, "\\'")}')">${svg('chat')}</button>
            </div>
            <div style="font-size:12px; color:var(--muted); margin-top:6px;">
              ${s.ads.length} anúncio(s)
            </div>
          </div>
          <div style="display:flex; gap:6px;">
            <button class="btn btn-ghost btn-sm" onclick="openNewAdCreative(${s.id})">${svg('plus')} Novo anúncio</button>
            <button class="btn btn-icon" title="Editar conjunto" onclick="openEditAdSet(${s.id})">${svg('edit')}</button>
            <button class="btn btn-icon" title="Apagar conjunto" onclick="deleteAdSet(${s.id})">${svg('trash')}</button>
          </div>
        </div>

        ${s.ads.length === 0 ? `
          <div class="empty" style="padding:20px 0; font-size:13px;">Sem anúncios neste conjunto.</div>
        ` : `
          <table class="table" style="margin:0 -16px;">
            <thead><tr>
              <th>Anúncio</th>
              <th>Nomenclatura</th>
              <th></th>
            </tr></thead>
            <tbody>
              ${s.ads.map(a => `
                <tr>
                  <td>
                    <div style="font-weight:500;">${escapeHtml(a.formato)} · variação ${a.variacao}</div>
                  </td>
                  <td style="font-family:monospace; font-size:12px;">${escapeHtml(a.nomenclature)}
                    <button class="btn btn-icon" title="Copiar" onclick="copyToClipboard('${escapeHtml(a.nomenclature).replace(/'/g, "\\'")}')">${svg('chat')}</button>
                  </td>
                  <td style="text-align:right; white-space:nowrap;">
                    <button class="btn btn-icon" title="Editar" onclick="openEditAdCreative(${a.id})">${svg('edit')}</button>
                    <button class="btn btn-icon" title="Apagar" onclick="deleteAdCreative(${a.id})">${svg('trash')}</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `}
      </div>
    `).join('')}
  `;
}

async function ensureClientsLoaded() {
  if (!Array.isArray(state.clients) || state.clients.length === 0) {
    try { state.clients = await api('/api/clients'); }
    catch (e) { state.clients = []; }
  }
}
function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }

async function openNewAdCampaign() {
  await ensureClientsLoaded();
  await ensureAdVocab();
  await ensureAdAreas();
  const now = new Date();
  state._editingCampaignId = null;
  showAdCampaignModal({
    user_id: state.clients[0]?.id || '',
    produto: (state.adVocab.produto || [])[0]?.value || '',
    area: '',
    objetivo: (state.adVocab.objetivo || [])[0]?.value || '',
    temperatura: (state.adVocab.temperatura || [])[1]?.value || 'morno',
    country: (state.adVocab.pais || [])[0]?.value || 'Portugal',
    ref_year: now.getFullYear(), ref_month: now.getMonth()+1, ref_day: now.getDate(),
    budget: 0, starts_at: '', ends_at: '',
    impressions: '', clicks: '', ctr: '', cpc: '', spent: '',
    notes: '',
  });
}

async function openEditAdCampaign(id) {
  await ensureClientsLoaded();
  await ensureAdVocab();
  await ensureAdAreas();
  let c;
  try { c = await api(`/api/ad-campaigns/${id}`); }
  catch (err) { toast(err.message, 'cancel'); return; }
  state._editingCampaignId = id;
  showAdCampaignModal(c);
}

function showAdCampaignModal(c) {
  const wrap = document.getElementById('modal-adcampaign-root');
  wrap.innerHTML = `
    <div class="overlay open" id="modal-adcampaign">
      <div class="modal wide">
        <h3>${state._editingCampaignId ? 'Editar campanha' : 'Nova campanha Meta'}</h3>
        <form id="adCampaignForm">
          <div class="grid g-2" style="gap:12px;">
            <div class="field"><label>Cliente</label>
              <select id="adc-user" required>
                ${state.clients.map(cl => `<option value="${cl.id}" ${cl.id === c.user_id ? 'selected' : ''}>${escapeHtml(clientOptionLabel(cl))}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Área</label>
              <select id="adc-area">${adAreaOptions(c.area || '')}</select>
            </div>
          </div>
          <div class="grid g-2" style="gap:12px;">
            <div class="field"><label>Produto / âmbito</label>
              <select id="adc-produto" required>${vocabOptions('produto', c.produto)}</select>
            </div>
            <div class="field"><label>Objetivo</label>
              <select id="adc-objetivo">${vocabOptions('objetivo', c.objetivo)}</select>
            </div>
          </div>
          <div class="grid g-2" style="gap:12px;">
            <div class="field"><label>Temperatura</label>
              <select id="adc-temp">${vocabOptions('temperatura', c.temperatura)}</select>
            </div>
            <div class="field"><label>País</label>
              <select id="adc-country">${vocabOptions('pais', c.country || 'Portugal')}</select>
            </div>
          </div>
          <div class="field"><label>Orçamento previsto (€)</label>
              <input id="adc-budget" type="number" step="0.01" value="${Number(c.budget || 0)}">
            </div>
          <div class="grid g-2" style="gap:12px;">
            <div class="field"><label>Data início</label>
              <input id="adc-start" type="date" value="${(c.starts_at || '').slice(0,10)}">
            </div>
            <div class="field"><label>Data fim</label>
              <input id="adc-end" type="date" value="${(c.ends_at || '').slice(0,10)}">
            </div>
          </div>
          <div class="grid g-2" style="gap:12px;">
            <div class="field"><label>Data referência (dia)</label>
              <input id="adc-day" type="number" min="1" max="31" value="${c.ref_day}">
            </div>
            <div class="field"><label>Mês</label>
              <input id="adc-month" type="number" min="1" max="12" value="${c.ref_month}">
            </div>
          </div>
          <input type="hidden" id="adc-year" value="${c.ref_year}">

          ${state._editingCampaignId ? `
            <hr style="border:none; border-top:1px solid var(--line); margin:16px 0;">
            <h4 style="margin:0 0 6px 0;">Estatísticas da campanha</h4>
            <p style="font-size:12px; color:var(--muted); margin-bottom:10px;">
              Preencha no fim da campanha com os números do Meta Ads Manager. O CTR e o CPC calculam-se automaticamente se forem deixados em branco.
            </p>
            <div class="grid g-2" style="gap:12px;">
              <div class="field"><label>Impressões</label>
                <input id="adc-imp" type="number" min="0" value="${c.impressions ?? ''}">
              </div>
              <div class="field"><label>Cliques</label>
                <input id="adc-clicks" type="number" min="0" value="${c.clicks ?? ''}">
              </div>
            </div>
            <div class="grid g-2" style="gap:12px;">
              <div class="field"><label>CTR (%)</label>
                <input id="adc-ctr" type="number" step="0.01" placeholder="auto" value="${c.ctr ?? ''}">
              </div>
              <div class="field"><label>CPC (€)</label>
                <input id="adc-cpc" type="number" step="0.01" placeholder="auto" value="${c.cpc ?? ''}">
              </div>
            </div>
            <div class="field"><label>Montante gasto total (€)</label>
              <input id="adc-spent" type="number" step="0.01" value="${c.spent ?? ''}">
            </div>
          ` : ''}

          <div class="field"><label>Notas internas</label>
            <textarea id="adc-notes" rows="2">${escapeHtml(c.notes || '')}</textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" onclick="closeAdModal('modal-adcampaign')">Cancelar</button>
            <button type="submit" class="btn btn-yellow">${state._editingCampaignId ? 'Guardar' : 'Criar campanha'}</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function openNewAdSet(campaignId) {
  const c = state._currentCampaign || { ref_year: new Date().getFullYear(), ref_month: new Date().getMonth()+1, ref_day: new Date().getDate() };
  state._editingSetId = null;
  state._editingSetCampaign = campaignId;
  showAdSetModal({
    campaign_id: campaignId,
    audience_name: '', segmentation: '',
    ref_year: c.ref_year, ref_month: c.ref_month, ref_day: c.ref_day,
  });
}
async function openEditAdSet(setId) {
  // Procura o set dentro do currentCampaign (já carregado)
  let set = null;
  if (state._currentCampaign) {
    set = (state._currentCampaign.sets || []).find(x => x.id === setId);
  }
  if (!set) { toast('Conjunto não encontrado.', 'cancel'); return; }
  state._editingSetId = setId;
  showAdSetModal(set);
}
function showAdSetModal(s) {
  const wrap = document.getElementById('modal-adset-root');
  wrap.innerHTML = `
    <div class="overlay open" id="modal-adset">
      <div class="modal">
        <h3>${state._editingSetId ? 'Editar conjunto' : 'Novo conjunto de anúncios'}</h3>
        <form id="adSetForm">
          <div class="grid g-2" style="gap:12px;">
            <div class="field"><label>Nome do público</label>
              <select id="ads-aud" required>${vocabOptions('publico', s.audience_name)}</select>
            </div>
            <div class="field"><label>Segmentação</label>
              <select id="ads-seg" required>${vocabOptions('segmentacao', s.segmentation)}</select>
            </div>
          </div>
          <div class="grid g-2" style="gap:12px;">
            <div class="field"><label>Dia</label>
              <input id="ads-day" type="number" min="1" max="31" value="${s.ref_day}">
            </div>
            <div class="field"><label>Mês</label>
              <input id="ads-month" type="number" min="1" max="12" value="${s.ref_month}">
            </div>
          </div>
          <input type="hidden" id="ads-year" value="${s.ref_year}">
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" onclick="closeAdModal('modal-adset')">Cancelar</button>
            <button type="submit" class="btn btn-yellow">${state._editingSetId ? 'Guardar' : 'Criar conjunto'}</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function openNewAdCreative(setId) {
  const set = (state._currentCampaign?.sets || []).find(s => s.id === setId);
  state._editingAdId = null;
  state._editingAdSet = setId;
  showAdCreativeModal({
    ad_set_id: setId,
    formato: 'imagem', variacao: 1,
    ref_year: set?.ref_year || new Date().getFullYear(),
    ref_month: set?.ref_month || (new Date().getMonth()+1),
    ref_day: set?.ref_day || new Date().getDate(),
    impressions: '', clicks: '', ctr: '', cpc: '', spent: '', notes: '',
  });
}
async function openEditAdCreative(adId) {
  let ad = null;
  for (const s of state._currentCampaign?.sets || []) {
    ad = (s.ads || []).find(x => x.id === adId);
    if (ad) break;
  }
  if (!ad) { toast('Anúncio não encontrado.', 'cancel'); return; }
  state._editingAdId = adId;
  showAdCreativeModal(ad);
}
function showAdCreativeModal(a) {
  const wrap = document.getElementById('modal-adcreative-root');
  wrap.innerHTML = `
    <div class="overlay open" id="modal-adcreative">
      <div class="modal">
        <h3>${state._editingAdId ? 'Editar anúncio' : 'Novo anúncio'}</h3>
        <p class="lede">As estatísticas (cliques, CTR, CPC, gasto) ficam na campanha, não no anúncio. Aqui só define formato e variação.</p>
        <form id="adCreativeForm">
          <div class="grid g-2" style="gap:12px;">
            <div class="field"><label>Formato</label>
              <select id="adcr-fmt">${vocabOptions('formato', a.formato)}</select>
            </div>
            <div class="field"><label>Variação (nº)</label>
              <input id="adcr-var" type="number" min="1" value="${a.variacao || 1}">
            </div>
          </div>
          <div class="grid g-2" style="gap:12px;">
            <div class="field"><label>Dia</label>
              <input id="adcr-day" type="number" min="1" max="31" value="${a.ref_day}">
            </div>
            <div class="field"><label>Mês</label>
              <input id="adcr-month" type="number" min="1" max="12" value="${a.ref_month}">
            </div>
          </div>
          <input type="hidden" id="adcr-year" value="${a.ref_year}">
          <div class="field"><label>Notas (opcional)</label>
            <textarea id="adcr-notes" rows="2">${escapeHtml(a.notes || '')}</textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" onclick="closeAdModal('modal-adcreative')">Cancelar</button>
            <button type="submit" class="btn btn-yellow">${state._editingAdId ? 'Guardar' : 'Criar anúncio'}</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function closeAdModal(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

async function toggleAdCampaignStatus(id) {
  try {
    const r = await api(`/api/ad-campaigns/${id}/toggle-status`, { method: 'POST' });
    toast(r.status === 'active' ? 'Campanha reativada.' : 'Campanha marcada como inativa.', 'check');
    go('metaads');
  } catch (err) { toast(err.message, 'cancel'); }
}

async function deleteAdCampaign(id, label) {
  if (!await window.duitConfirm(`Apagar a campanha "${label}"?\n\nIsto apaga também todos os conjuntos e anúncios associados, com as estatísticas.`)) return;
  try {
    await api(`/api/ad-campaigns/${id}`, { method: 'DELETE' });
    toast('Campanha apagada.');
    go('metaads');
  } catch (err) { toast(err.message, 'cancel'); }
}
async function deleteAdSet(id) {
  if (!await window.duitConfirm('Apagar este conjunto e os anúncios incluídos?')) return;
  try {
    await api(`/api/ad-sets/${id}`, { method: 'DELETE' });
    toast('Conjunto apagado.');
    go('metaads-detail');
  } catch (err) { toast(err.message, 'cancel'); }
}
/* ===== Editor de Vocabulário ============================================= */
async function openVocabEditor() {
  // força reload fresco
  state.adVocab = null;
  await ensureAdVocab();
  renderVocabEditor();
}

function renderVocabEditor() {
  const v = state.adVocab || {};
  const labels = {
    produto:     'Produtos',
    objetivo:    'Objetivos',
    publico:     'Públicos',
    segmentacao: 'Segmentações',
    formato:     'Formatos',
    pais:        'Países',
    temperatura: 'Temperaturas',
  };
  const wrap = document.getElementById('modal-vocab-root') || (() => {
    const d = document.createElement('div');
    d.id = 'modal-vocab-root';
    document.body.appendChild(d);
    return d;
  })();

  wrap.innerHTML = `
    <div class="overlay open" id="modal-vocab">
      <div class="modal wide" style="max-width:760px;">
        <h3>Vocabulário Meta Ads</h3>
        <p class="lede">Adicione ou remova opções que aparecem nos dropdowns ao criar campanhas, conjuntos e anúncios. As alterações são imediatas.</p>

        <div class="grid g-2" style="gap:14px; align-items:start;">
          ${Object.keys(labels).map(cat => {
            const list = v[cat] || [];
            return `
              <div style="border:1px solid var(--line); border-radius:12px; padding:14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                  <strong style="font-size:14px;">${labels[cat]}</strong>
                  <span style="font-size:11px; color:var(--muted);">${list.length} ${list.length === 1 ? 'opção' : 'opções'}</span>
                </div>
                <div style="display:flex; gap:6px; margin-bottom:10px;">
                  <input id="vocab-input-${cat}" type="text" placeholder="Novo valor…" style="flex:1; padding:6px 10px; border:1px solid var(--line); border-radius:8px; font-size:13px;">
                  <button class="btn btn-yellow btn-sm" type="button" onclick="addVocabValue('${cat}')">+ Adicionar</button>
                </div>
                <div style="display:flex; flex-wrap:wrap; gap:6px; max-height:200px; overflow-y:auto;">
                  ${list.map(item => `
                    <span style="display:inline-flex; align-items:center; gap:6px; padding:4px 8px; background:var(--bg-2); border:1px solid var(--line-2); border-radius:999px; font-size:12px;">
                      ${escapeHtml(item.value)}
                      <button type="button" title="Remover" onclick="removeVocabValue(${item.id})" style="border:0; background:transparent; cursor:pointer; color:var(--muted); padding:0; line-height:1; font-size:16px;">×</button>
                    </span>
                  `).join('') || '<span style="color:var(--muted); font-size:12px;">(vazio)</span>'}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="modal-actions" style="margin-top:18px;">
          <button type="button" class="btn btn-ghost" onclick="resetVocab()">Repor valores predefinidos</button>
          <button type="button" class="btn btn-ghost" onclick="closeAdModal('modal-vocab')">Fechar</button>
        </div>
      </div>
    </div>
  `;
}

async function resetVocab() {
  if (!await window.duitConfirm('Repor todas as listas para os valores predefinidos?\n\nAs entradas adicionadas manualmente serão removidas. As campanhas, conjuntos e anúncios já criados não são afetados (mantêm os valores guardados).')) return;
  try {
    await api('/api/ad-vocabularies/reset', { method: 'POST' });
    state.adVocab = null;
    await ensureAdVocab();
    renderVocabEditor();
    toast('Vocabulário reposto.', 'check');
  } catch (err) { toast(err.message, 'cancel'); }
}

async function addVocabValue(category) {
  const input = document.getElementById('vocab-input-' + category);
  const value = (input?.value || '').trim();
  if (!value) { toast('Indique um valor.', 'cancel'); return; }
  try {
    await api('/api/ad-vocabularies', { method: 'POST', body: { category, value } });
    state.adVocab = null;     // força refresh
    await ensureAdVocab();
    renderVocabEditor();
  } catch (err) { toast(err.message, 'cancel'); }
}

async function removeVocabValue(id) {
  if (!await window.duitConfirm('Remover esta opção do vocabulário?')) return;
  try {
    await api(`/api/ad-vocabularies/${id}`, { method: 'DELETE' });
    state.adVocab = null;
    await ensureAdVocab();
    renderVocabEditor();
  } catch (err) { toast(err.message, 'cancel'); }
}

async function deleteAdCreative(id) {
  if (!await window.duitConfirm('Apagar este anúncio e as suas estatísticas?')) return;
  try {
    await api(`/api/ad-creatives/${id}`, { method: 'DELETE' });
    toast('Anúncio apagado.');
    go('metaads-detail');
  } catch (err) { toast(err.message, 'cancel'); }
}

/* =========================================================================
   ANÚNCIOS — admin publica mensagens visíveis no topo da Home dos clientes.
   ========================================================================= */
const ANN_STYLES = {
  info:    { bg: '#e8f0fe', border: '#9bb8dc', color: '#1c3a5c', pill: 'accent', label: 'Informativo' },
  success: { bg: '#e8f5e8', border: '#9bce9b', color: '#2a5e2a', pill: 'ok',     label: 'Boa notícia' },
  warning: { bg: '#fffbe6', border: '#ecd96a', color: '#5a4a00', pill: 'warn',   label: 'Atenção' },
  urgent:  { bg: '#fff0ee', border: '#f4baba', color: '#9a2828', pill: 'err',    label: 'Urgente' },
};

async function viewAnnouncements(main) {
  let rows = [];
  try { rows = await api('/api/admin/announcements'); }
  catch (e) { main.innerHTML = `<div class="empty">Erro: ${escapeHtml(e.message)}</div>`; return; }
  state.announcements = rows;

  const statusPillMap = {
    active:    '<span class="pill ok">ativo</span>',
    scheduled: '<span class="pill warn">agendado</span>',
    expired:   '<span class="pill muted">expirado</span>',
  };

  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Comunicação</div>
        <h1>Anúncios</h1>
        <p class="lede">Comunique com os clientes através de avisos na app, emails com o template DUIT ou ambos.</p>
      </div>
      <div class="page-head-actions">
        <button class="btn btn-ghost" onclick="openAnnouncementHistory()">Histórico de envios</button>
        <button class="btn btn-yellow" onclick="openNewAnnouncement()">${svg('plus')} Novo anúncio</button>
      </div>
    </div>

    ${rows.length === 0 ? `
      <div class="card"><div class="empty" style="padding:40px 0;">
        Ainda não publicou nenhum anúncio. Use o botão acima para criar o primeiro.
      </div></div>
    ` : `
      <div class="grid" style="gap:14px;">
        ${rows.map(a => {
          const st = ANN_STYLES[a.kind] || ANN_STYLES.info;
          const inApp = a.channel !== "email";
          const byEmail = a.channel === "email" || a.channel === "both";
          return `
          <div class="card" style="border-left:4px solid ${st.border};">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:14px; flex-wrap:wrap;">
              <div style="flex:1; min-width:260px;">
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
                  <h3 style="margin:0; font-family:'Clash Display'; font-size:20px;">${escapeHtml(a.title)}</h3>
                  ${inApp ? `<span class="pill ${st.pill}">${st.label}</span> ${statusPillMap[a.status] || ''} <span class="pill muted">App · ${a.dismissible ? 'dispensável' : 'fixo'}</span>` : ''}
                  ${byEmail ? `<span class="pill accent">Email · ${a.email_attempts ? (a.email_sent || 0) + ' aceite(s)' : 'Por enviar'}</span>` : ''}
                </div>
                <div style="color:var(--muted); font-size:12px; margin-bottom:10px;">
                  Por ${escapeHtml(a.author_name || '—')} · criado ${fmtDateTime(a.created_at)}
                  ${inApp && a.starts_at ? ' · início ' + fmtDateTime(a.starts_at) : ''}
                  ${inApp && a.ends_at ? ' · termina ' + fmtDateTime(a.ends_at) : ''}
                  ${inApp ? ` · ${a.dismissed_count} cliente(s) dispensaram` : ''}
                  ${byEmail ? ` · Assunto: ${escapeHtml(a.email_subject || "")}` : ''}
                </div>
                <div style="padding:12px 14px; background:${st.bg}; border-radius:10px; color:${st.color}; font-size:14px; line-height:1.55; white-space:pre-wrap;">${escapeHtml(a.body)}</div>
              </div>
              <div style="display:flex; flex-direction:column; gap:6px; min-width:160px;">
                <button class="btn btn-ghost btn-sm" onclick="openEditAnnouncement(${a.id})">${svg('edit')} Editar</button>
                ${byEmail ? `<button class="btn btn-yellow btn-sm" onclick="openAnnouncementEmail(${a.id})">Pré-visualizar / enviar email</button>` : ''}
                ${inApp && a.dismissed_count > 0 ? `<button class="btn btn-ghost btn-sm" onclick="resetAnnouncementDismissals(${a.id})">Reforçar (limpar dispensas)</button>` : ''}
                ${!a.email_attempts ? `<button class="btn btn-icon" title="Apagar" onclick="deleteAnnouncement(${a.id})">${svg('trash')}</button>` : ''}
              </div>
            </div>
          </div>
        `;}).join('')}
      </div>
    `}
  `;
}

const ANN_EMAIL_STATES = {sent:'Aceite pelo serviço de envio',suppressed:'Não enviado (preferências)',review:'Verificar envio',sending:'Envio pendente / a verificar'};
function announcementTestHistory(rows) {
  return rows?.length ? rows.map(d=>`<div style="padding:6px 0;border-bottom:1px solid #eee;font-size:13px;">${escapeHtml(d.email)} · ${fmtDateTime(d.created_at)} · ${escapeHtml(ANN_EMAIL_STATES[d.state]||d.state)}${d.error ? ' · '+escapeHtml(d.error) : ''}</div>`).join('') : '<p class="lede">Ainda sem testes.</p>';
}
async function openAnnouncementHistory() {
  const panel = document.getElementById('ann-history-panel');
  openModal('modal-announcement-history');
  panel.textContent = 'A carregar histórico…';
  let rows;
  try { rows = await api('/api/admin/announcements/email-history'); }
  catch(e) { panel.textContent = e.message; return; }
  panel.innerHTML = `
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px;">
      <input id="ann-history-search" type="search" placeholder="Pesquisar assunto, cliente ou email" style="flex:1;min-width:180px;padding:10px;border:1px solid #ddd;border-radius:8px;">
      <select id="ann-history-type" style="padding:10px;border:1px solid #ddd;border-radius:8px;"><option value="">Todos os envios</option><option value="client">Clientes</option><option value="test">Testes</option></select>
      <select id="ann-history-state" style="padding:10px;border:1px solid #ddd;border-radius:8px;"><option value="">Todos os estados</option><option value="sent">Aceites</option><option value="suppressed">Não enviados</option><option value="review">A verificar</option><option value="sending">Pendentes</option></select>
    </div>
    <div id="ann-history-count" class="lede"></div>
    <div id="ann-history-results" style="max-height:55vh;overflow:auto;"></div>`;
  const search = panel.querySelector('#ann-history-search');
  const type = panel.querySelector('#ann-history-type');
  const status = panel.querySelector('#ann-history-state');
  const render = () => {
    const q = search.value.trim().toLowerCase();
    const matches = rows.filter(d => (!type.value || d.type===type.value) && (!status.value || d.state===status.value) && (!q || [d.subject,d.name,d.email].some(v=>String(v||'').toLowerCase().includes(q))));
    panel.querySelector('#ann-history-count').textContent = matches.length+' registo(s)';
    panel.querySelector('#ann-history-results').innerHTML = matches.length ? matches.map(d=>`
      <div style="padding:12px 0;border-bottom:1px solid #eee;overflow-wrap:anywhere;">
        <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;"><strong>${escapeHtml(d.subject||'Anúncio')}</strong><span class="pill ${d.state==='sent'?'ok':d.state==='review'?'warn':'muted'}">${escapeHtml(ANN_EMAIL_STATES[d.state]||d.state)}</span></div>
        <div style="font-size:13px;margin-top:4px;">${d.type==='test'?'Teste':'Cliente'} · ${d.name?escapeHtml(d.name)+' · ':''}${escapeHtml(d.email)} · ${fmtDateTime(d.created_at)}</div>
        ${d.error?`<div style="font-size:12px;color:var(--muted);margin-top:4px;">${escapeHtml(d.error)}</div>`:''}
      </div>`).join('') : '<p class="lede">Sem registos para os filtros selecionados.</p>';
  };
  search.oninput=render; type.onchange=render; status.onchange=render; render();
}
async function openAnnouncementEmail(id) {
  const panel = document.getElementById('ann-email-panel');
  openModal('modal-announcement-email');
  panel.textContent = 'A carregar pré-visualização e clientes ativos…';
  let data;
  try { data = await api('/api/admin/announcements/' + id + '/email'); }
  catch(e) { panel.textContent = e.message; return; }
  const previous = new Set(data.deliveries.map(d => d.email.toLowerCase()));
  const available = data.clients.filter(c => !previous.has(c.email.toLowerCase()));
  const stateLabels = ANN_EMAIL_STATES;
  panel.innerHTML = `
    <div class="field"><label>Assunto</label><div style="font-weight:600;">${escapeHtml(data.subject)}</div></div>
    <iframe title="Pré-visualização do template DUIT" sandbox="" style="border:1px solid #e5e5e5;width:100%;height:380px;border-radius:10px;" id="ann-email-preview"></iframe>
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:12px;">
      <button id="ann-email-test" type="button" class="btn btn-ghost">Enviar email de teste</button>
      <span class="lede" id="ann-email-test-status" role="status">Apenas para info@duit.pt</span>
    </div>
    <div class="field" style="margin-top:16px;">
      <label>Destinatários · ${data.clients.length} clientes ativos com email válido</label>
      <label style="display:flex;align-items:center;gap:8px;"><input type="checkbox" id="ann-email-all" checked style="width:18px;height:18px;"> Todos os clientes ativos disponíveis</label>
      <div style="max-height:210px;overflow:auto;border:1px solid #e5e5e5;border-radius:8px;padding:8px;">
        ${available.length ? available.map(c => `<label style="display:flex;gap:8px;align-items:center;padding:6px;"><input type="checkbox" class="ann-recipient" value="${Number(c.id)}" checked style="width:16px;height:16px;flex-shrink:0;"><span>${escapeHtml(c.name || 'Cliente')} · ${escapeHtml(c.email)}${c.notifications_enabled === 0 ? ' (notificações desativadas)' : ''}</span></label>`).join('') : '<p class="lede">Não existem destinatários novos disponíveis.</p>'}
      </div>
    </div>
    <p class="lede">As preferências de email são respeitadas. Cada destinatário recebe a sua própria mensagem. Os endereços com histórico não são reenviados automaticamente.</p>
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><button id="ann-email-send" type="button" class="btn btn-yellow">Enviar email</button><span id="ann-email-count"></span></div>
    <div style="margin-top:18px"><h4>Histórico de testes</h4><div id="ann-email-test-history">${announcementTestHistory(data.tests)}</div></div>
    <div style="margin-top:18px"><h4>Histórico de envio aos clientes</h4>
    ${data.deliveries.length ? data.deliveries.map(d=>`<div style="padding:6px 0;border-bottom:1px solid #eee;font-size:13px;">${escapeHtml(d.name||'')} · ${escapeHtml(d.email)} — ${escapeHtml(stateLabels[d.state]||d.state)} · ${fmtDateTime(d.created_at)}${d.error ? ' · '+escapeHtml(d.error) : ''}</div>`).join('') : '<p class="lede">Ainda sem envios.</p>'}</div>`;
  panel.querySelector('#ann-email-preview').srcdoc = data.html;
  const all = panel.querySelector('#ann-email-all');
  const boxes = Array.from(panel.querySelectorAll('.ann-recipient'));
  const send = panel.querySelector('#ann-email-send');
  const test = panel.querySelector('#ann-email-test');
  const testStatus = panel.querySelector('#ann-email-test-status');
  let testing = false;
  let sending = false;
  test.onclick = async () => {
    if (testing || sending || !await window.duitConfirm('Enviar uma cópia de teste apenas para info@duit.pt?')) return;
    if (testing || sending) return;
    testing = true; test.disabled = true; send.disabled = true;
    testStatus.textContent = 'A enviar teste…';
    try {
      const result = await api('/api/admin/announcements/' + id + '/email/test',{method:'POST',body:{confirm:true,preview_version:data.version}});
      if (!result.sent) throw new Error('Teste não confirmado.');
      testStatus.textContent = 'Teste aceite pelo serviço de email. Verifique info@duit.pt.';
      toast('Email de teste enviado para info@duit.pt.', 'check');
    } catch (e) { testStatus.textContent = e.message; toast(e.message, 'cancel'); }
    finally {
      try {
        const updated = await api('/api/admin/announcements/' + id + '/email');
        if (panel.querySelector('#ann-email-test') === test) panel.querySelector('#ann-email-test-history').innerHTML = announcementTestHistory(updated.tests);
      } catch (_) {}
      testing = false; test.disabled = sending; refresh();
    }
  };
  const count = panel.querySelector('#ann-email-count');
  const refresh = () => {
    const n = boxes.filter(c => c.checked).length;
    all.checked = n > 0 && n === boxes.length;
    all.indeterminate = n > 0 && n < boxes.length;
    all.disabled = sending || !boxes.length;
    send.disabled = sending || testing || !n;
    count.textContent = n + ' selecionado(s)';
  };
  all.onchange = () => { boxes.forEach(c => c.checked = all.checked); refresh(); };
  boxes.forEach(c => c.onchange = refresh);
  refresh();
  send.onclick = async () => {
    const ids = boxes.filter(c => c.checked).map(c => Number(c.value));
    if (sending || testing || !ids.length || !await window.duitConfirm('Enviar este email para ' + ids.length + ' cliente(s) selecionado(s)?')) return;
    if (sending || testing) return;
    sending = true; test.disabled = true; send.disabled = true; all.disabled = true; boxes.forEach(c => c.disabled = true);
    try {
      for (let i=0; i<ids.length; i+=10) {
        count.textContent = 'A processar ' + Math.min(i+10,ids.length) + ' de ' + ids.length + '…';
        await api('/api/admin/announcements/' + id + '/email/send',{method:'POST',body:{confirm:true,preview_version:data.version,recipient_ids:ids.slice(i,i+10)}});
      }
      toast('Envio processado. Consulte o histórico.', 'check');
    } catch (e) { toast(e.message + ' Consulte o histórico antes de continuar.', 'cancel'); }
    if (state.view === 'announcements') go('announcements');
    if (panel.querySelector('#ann-email-send') === send && panel.getClientRects().length) openAnnouncementEmail(id);
  };
}

function annPreview() {
  const channel = document.getElementById('ann-channel').value;
  const editing = Boolean(document.getElementById('ann-id').value);
  document.getElementById('ann-submit').textContent = editing ? 'Guardar alterações' :
    channel === 'email' ? 'Guardar email' : channel === 'both' ? 'Guardar e publicar aviso' : 'Publicar aviso';
  document.getElementById('ann-title-field').hidden = channel === 'email';
  document.getElementById('ann-title').required = channel !== 'email';
  document.getElementById('ann-subject-field').hidden = channel === 'app';
  document.getElementById('ann-subject').required = channel !== 'app';
  document.getElementById('ann-app-options').hidden = channel === 'email';
  document.getElementById('ann-email-note').hidden = channel === 'app';
  for (const id of ['ann-title-field','ann-subject-field','ann-app-options','ann-email-note']) {
    const el = document.getElementById(id); el.style.display = el.hidden ? 'none' : '';
  }
  const kind = document.getElementById('ann-kind').value;
  const title = document.getElementById('ann-title').value || 'Título do anúncio';
  const body = document.getElementById('ann-body').value || 'Mensagem ainda em branco.';
  const st = ANN_STYLES[kind] || ANN_STYLES.info;
  const preview = document.getElementById('ann-preview');
  preview.style.background = st.bg;
  preview.style.border = `1px solid ${st.border}`;
  preview.style.color = st.color;
  preview.innerHTML = `
    <div style="font-weight:600; margin-bottom:4px;">${escapeHtml(title)}</div>
    <div style="white-space:pre-wrap;">${escapeHtml(body)}</div>
  `;
}

function openNewAnnouncement() {
  document.getElementById('modal-announcement-title').textContent = 'Novo anúncio';
  document.getElementById('ann-submit').textContent = 'Publicar aviso';
  document.getElementById('ann-id').value = '';
  document.getElementById('ann-channel').value = 'app';
  document.getElementById('ann-subject').value = '';
  for (const key of ['ann-channel','ann-subject','ann-body']) document.getElementById(key).disabled = false;
  document.getElementById('ann-title').value = '';
  document.getElementById('ann-body').value = '';
  document.getElementById('ann-kind').value = 'info';
  document.getElementById('ann-dismissible').checked = true;
  document.getElementById('ann-starts').value = '';
  document.getElementById('ann-ends').value = '';
  annPreview();
  openModal('modal-announcement');
  // Bind eventos de pré-visualização (uma vez)
  if (!state._annPreviewBound) {
    ['ann-title','ann-body','ann-kind'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', annPreview);
      if (el) el.addEventListener('change', annPreview);
    });
    state._annPreviewBound = true;
  }
}

function openEditAnnouncement(id) {
  const a = (state.announcements || []).find(x => x.id === id);
  if (!a) { toast('Anúncio não encontrado.', 'cancel'); return; }
  document.getElementById('modal-announcement-title').textContent = 'Editar anúncio';
  document.getElementById('ann-submit').textContent = 'Guardar alterações';
  document.getElementById('ann-id').value = a.id;
  document.getElementById('ann-channel').value = a.channel || 'app';
  document.getElementById('ann-subject').value = a.email_subject || '';
  for (const key of ['ann-channel','ann-subject','ann-body']) document.getElementById(key).disabled = Boolean(a.email_attempts);
  document.getElementById('ann-title').value = a.title || '';
  document.getElementById('ann-body').value = a.body || '';
  document.getElementById('ann-kind').value = a.kind || 'info';
  document.getElementById('ann-dismissible').checked = a.dismissible === 1;
  document.getElementById('ann-starts').value = a.starts_at ? toLocalDateTime(a.starts_at) : '';
  document.getElementById('ann-ends').value = a.ends_at ? toLocalDateTime(a.ends_at) : '';
  annPreview();
  openModal('modal-announcement');
  if (!state._annPreviewBound) {
    ['ann-title','ann-body','ann-kind'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', annPreview);
      if (el) el.addEventListener('change', annPreview);
    });
    state._annPreviewBound = true;
  }
}

// Converte "YYYY-MM-DD HH:MM:SS" → "YYYY-MM-DDTHH:MM" para o input datetime-local.
function toLocalDateTime(s) {
  if (!s) return '';
  return String(s).slice(0,16).replace(' ', 'T');
}

async function deleteAnnouncement(id) {
  const title = (state.announcements || []).find(a => a.id === id)?.title || "";
  if (!await window.duitConfirm(`Apagar o anúncio "${title}"?\n\nDesaparece imediatamente da área de todos os clientes.`)) return;
  try {
    await api(`/api/admin/announcements/${id}`, { method: 'DELETE' });
    toast('Anúncio apagado.');
    go('announcements');
  } catch (err) { toast(err.message, 'cancel'); }
}

async function resetAnnouncementDismissals(id) {
  if (!await window.duitConfirm('Limpar as dispensas deste anúncio?\n\nClientes que já o tinham dispensado vão voltar a vê-lo no topo da Home.')) return;
  try {
    await api(`/api/admin/announcements/${id}/reset-dismissals`, { method: 'POST' });
    toast('Anúncio reposto para todos os clientes.', 'check');
    go('announcements');
  } catch (err) { toast(err.message, 'cancel'); }
}

async function viewNotifications(main) {
  const rows = await api('/api/notifications');
  const kindMap = {
    announcement: { cls: 'accent', label: 'Anúncio DUIT' },
    announcement_test: { cls: 'muted', label: 'Anúncio · Teste' },
    welcome: { cls: 'ok',     label: 'Boas-vindas' },
    welcome_after_conversion: { cls: 'ok', label: 'Conversão' },
    project_created: { cls: 'accent', label: 'Projeto criado' },
    project_status:  { cls: 'accent', label: 'Mudança de fase' },
    project_message: { cls: 'accent', label: 'Nota de projeto' },
    quote_sent:      { cls: 'warn',   label: 'Orçamento enviado' },
    quote_sent_prospect: { cls: 'warn', label: 'Orçamento (prospect)' },
    quote_resent:    { cls: 'warn',   label: 'Orçamento reenviado' },
    quote_revised:   { cls: 'warn',   label: 'Orçamento revisto' },
    quote_response:  { cls: 'warn',   label: 'Resposta a orçamento' },
    quote_first_view:{ cls: 'warn',   label: 'Orçamento aberto' },
    cancel_request:  { cls: 'err',    label: 'Pedido cancelamento' },
    cancel_decision: { cls: 'err',    label: 'Decisão cancelamento' },
    mockup_ready:    { cls: 'accent', label: 'Mockup pronto' },
    password_reset:  { cls: 'muted',  label: 'Recuperação senha' },
    client_login:    { cls: 'ok',     label: 'Login do cliente' },
  };
  // Filtros rápidos
  const filter = state._notifFilter || 'all';

  const filtered = filter === 'logins' ? rows.filter(r => r.kind === 'client_login')
                 : filter === 'emails' ? rows.filter(r => r.kind !== 'client_login')
                 : rows;

  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Atividade</div>
        <h1>Notificações</h1>
        <p class="lede">Registo de emails enviados pela DUIT e acessos dos clientes ao portal.</p>
      </div>
      <div class="page-head-actions">
        <div class="seg">
          <button class="seg-btn ${filter === 'all' ? 'active' : ''}" onclick="setNotifFilter('all')">Tudo</button>
          <button class="seg-btn ${filter === 'emails' ? 'active' : ''}" onclick="setNotifFilter('emails')">Emails</button>
          <button class="seg-btn ${filter === 'logins' ? 'active' : ''}" onclick="setNotifFilter('logins')">Logins</button>
        </div>
      </div>
    </div>
    <div class="card table-card">
      ${filtered.length === 0 ? `<div class="empty">Sem registos.</div>` : `
        <table class="table">
          <thead><tr><th>Quem</th><th>Tipo</th><th>Detalhe</th><th>Quando</th></tr></thead>
          <tbody>
            ${filtered.map(n => {
              const k = kindMap[n.kind] || { cls: 'muted', label: n.kind || '—' };
              const isLogin = n.kind === 'client_login';
              return `
              <tr ${isLogin ? 'style="background:rgba(42,138,42,0.04);"' : ''}>
                <td>
                  <div style="font-weight:500;">${escapeHtml(n.user_name || n.to_email || '—')}</div>
                  <div style="font-size:12px; color:var(--muted);">${escapeHtml(n.to_email || '')}</div>
                </td>
                <td><span class="pill ${k.cls}">${escapeHtml(k.label)}</span></td>
                <td>
                  <div style="font-size:13px;">${escapeHtml(n.subject || '')}</div>
                  ${isLogin && n.body ? `<div style="font-size:11px; color:var(--muted); margin-top:2px; white-space:pre-wrap;">${escapeHtml(n.body)}</div>` : ''}
                </td>
                <td style="white-space:nowrap;">${fmtDateTime(n.created_at)}</td>
              </tr>
            `;}).join('')}
          </tbody>
        </table>
      `}
    </div>
  `;
}

function setNotifFilter(f) {
  state._notifFilter = f;
  go('notifications');
}

/* =========================================================================
   PERFIL (admin)
   ========================================================================= */
async function viewProfile(main) {
  const me = state.me;
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">A sua conta</div>
        <h1>Perfil</h1>
        <p class="lede">Os seus dados e preferências da DUIT.</p>
      </div>
    </div>
    <div class="grid g-2-1">
      <div class="card">
        <h3 style="margin-bottom:14px;">Dados pessoais</h3>
        <form id="profileForm">
          <div class="grid g-2" style="gap:12px;">
            <div class="field"><label>Nome</label><input id="pf-name" value="${escapeHtml(me.name || '')}"></div>
            <div class="field"><label>Empresa</label><input id="pf-company" value="${escapeHtml(me.company || 'DUIT')}"></div>
          </div>
          <div class="field"><label>Email</label><input type="email" value="${escapeHtml(me.email)}" disabled></div>
          <div class="field"><label>Telefone</label><input id="pf-phone" value="${escapeHtml(me.phone || '')}"></div>
          <div class="field"><label>URL da foto</label><input id="pf-avatar" value="${escapeHtml(me.avatar_url || '')}" placeholder="https://..."></div>
          <div class="modal-actions"><button class="btn btn-yellow" type="submit">Guardar alterações</button></div>
        </form>
      </div>
      <div class="card">
        <h3 style="margin-bottom:14px;">Mudar password</h3>
        <form id="passwordForm">
          <div class="field"><label>Password atual</label><input type="password" id="pw-current" required></div>
          <div class="field"><label>Nova password</label><input type="password" id="pw-new" required minlength="8" placeholder="Mínimo 8 caracteres"></div>
          <div class="field"><label>Confirmar nova password</label><input type="password" id="pw-confirm" required minlength="8"></div>
          <div class="modal-actions"><button class="btn btn-yellow" type="submit">Atualizar password</button></div>
        </form>
        <hr style="border:none; border-top:1px solid var(--line); margin:18px 0;">
        <h4 style="margin-bottom:8px;">🔐 Entrar com biometria</h4>
        <p style="color:var(--muted);font-size:13px;line-height:1.6;">
          Registe uma passkey no Android para entrar com impressão digital, rosto ou bloqueio do dispositivo.
          A sua palavra-passe continua a funcionar. Disponível apenas para administradores.
        </p>
        <button class="btn btn-yellow btn-block" id="passkey-register-button" type="button" onclick="window.duitPasskeyRegister()">Ativar biometria neste dispositivo</button>
        <div id="passkey-registered-list" style="font-size:12px;color:var(--muted);margin:14px 0 20px">A consultar dispositivos…</div>

        <h4 style="margin-bottom:8px;">Preferências</h4>
        <p style="color:var(--muted); font-size:13px; margin-bottom:10px;">Tema claro ou escuro. Fica guardado neste navegador.</p>
        <button class="btn btn-ghost btn-block" onclick="toggleTheme()">${svg('sparkle')} Alternar tema</button>
      </div>
    </div>

    <div class="card" style="margin-top:24px; border:1px solid #e06060; background:rgba(224,96,96,0.04);">
      <h3 style="margin-bottom:6px; color:#c03030;">${svg('cancel')} Zona de perigo</h3>
      <p style="color:var(--muted); font-size:13px; margin-bottom:14px;">
        Apaga <strong>todos</strong> os clientes, subscrições, planos, projetos, mockups, ficheiros,
        calendário, orçamentos, faturas, tickets, notas e notificações. Só a sua conta de admin
        continua activa. Útil para arrancar com dados reais depois da demo. <strong>Não tem volta.</strong>
      </p>
      <button class="btn btn-ghost" onclick="openWipeDb()" style="color:#c03030; border-color:#e06060;">
        Apagar todos os dados
      </button>
    </div>
  `;
  window.duitPasskeyRender?.();
}

/* Modal/confirmação de wipe */
async function openWipeDb() {
  const phrase = await window.duitPrompt(
    'Vão ser apagados TODOS os dados da base de dados (clientes, projetos, faturas, calendário, etc.).\n\n' +
    'A sua conta de admin mantém-se. Esta ação não tem volta.\n\n' +
    'Para confirmar, escreva exactamente: APAGAR TUDO'
  );
  if (phrase === null) return; // cancelou
  if (phrase !== 'APAGAR TUDO') {
    toast('Confirmação não bate certo. Nada foi apagado.', 'cancel');
    return;
  }
  api('/api/admin/wipe-db', { method: 'POST', body: { confirm: 'APAGAR TUDO' } })
    .then(async () => {
      toast('Base de dados limpa.', 'check');
      // refresca state e manda para home
      await refreshStats();
      await refreshClients();
      go('home');
    })
    .catch(err => toast(err.message, 'cancel'));
}

/* =========================================================================
   FORMS (global handlers)
   ========================================================================= */
document.addEventListener('submit', async (e) => {
  if (e.target.id === 'profileForm') {
    e.preventDefault();
    const body = {
      name: document.getElementById('pf-name').value,
      company: document.getElementById('pf-company').value,
      phone: document.getElementById('pf-phone').value,
      avatar_url: document.getElementById('pf-avatar').value,
    };
    try {
      await api('/api/auth/me', { method: 'PATCH', body });
      state.me = { ...state.me, ...body };
      renderShell();
      toast('Perfil guardado.', 'check');
    } catch (err) { toast(err.message, 'cancel'); }
    return;
  }

  if (e.target.id === 'passwordForm') {
    e.preventDefault();
    const current = document.getElementById('pw-current').value;
    const next = document.getElementById('pw-new').value;
    const confirm = document.getElementById('pw-confirm').value;
    if (next !== confirm) { toast('A confirmação não coincide.', 'cancel'); return; }
    if (next.length < 8)  { toast('A nova password precisa de 8+ caracteres.', 'cancel'); return; }
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword: current, newPassword: next }
      });
      e.target.reset();
      toast('Password atualizada.', 'check');
    } catch (err) { toast(err.message, 'cancel'); }
    return;
  }

  if (e.target.id === 'adCampaignForm') {
    e.preventDefault();
    const num = (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const v = el.value;
      return v === '' ? null : Number(v);
    };
    const body = {
      user_id: Number(document.getElementById('adc-user').value),
      produto: document.getElementById('adc-produto').value,
      area: document.getElementById('adc-area').value || null,
      objetivo: document.getElementById('adc-objetivo').value,
      temperatura: document.getElementById('adc-temp').value,
      country: document.getElementById('adc-country').value || 'Portugal',
      budget: Number(document.getElementById('adc-budget').value) || 0,
      starts_at: document.getElementById('adc-start').value || null,
      ends_at: document.getElementById('adc-end').value || null,
      ref_year: Number(document.getElementById('adc-year').value),
      ref_month: Number(document.getElementById('adc-month').value),
      ref_day: Number(document.getElementById('adc-day').value),
      // Estatísticas (só existem em modo edição)
      impressions: num('adc-imp'),
      clicks: num('adc-clicks'),
      ctr: num('adc-ctr'),
      cpc: num('adc-cpc'),
      spent: num('adc-spent'),
      notes: document.getElementById('adc-notes').value.trim() || null,
    };
    try {
      if (state._editingCampaignId) {
        await api(`/api/ad-campaigns/${state._editingCampaignId}`, { method: 'PATCH', body });
        toast('Campanha atualizada.', 'check');
      } else {
        await api('/api/ad-campaigns', { method: 'POST', body });
        toast('Campanha criada.', 'check');
      }
      const editedCampaignId = state._editingCampaignId ? Number(state._editingCampaignId) : null;
      closeAdModal('modal-adcampaign');
      if (editedCampaignId) {
        state._currentCampaignId = editedCampaignId;
        await openMetaAdDetail(editedCampaignId);
      } else {
        go('metaads');
      }
    } catch (err) { toast(err.message, 'cancel'); }
    return;
  }

  if (e.target.id === 'adSetForm') {
    e.preventDefault();
    const body = {
      campaign_id: state._editingSetCampaign || state._currentCampaignId,
      audience_name: document.getElementById('ads-aud').value.trim(),
      segmentation: document.getElementById('ads-seg').value.trim(),
      ref_year: Number(document.getElementById('ads-year').value),
      ref_month: Number(document.getElementById('ads-month').value),
      ref_day: Number(document.getElementById('ads-day').value),
    };
    try {
      if (state._editingSetId) {
        await api(`/api/ad-sets/${state._editingSetId}`, { method: 'PATCH', body });
        toast('Conjunto atualizado.', 'check');
      } else {
        await api('/api/ad-sets', { method: 'POST', body });
        toast('Conjunto criado.', 'check');
      }
      closeAdModal('modal-adset');
      go('metaads-detail');
    } catch (err) { toast(err.message, 'cancel'); }
    return;
  }

  if (e.target.id === 'adCreativeForm') {
    e.preventDefault();
    const body = {
      ad_set_id: state._editingAdSet || undefined,
      formato: document.getElementById('adcr-fmt').value,
      variacao: Number(document.getElementById('adcr-var').value) || 1,
      ref_year: Number(document.getElementById('adcr-year').value),
      ref_month: Number(document.getElementById('adcr-month').value),
      ref_day: Number(document.getElementById('adcr-day').value),
      notes: document.getElementById('adcr-notes').value.trim() || null,
    };
    try {
      if (state._editingAdId) {
        await api(`/api/ad-creatives/${state._editingAdId}`, { method: 'PATCH', body });
        toast('Anúncio atualizado.', 'check');
      } else {
        await api('/api/ad-creatives', { method: 'POST', body });
        toast('Anúncio criado.', 'check');
      }
      closeAdModal('modal-adcreative');
      go('metaads-detail');
    } catch (err) { toast(err.message, 'cancel'); }
    return;
  }

  if (e.target.id === 'announcementForm') {
    e.preventDefault();
    const id = document.getElementById('ann-id').value;
    // datetime-local devolve "YYYY-MM-DDTHH:MM"; o backend espera "YYYY-MM-DD HH:MM:SS".
    const norm = (s) => s ? s.replace('T', ' ') + (s.length === 16 ? ':00' : '') : null;
    const body = {
      channel: document.getElementById('ann-channel').value,
      email_subject: document.getElementById('ann-subject').value.trim(),
      title: document.getElementById('ann-title').value.trim(),
      body:  document.getElementById('ann-body').value.trim(),
      kind:  document.getElementById('ann-kind').value,
      dismissible: document.getElementById('ann-dismissible').checked,
      starts_at: norm(document.getElementById('ann-starts').value),
      ends_at:   norm(document.getElementById('ann-ends').value),
    };
    if ((!body.title && body.channel !== 'email') || !body.body || (body.channel !== 'app' && !body.email_subject)) { toast('Preencha o título/assunto e a mensagem.', 'cancel'); return; }
    try {
      if (id) {
        await api(`/api/admin/announcements/${id}`, { method: 'PATCH', body });
        toast('Anúncio atualizado.', 'check');
      } else {
        await api('/api/admin/announcements', { method: 'POST', body });
        toast(body.channel === 'email' ? 'Email guardado. Nenhum email enviado.' : body.channel === 'both' ? 'Aviso publicado na app. Email guardado, sem envio.' : 'Aviso guardado.', 'check');
      }
      closeModal('modal-announcement');
      go('announcements');
    } catch (err) { toast(err.message, 'cancel'); }
    return;
  }

  if (e.target.id === 'clientForm') {
    e.preventDefault();
    const id = document.getElementById('cl-id').value;
    const password = document.getElementById('cl-password').value;
    const body = {
      name: document.getElementById('cl-name').value,
      email: document.getElementById('cl-email').value,
      company: document.getElementById('cl-company').value,
      phone: document.getElementById('cl-phone').value,
    };
    for(const field of ['nif','fiscal_name','fiscal_address','fiscal_postal_code','fiscal_city','fiscal_country','billing_email'])body[field]=document.getElementById('cl-'+field.replaceAll('_','-')).value.trim();
    if (password) body.password = password;
    try {
      if (id) {
        await api(`/api/clients/${id}`, { method: 'PATCH', body });
        toast('Cliente atualizado.', 'check');
      } else {
        // Criação: a conta fica ativa de imediato e o cliente recebe o acesso ao portal.
        await api('/api/clients', { method: 'POST', body });
        toast('Cliente criado. Email de acesso enviado.', 'check');
      }
      closeModal('modal-client'); e.target.reset();
      document.getElementById('cl-id').value = '';
      await refreshClients();
      go('clients');
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'subForm') {
    e.preventDefault();
    const id = document.getElementById('s-id').value;
    const items = Array.from(document.querySelectorAll('#s-items .sub-item')).map(row => {
      const planId = row.querySelector('.si-plan').value;
      const discRaw = row.querySelector('.si-discount').value;
      const statusEl = row.querySelector('.si-status');
      return {
        plan_id: planId ? Number(planId) : null,
        detail: row.querySelector('.si-detail').value,
        discount: discRaw === '' ? 0 : Math.max(0, parseFloat(discRaw) || 0),
        period: row.querySelector('.si-period').value === 'ano' ? 'ano' : 'mês',
        renewal_date: row.querySelector('.si-renewal').value || null,
        status: statusEl ? statusEl.value : 'active',
      };
    }).filter(it => it.plan_id);
    if (items.length === 0) {
      toast('Adicione pelo menos um serviço.', 'cancel');
      return;
    }
    const body = {
      user_id: Number(document.getElementById('s-user').value),
      items,
    };
    // Atalho opcional: se admin escolheu um estado no dropdown global, propaga a todos.
    if (id) {
      const force = document.getElementById('s-status').value;
      if (force) body.status = force;
    }
    try {
      if (id) {
        await api(`/api/subscriptions/${id}`, { method: 'PATCH', body });
        toast('Subscrição atualizada.', 'check');
      } else {
        await api('/api/subscriptions', { method: 'POST', body });
        toast('Subscrição criada.', 'check');
      }
      closeModal('modal-sub'); e.target.reset();
      document.getElementById('s-user').disabled = false;
      go('subs');
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'projectForm') {
    e.preventDefault();
    const id = document.getElementById('pr-id').value;
    const name = document.getElementById('pr-name').value;
    const description = document.getElementById('pr-desc').value;
    const stage = document.getElementById('pr-stage').value;
    const deadline = document.getElementById('pr-deadline').value || null;
    const message = document.getElementById('pr-msg').value;
    try {
      if (id) {
        await api(`/api/projects/${id}`, { method: 'PATCH', body: { name, description, stage, deadline, message } });
        toast('Projeto atualizado.', 'check');
      } else {
        const body = {
          user_id: Number(document.getElementById('pr-user').value),
          name, description, stage, deadline,
        };
        await api('/api/projects', { method: 'POST', body });
        toast('Projeto criado.', 'check');
      }
      closeModal('modal-project'); e.target.reset();
      document.getElementById('pr-user').disabled = false;
      go('projects');
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'projectAdminMsgForm') {
    e.preventDefault();
    const id = document.getElementById('pr-id').value;
    const body = document.getElementById('pr-msg-body').value.trim();
    if (!id) { toast('Guarde primeiro o projeto.', 'cancel'); return; }
    if (!body) { toast('Escreva uma nota antes de enviar.', 'cancel'); return; }
    try {
      await api(`/api/projects/${id}/messages`, { method: 'POST', body: { body } });
      document.getElementById('pr-msg-body').value = '';
      toast('Nota enviada ao cliente.', 'check');
      await loadProjectThread(id);
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'postForm') {
    e.preventDefault();
    const id = document.getElementById('mp-id').value;
    const body = {
      user_id: Number(document.getElementById('mp-user').value),
      date: document.getElementById('mp-date').value,
      text: document.getElementById('mp-text').value,
      inspiration: document.getElementById('mp-inspiration').value.trim() || null,
      story: document.getElementById('mp-story').value.trim() || null,
      status: document.getElementById('mp-status').value,
    };
    try {
      if (id) await api(`/api/social-posts/${id}`, { method: 'PATCH', body });
      else    await api('/api/social-posts', { method: 'POST', body });
      closeModal('modal-post');
      // Depois de repor um rascunho, mostrar a data do post mesmo que a
      // publicação Meta vinculada já esteja concluída.
      if(body.status==='draft' && state.calMode==='day' && body.date)
        state.calDay=body.date;
      toast(id ? 'Post atualizado.' : 'Post criado.', 'check');
      go('calendar');
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'clearForm') {
    e.preventDefault();
    const keep = document.getElementById('mcc-keep').value;
    try {
      const r = await api('/api/social-posts/bulk-delete', { method: 'POST', body: {
        user_id: Number(state.calClientFilter),
        month: activeCalMonth(),
        keep,
      }});
      closeModal('modal-clear-client');
      toast(`${r.deleted} posts apagados.`, 'trash');
      go('calendar');
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'genPostsForm') {
    e.preventDefault();
    if (state.calClientFilter === 'all') { toast('Escolha um cliente primeiro.', 'cancel'); return; }
    const weekdays = Array.from(document.querySelectorAll('#modal-gen-posts .wd-chip input:checked'))
      .map(i => Number(i.value));
    const body = {
      user_id: Number(state.calClientFilter),
      month: activeCalMonth(),
      network: document.getElementById('mgp-net').value,
      posts_per_week: Number(document.getElementById('mgp-ppw').value),
      weekdays,
      skip_existing: document.getElementById('mgp-skip').checked,
    };
    try {
      const r = await api('/api/social-posts/bulk-generate', { method: 'POST', body });
      closeModal('modal-gen-posts');
      toast(`${r.created} posts criados${r.planned !== r.created ? ` (${r.planned - r.created} já existiam)` : ''}.`, 'check');
      go('calendar');
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'planForm') {
    e.preventDefault();
    const id = document.getElementById('pl-id').value;
    const body = {
      category: document.getElementById('pl-cat').value,
      period: document.getElementById('pl-period').value,
      name: document.getElementById('pl-name').value,
      description: document.getElementById('pl-desc').value,
      price: Number(document.getElementById('pl-price').value),
      features: document.getElementById('pl-feats').value.split('\n').map(s => s.trim()).filter(Boolean),
      is_featured: document.getElementById('pl-featured').checked,
    };
    try {
      if (id) {
        await api(`/api/plans/${id}`, { method: 'PATCH', body });
        toast('Plano atualizado.', 'check');
      } else {
        await api('/api/plans', { method: 'POST', body });
        toast('Plano criado.', 'check');
      }
      closeModal('modal-plan'); e.target.reset();
      go('plans');
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'quoteForm') {
    e.preventDefault();
    const id = document.getElementById('q-id').value;
    const items = Array.from(document.querySelectorAll('#q-items .quote-item')).map(row => ({
      label: row.querySelector('.q-label').value,
      detail: row.querySelector('.q-detail').value,
      amount: Number(row.querySelector('.q-amount').value) || 0,
    })).filter(x => x.label);
    const body = {
      number: document.getElementById('q-number').value,
      title: document.getElementById('q-title').value,
      description: document.getElementById('q-description').value.trim() || null,
      valid_until: document.getElementById('q-valid').value || null,
      items,
    };
    // Em "novo orçamento" decide-se cliente vs prospect; em edição mantém-se o utilizador.
    if (id) {
      body.status = document.getElementById('q-status').value;
    } else if (state._quoteMode === 'prospect') {
      const email = (document.getElementById('q-prospect-email').value || '').trim();
      const name  = (document.getElementById('q-prospect-name').value || '').trim();
      if (!name || !email) { toast('Indique nome e email do prospect.', 'cancel'); return; }
      body.prospect = {
        name, email,
        company: document.getElementById('q-prospect-company').value.trim() || null,
        phone:   document.getElementById('q-prospect-phone').value.trim() || null,
      };
    } else {
      body.user_id = Number(document.getElementById('q-user').value);
      if (!body.user_id) { toast('Escolha um cliente.', 'cancel'); return; }
    }
    try {
      if (id) {
        await api(`/api/quotes/${id}`, { method: 'PATCH', body });
        toast('Orçamento atualizado.', 'check');
      } else {
        const r = await api('/api/quotes', { method: 'POST', body });
        if (r.public_token) {
          toast('Orçamento guardado. Pode revê-lo e enviar quando estiver pronto.', 'check');
        } else {
          toast('Orçamento guardado. Pode revê-lo e enviar quando estiver pronto.', 'check');
        }
      }
      closeModal('modal-quote'); e.target.reset();
      document.getElementById('q-id').value = '';
      go('quotes');
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'invoiceForm') {
    e.preventDefault();
    const body = {
      number: document.getElementById('i-number').value,
      user_id: Number(document.getElementById('i-user').value),
      description: document.getElementById('i-desc').value,
      amount: Number(document.getElementById('i-amount').value),
      status: document.getElementById('i-status').value,
    };
    try {
      await api('/api/invoices', { method: 'POST', body });
      closeModal('modal-invoice'); e.target.reset();
      toast('Fatura emitida.', 'check');
      go('invoices');
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'noteForm') {
    e.preventDefault();
    const body_txt = document.getElementById('note-body').value;
    try {
      await api('/api/notes', { method: 'POST', body: {
        about_user_id: state.selectedClientId, body: body_txt
      }});
      document.getElementById('note-body').value = '';
      await renderNotesPanel(state.selectedClientId);
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'msgForm') {
    e.preventDefault();
    const body_txt = document.getElementById('msg-body').value;
    try {
      await api(`/api/tickets/${state.currentTicket.id}/messages`, { method: 'POST', body: { body: body_txt } });
      await openTicket(state.currentTicket.id);
    } catch (err) { toast(err.message, 'cancel'); }
  }
});

document.addEventListener('click', async (e) => {
  if (e.target.id === 'mp-delete-btn') {
    const id = document.getElementById('mp-id').value;
    if (!id || !await window.duitConfirm('Apagar este post?')) return;
    try {
      await api(`/api/social-posts/${id}`, { method: 'DELETE' });
      closeModal('modal-post');
      toast('Post apagado.', 'trash');
      go('calendar');
    } catch (err) { toast(err.message, 'cancel'); }
  }
});

// O cliente edita o planeamento editorial existente. Só o administrador
// tem este botão e faz a passagem para o compositor Meta; não publica nada.
document.getElementById('mp-transfer-media-btn')?.addEventListener('click',async()=>{
  const id=Number(document.getElementById('mp-id').value);
  if(!Number.isSafeInteger(id)||id<=0)return toast('Guarde primeiro o post no calendário.','cancel');
  const client=Number(document.getElementById('mp-user').value);
  const date=document.getElementById('mp-date').value;
  const caption=document.getElementById('mp-text').value;
  const inspiration=document.getElementById('mp-inspiration').value;
  const story=document.getElementById('mp-story').value;
  const status=document.getElementById('mp-status').value;
  const button=document.getElementById('mp-transfer-media-btn');
  button.disabled=true;
  try{
    // Guarda eventuais alterações editoriais antes da preparação, sem
    // alterar o estado e sem criar publicações remotas.
    await api('/api/social-posts/'+id,{
      method:'PATCH',body:{user_id:client,date,text:caption,
        inspiration:inspiration.trim()||null,story:story.trim()||null,status}
    });
    closeModal('modal-post');
    await abrirPostEditorialNaMedia({client,date,kind:'post',
      handoff:{sourceId:id,caption,inspiration,story}});
  }catch(err){toast('Não foi possível preparar o post: '+err.message,'cancel');}
  finally{button.disabled=false;}
});
