/* =========================================================================
   DUIT — cliente.js · Área do cliente (SPA)
   ========================================================================= */

const state = {
  me: null,
  summary: null,
  view: 'home',
  calMonth: monthKey(new Date()),
  faqOpen: new Set(),
  currentTicket: null,
  currentQuote: null,
  currentMockupId: null,
  currentProjectId: null,
};

function canClient(key){
  if(!state.me) return false;
  if(Number(state.me.is_account_owner)!==0) return true;
  return !!(state.me.permissions&&state.me.permissions[key]);
}
function isAccountOwner(){
  return !!state.me && Number(state.me.is_account_owner)!==0;
}

/* ---- Boot ---- */
(async function boot() {
  try {
    state.me = await api('/api/auth/me');
    if (!state.me) return;
    if (state.me.role !== 'client') { window.location.href = '/admin.html'; return; }
    await refreshSummary();
    renderShell();
    // Restaurar vista após logout por inatividade (?view=xxx).
    const requested = (new URLSearchParams(window.location.search).get('view')) || '';
    const initial = requested || (isAccountOwner() ? 'home' : (canClient('calendar_view') ? 'calendar' : canClient('support_view') ? 'support' : 'profile'));
    try { window.history.replaceState({}, document.title, window.location.pathname); } catch (e) {}
    go(initial);
  } catch (e) {
    console.error(e);
    window.location.href = '/';
  }
})();

async function refreshSummary() {
  try { state.summary = await api('/api/client-summary'); } catch (e) { state.summary = null; }
}

/* ---- Shell (sidebar + nav) ---- */
function renderShell() {
  const companyName = state.me.account_company || state.me.company || 'Cliente';
  const companyBrand = document.getElementById('client-company-brand');
  if (companyBrand) companyBrand.textContent = companyName;
  document.getElementById('side-avatar').textContent = initials(state.me.name);
  document.getElementById('side-name').textContent = state.me.name;
  document.getElementById('side-role').textContent = isAccountOwner() ? 'Proprietário' : companyName;

  const nav = document.getElementById('nav');
  const s = state.summary || {};
  // Apenas alertas: contam-se itens novos / não lidos / por decidir.
  // Quando o cliente entra na vista correspondente, o servidor marca como visto e o badge desaparece.
  const items = [
    ...(isAccountOwner() ? [{ id:'home',icon:'home',label:'Início' }] : []),
    ...(canClient('subs_view') ? [{ id:'subs',icon:'box',label:'Subscrições' }] : []),
    ...(canClient('projects_view') ? [{ id:'projects',icon:'folder',label:'Projetos',alert:s.unreadProjectNotes,alertTitle:`${s.unreadProjectNotes||0} nota(s) nova(s da DUIT)` }] : []),
    ...(canClient('calendar_view') ? [{ id:'calendar',icon:'cal',label:'Calendário' }] : []),
    ...(canClient('quotes_view') ? [{ id:'quotes',icon:'quote',label:'Orçamentos',alert:s.pendingQuotes,alertTitle:`${s.pendingQuotes||0} orçamento(s) por decidir` }] : []),
    ...(isAccountOwner() ? [{id:'invoices',icon:'quote',label:'Documentos'}] : []),
    ...(canClient('support_view') ? [{ id:'support',icon:'chat',label:'Apoio',alert:s.unreadClientTickets,alertTitle:`${s.unreadClientTickets||0} pedido(s) com nova resposta da DUIT` }] : []),
    ...(isAccountOwner() || canClient('users_manage') ? [{ id:'team',icon:'users',label:'Equipa' }] : []),
    { id:'profile',icon:'user',label:'Perfil' },
  ];
  nav.innerHTML = `
    <div class="nav-section">Área do cliente</div>
    ${items.map(it => `
      <button class="nav-item" data-view="${it.id}" ${it.alert ? `title="${it.alertTitle || ''}"` : ''}>
        ${svg(it.icon)}
        <span>${it.label}</span>
        ${it.alert ? `<span class="badge-alert">${it.alert}</span>` : ''}
      </button>
    `).join('')}
  `;
  nav.querySelectorAll('.nav-item').forEach(b => {
    b.addEventListener('click', () => go(b.dataset.view));
  });
  setActive();
}

function setActive() {
  document.querySelectorAll('.nav-item').forEach(b => {
    b.classList.toggle('active', b.dataset.view === state.view);
  });
}

async function go(view) {
  state.view = view;
  setActive();
  const main = document.getElementById('main');
  main.innerHTML = `<div class="empty">A carregar…</div>`;
  try {
    if (view === 'home') {
      if(!isAccountOwner()) throw new Error('Sem permissão para esta área.');
      await viewHome(main);
    }
    else if (view === 'subs')      await viewSubs(main);
    else if (view === 'projects')  await viewProjects(main);
    else if (view === 'calendar')  await viewCalendar(main);
    else if (view === 'quotes')    await viewQuotes(main);
    else if (view === 'support')   await viewSupport(main);
    else if (view === 'profile')   await viewProfile(main);
    else if (view === 'team')      await viewTeam(main);
    // views ainda implementadas mas sem entrada no menu:
    else if (view === 'mockups')   await viewMockups(main);
    else if (view === 'invoices')  await viewInvoices(main);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="empty">Erro: ${escapeHtml(e.message)}</div>`;
  }
  await refreshSummary();
  renderShell();
}

/* =========================================================================
   HOME
   ========================================================================= */
async function viewHome(main) {
  const [subs, projs, invs, announcements] = await Promise.all([
    api('/api/subscriptions'),
    api('/api/projects'),
    api('/api/invoices'),
    api('/api/announcements').catch(() => []),
  ]);
  const s = state.summary || {};
  const now = new Date();
  const hour = now.getHours();
  const greet = hour < 12 ? 'Bom dia' : hour < 19 ? 'Boa tarde' : 'Boa noite';
  const firstName = (state.me.name || '').split(' ')[0];

  const nextRenewal = subs
    .filter(x => x.status === 'active' && x.renewal_date)
    .sort((a,b) => new Date(a.renewal_date) - new Date(b.renewal_date))[0];

  const activeProj = projs.filter(p => p.stage !== 'done' && p.stage !== 'cancelled').slice(0, 3);
  const revised = Array.isArray(s.revisedQuotes) ? s.revisedQuotes : [];
  const renewals = Array.isArray(s.upcomingSocialRenewals) ? s.upcomingSocialRenewals : [];

  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Olá</div>
        <h1>${greet}, ${escapeHtml(firstName)}.</h1>
        <p class="lede">Tudo o que a DUIT está a tratar, num só sítio.</p>
      </div>
      <div class="page-head-actions">
        <button class="btn btn-ghost" onclick="go('support')">${svg('chat')} Abrir pedido</button>
        <button class="btn btn-yellow" onclick="go('projects')">${svg('folder')} Os meus projetos</button>
      </div>
    </div>

    ${(announcements || []).map(a => {
      const styles = {
        info:    { bg: '#e8f0fe', border: '#9bb8dc', color: '#1c3a5c' },
        success: { bg: '#e8f5e8', border: '#9bce9b', color: '#2a5e2a' },
        warning: { bg: '#fffbe6', border: '#ecd96a', color: '#5a4a00' },
        urgent:  { bg: '#fff0ee', border: '#f4baba', color: '#9a2828' },
      };
      const s = styles[a.kind] || styles.info;
      return `
        <div class="card" style="margin-bottom:12px; border-left:4px solid ${s.border}; background:${s.bg}; color:${s.color};">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px;">
            <div style="flex:1; min-width:0;">
              <h3 style="margin:0 0 6px 0; font-family:'Clash Display'; font-size:18px; color:${s.color};">${escapeHtml(a.title)}</h3>
              <div style="font-size:14px; line-height:1.55; white-space:pre-wrap;">${escapeHtml(a.body)}</div>
            </div>
            ${a.dismissible ? `<button onclick="dismissAnnouncement(${a.id})" title="Dispensar este aviso" style="background:transparent; border:0; color:${s.color}; opacity:0.65; cursor:pointer; padding:4px 8px; font-size:18px; line-height:1;">×</button>` : ''}
          </div>
        </div>
      `;
    }).join('')}

    ${renewals.length ? `
      <div class="card" style="margin-bottom:14px; border-left:4px solid #ffd60a; background:#fffbe6;">
        <div style="display:flex; align-items:flex-start; gap:14px; flex-wrap:wrap;">
          <div style="flex:1; min-width:240px;">
            <div class="eyebrow" style="margin-bottom:6px; color:#5a4a00;">Renovação automática</div>
            <h3 style="margin:0 0 6px 0; font-family:'Clash Display'; font-size:20px;">
              ${renewals.length === 1
                ? 'O seu plano de redes sociais será renovado automaticamente.'
                : `${renewals.length} planos de redes sociais serão renovados automaticamente.`}
            </h3>
            <ul style="margin:8px 0 0 0; padding-left:18px; color:#5a4a00; font-size:14px; line-height:1.7;">
              ${renewals.map(r => `<li><strong>${escapeHtml(r.label)}</strong> — ${fmtMoney(r.price)}/mês · ${fmtDate(r.renewal_date, true)}</li>`).join('')}
            </ul>
            <p style="margin:10px 0 0 0; color:#5a4a00; font-size:13px; line-height:1.5;">
              Caso não pretenda renovar, agradecemos que entre em contacto pelo menu Subscrições.
            </p>
          </div>
        </div>
      </div>
    ` : ''}

    ${revised.length ? `
      <div class="card" style="margin-bottom:20px; border-left:4px solid #ffd60a; background:#fffbe6;">
        <div style="display:flex; align-items:flex-start; gap:14px; flex-wrap:wrap;">
          <div style="flex:1; min-width:240px;">
            <div class="eyebrow" style="margin-bottom:6px; color:#5a4a00;">${revised.length === 1 ? 'Orçamento revisto' : 'Orçamentos revistos'}</div>
            <h3 style="margin:0 0 6px 0; font-family:'Clash Display'; font-size:20px;">
              ${revised.length === 1
                ? 'Tem um orçamento revisto à sua espera.'
                : `Tem ${revised.length} orçamentos revistos à sua espera.`}
            </h3>
            <p style="margin:0; color:#5a4a00; font-size:14px; line-height:1.5;">
              A equipa DUIT preparou uma nova versão com base no feedback partilhado. Por favor consulte e indique se aceita ou cancela.
            </p>
            <div style="margin-top:10px; display:flex; flex-wrap:wrap; gap:8px;">
              ${revised.slice(0, 3).map(q => `
                <button class="btn btn-yellow btn-sm" onclick="openQuote(${q.id})" style="font-size:13px;">
                  ${escapeHtml(q.title)} (Nº ${escapeHtml(q.number)}) →
                </button>
              `).join('')}
              ${revised.length > 3 ? `<button class="btn btn-ghost btn-sm" onclick="go('quotes')">Ver todos os orçamentos</button>` : ''}
            </div>
          </div>
        </div>
      </div>
    ` : ''}

    <div class="grid g-3">
      <div class="card stat y">
        <div class="eyebrow">Subscrições ativas</div>
        <div class="value">${s.activeSubs || 0}</div>
        <div class="delta">${fmtMoney(s.monthTotal || 0)}/mês</div>
      </div>
      <div class="card stat dark">
        <div class="eyebrow">Projetos em curso</div>
        <div class="value">${s.openProjects || 0}</div>
        <div class="delta">DUIT a trabalhar</div>
      </div>
      <div class="card stat">
        <div class="eyebrow">Orçamentos</div>
        <div class="value">${s.pendingQuotes || 0}</div>
        <div class="delta">por decidir</div>
      </div>
    </div>

    <div class="section-head">
      <h2>Projetos em curso</h2>
      <button class="link" onclick="go('projects')">Ver todos ${svg('arrow')}</button>
    </div>
    <div class="card table-card">
      ${activeProj.length === 0 ? `<div class="empty">Sem projetos ativos.</div>` :
        activeProj.map(p => projectRow(p)).join('')}
    </div>

    ${s.hasSocial ? `
      <div class="section-head" style="margin-top:24px;">
        <h2>Redes sociais</h2>
        <button class="link" onclick="go('calendar')">Abrir calendário ${svg('arrow')}</button>
      </div>
      <div class="card">
        <p style="color:var(--muted); font-size:13px; margin:0 0 14px 0;">
          Resumo dos posts agendados, publicados e em rascunho nos últimos meses.
        </p>
        ${(s.socialPostStats || []).length === 0 ? `
          <div class="empty" style="padding:20px 0;">Sem posts registados nos últimos meses.</div>
        ` : `
          <div class="card table-card" style="padding:0; border:1px solid var(--line-2); border-radius:10px; overflow:hidden;">
            <table class="table">
              <thead><tr>
                <th>Mês</th>
                <th style="text-align:right;">Publicados</th>
                <th style="text-align:right;">Agendados</th>
                <th style="text-align:right;">Rascunhos</th>
                <th style="text-align:right;">Cancelados</th>
                <th style="text-align:right;">Total</th>
              </tr></thead>
              <tbody>
                ${(s.socialPostStats || []).map(m => {
                  const dt = new Date(m.month + '-01');
                  const label = dt.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
                  return `
                    <tr>
                      <td><strong>${escapeHtml(label)}</strong></td>
                      <td style="text-align:right; color:#2a8a2a;"><strong>${m.published || 0}</strong></td>
                      <td style="text-align:right; color:#5a4a00;"><strong>${m.scheduled || 0}</strong></td>
                      <td style="text-align:right; color:var(--muted);">${m.draft || 0}</td>
                      <td style="text-align:right; color:#9a2828;">${m.cancelled || 0}</td>
                      <td style="text-align:right;"><strong>${m.total || 0}</strong></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    ` : ''}

    <div class="grid g-2" style="margin-top:24px;">
      <div class="card">
        <h3 style="margin-bottom:14px;">Próxima renovação</h3>
        ${nextRenewal ? `
          <div>
            <div style="font-family:'Clash Display'; font-size:22px; margin-bottom:6px;">
              ${escapeHtml(nextRenewal.name)}
            </div>
            <div style="color:var(--muted); font-size:13px; margin-bottom:14px;">
              ${fmtDate(nextRenewal.renewal_date, true)}
              · ${fmtMoney(nextRenewal.price)} / ${nextRenewal.period}
            </div>
            <button class="btn btn-ghost btn-sm" onclick="go('subs')">Ver subscrições</button>
          </div>
        ` : `<div class="empty">Nenhuma renovação agendada.</div>`}
      </div>
      <div class="card">
        <h3 style="margin-bottom:14px;">Últimas faturas</h3>
        ${invs.slice(0,3).map(i => `
          <div style="display:flex; justify-content:space-between; padding:10px 0; border-bottom:1px solid var(--line-2);">
            <div>
              <div style="font-weight:500; font-size:14px;">${escapeHtml(i.description)}</div>
              <div style="font-size:12px; color:var(--muted);">${i.number} · ${fmtDate(i.issued_at)}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-weight:500;">${fmtMoney(i.amount)}</div>
              ${statusPill(i.status)}
            </div>
          </div>
        `).join('') || `<div class="empty">Sem faturas.</div>`}
      </div>
    </div>
  `;
}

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

function projectRow(p) {
  const { stages, labels } = renderProjectStages(p.stage);
  const unread = Number(p.unread_notes) || 0;
  return `
    <div class="project-row ${unread > 0 ? 'has-unread' : ''}" onclick="openProject(${p.id})" style="cursor:pointer;">
      <div style="min-width:220px; max-width:280px;">
        <div class="project-title" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span>${escapeHtml(p.name)}</span>
          ${unread > 0 ? `<span class="badge-alert" title="${unread} nota(s) novas da DUIT">${unread}</span>` : ''}
        </div>
        <div class="project-meta">${p.deadline ? 'Entrega ' + fmtDate(p.deadline) : 'Sem data definida'}</div>
      </div>
      <div style="flex:1; min-width:220px;">
        <div class="project-stages">${stages}</div>
        <div class="stage-labels">${labels}</div>
      </div>
      ${statusPillForStage(p.stage)}
    </div>
  `;
}

function statusPillForStage(stage) {
  if (stage === 'done') return `<span class="pill ok">${svg('check')} Concluído</span>`;
  if (stage === 'cancelled') return `<span class="pill muted">Cancelado</span>`;
  if (stage === 'final_review') return `<span class="pill warn">A sua ação</span>`;
  return `<span class="pill y-soft">Em curso</span>`;
}

/* =========================================================================
   SUBS
   ========================================================================= */
async function viewSubs(main) {
  const rows = await api('/api/subscriptions');
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">As suas subscrições</div>
        <h1>Subscrições</h1>
        <p class="lede">Aqui pode consultar tudo o que tem ativo com a DUIT. Cada serviço pode ter o seu próprio período (mensal ou anual). Pode pedir cancelamento a qualquer momento — analisamos em 48h.</p>
      </div>
    </div>
    ${rows.length === 0 ? `
      <div class="card"><div class="empty">Sem subscrições ativas.</div></div>
    ` : rows.map(r => `
      <div class="card" style="margin-bottom:16px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:14px; flex-wrap:wrap; margin-bottom:14px;">
          <div>
            <div style="font-family:'Clash Display'; font-size:20px;">${escapeHtml(r.name)}</div>
            <div style="font-size:12px; color:var(--muted); margin-top:2px;">
              ${(r.items || []).length} ${((r.items || []).length === 1 ? 'serviço' : 'serviços')}${r.renewal_date ? ' · próxima renovação ' + fmtDate(r.renewal_date) : ''}
            </div>
          </div>
          <div style="text-align:right;">
            ${statusPill(r.status)}
            <div style="margin-top:6px; font-family:'Clash Display'; font-size:18px;">
              ${r.period === 'misto'
                ? `${r.monthlyTotal > 0 ? fmtMoney(r.monthlyTotal) + '/mês' : ''}${r.monthlyTotal > 0 && r.yearlyTotal > 0 ? ' · ' : ''}${r.yearlyTotal > 0 ? fmtMoney(r.yearlyTotal) + '/ano' : ''}`
                : `${fmtMoney(r.price)}<span style="color:var(--muted); font-size:13px;">/${r.period}</span>`}
            </div>
          </div>
        </div>

        <div style="border-top:1px solid var(--line-2); padding-top:10px;">
          ${(r.items || []).length === 0
            ? `<div class="empty" style="padding:12px 0;">Sem serviços associados.</div>`
            : (r.items || []).map(it => {
              const inactive = it.status === 'cancelled' || it.status === 'expired' || it.status === 'paused';
              return `
              <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-bottom:1px dashed var(--line-2); gap:10px; flex-wrap:wrap; ${inactive ? 'opacity:0.65;' : ''}">
                <div style="min-width:200px;">
                  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <div style="font-weight:500; ${it.status === 'cancelled' ? 'text-decoration:line-through;' : ''}">${escapeHtml(it.label)}</div>
                    ${it.plan_category ? typePill(it.plan_category) : ''}
                    ${it.status && it.status !== 'active' ? statusPill(it.status) : ''}
                  </div>
                  <div style="font-size:12px; color:var(--muted); margin-top:2px;">
                    ${it.detail ? escapeHtml(it.detail) + ' · ' : ''}${it.period === 'ano' ? 'anual' : 'mensal'}${it.renewal_date ? ' · renova ' + fmtDate(it.renewal_date) : ''}
                  </div>
                </div>
                <div style="text-align:right;">
                  ${it.discount > 0 ? `<div style="font-size:11px; color:var(--muted); text-decoration:line-through;">${fmtMoney(it.default_price)}</div>` : ''}
                  <div><strong>${fmtMoney(it.price)}</strong><span style="color:var(--muted); font-size:12px;">/${it.period}</span></div>
                  ${it.discount > 0 ? `<div style="font-size:11px; color:#2a8a2a;">desconto ${fmtMoney(it.discount)}</div>` : ''}
                </div>
              </div>
            `;}).join('')}
        </div>

        ${r.status === 'active' ? `
          <div style="text-align:right; margin-top:12px;">
            <button class="btn btn-ghost btn-sm" onclick="openCancel(${r.id})">Pedir cancelamento</button>
          </div>
        ` : ''}
      </div>
    `).join('')}
  `;
}

async function dismissAnnouncement(id) {
  try {
    await api(`/api/announcements/${id}/dismiss`, { method: 'POST' });
    go('home');
  } catch (err) { toast(err.message, 'cancel'); }
}

async function openCancel(subId) {
  document.getElementById('c-sub-id').value = subId;
  document.getElementById('c-reason').selectedIndex = 0;
  document.getElementById('c-comment').value = '';

  const wrap = document.getElementById('c-items-wrap');
  const itemsBox = document.getElementById('c-items');
  const allCheck = document.getElementById('c-all');
  itemsBox.innerHTML = '<div class="empty" style="padding:10px 0; font-size:13px;">A carregar serviços…</div>';
  wrap.style.display = '';

  try {
    const sub = await api(`/api/subscriptions/${subId}`);
    // Apenas serviços ativos podem ser cancelados — pausados/cancelados/expirados ficam de fora.
    const items = (Array.isArray(sub.items) ? sub.items : []).filter(it => it.status === 'active');
    if (items.length === 0) {
      itemsBox.innerHTML = '<div class="empty" style="padding:10px 0; font-size:13px;">Sem serviços disponíveis para cancelar.</div>';
      wrap.style.display = 'none';
    } else if (items.length === 1) {
      // Apenas um serviço — mostra-o como "todos" implícitos
      itemsBox.innerHTML = `
        <div style="padding:10px 12px; border:1px solid var(--line); border-radius:10px; font-size:13px;">
          <strong>${escapeHtml(items[0].label)}</strong>
          <div style="color:var(--muted); font-size:12px; margin-top:2px;">
            ${fmtMoney(items[0].price)}/${items[0].period}${items[0].renewal_date ? ' · renova ' + fmtDate(items[0].renewal_date) : ''}
          </div>
        </div>`;
      // Esconde o "Selecionar todos" quando só há um — fica implícito
      allCheck.checked = true;
      allCheck.parentElement.style.display = 'none';
    } else {
      allCheck.parentElement.style.display = '';
      allCheck.checked = true;
      itemsBox.innerHTML = items.map(it => `
        <label style="display:flex; align-items:center; gap:10px; padding:10px 12px; border:1px solid var(--line); border-radius:10px; margin-bottom:8px; cursor:pointer;">
          <input type="checkbox" class="c-item" data-id="${it.id}" checked
                 style="width:18px; height:18px; accent-color:#ffd60a;"
                 onchange="updateCancelMaster()">
          <div style="flex:1; min-width:0;">
            <div style="font-weight:500; font-size:14px;">${escapeHtml(it.label)}</div>
            <div style="font-size:12px; color:var(--muted); margin-top:2px;">
              ${fmtMoney(it.price)}/${it.period}${it.renewal_date ? ' · renova ' + fmtDate(it.renewal_date) : ''}
            </div>
          </div>
        </label>
      `).join('');
      // Master toggle: marca/desmarca todos
      allCheck.onchange = (e) => {
        document.querySelectorAll('#c-items .c-item').forEach(cb => { cb.checked = e.target.checked; });
      };
    }
  } catch (err) {
    itemsBox.innerHTML = `<div class="empty" style="padding:10px 0; font-size:13px;">Erro ao carregar serviços: ${escapeHtml(err.message)}</div>`;
  }

  openModal('modal-cancel');
}

// Sincroniza o master "Selecionar todos" com base nos checkboxes individuais
function updateCancelMaster() {
  const all = document.getElementById('c-all');
  const checks = Array.from(document.querySelectorAll('#c-items .c-item'));
  if (!all || checks.length === 0) return;
  const total = checks.length;
  const checked = checks.filter(c => c.checked).length;
  all.checked = (checked === total);
  all.indeterminate = (checked > 0 && checked < total);
}

/* =========================================================================
   PROJETOS
   ========================================================================= */
async function viewProjects(main) {
  const rows = await api('/api/projects');
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">DUIT a trabalhar consigo</div>
        <h1>Projetos</h1>
        <p class="lede">Clique num projeto para consultar os detalhes e enviar uma nota. A cada mudança de fase, receberá um email.</p>
      </div>
    </div>
    <div class="card table-card">
      ${rows.length === 0 ? `<div class="empty">Sem projetos.</div>` : rows.map(projectRow).join('')}
    </div>
  `;
}

async function openProject(id) {
  state.currentProjectId = id;
  const main = document.getElementById('main');
  main.innerHTML = `<div class="card"><div class="empty">A carregar projeto…</div></div>`;
  let p, msgs;
  try {
    [p, msgs] = await Promise.all([
      api(`/api/projects/${id}`),
      api(`/api/projects/${id}/messages`),
    ]);
  } catch (err) {
    main.innerHTML = `<div class="card"><div class="empty">Não foi possível carregar o projeto.</div></div>`;
    return;
  }

  const { stages, labels } = renderProjectStages(p.stage);

  const threadHtml = msgs.length === 0
    ? `<div class="empty" style="padding:20px 0;">Ainda não existem notas neste projeto. Envie a primeira em baixo.</div>`
    : msgs.map((m, i) => {
        const prev = msgs[i - 1];
        const sameSender = prev && prev.author_id === m.author_id
          && (new Date(m.created_at) - new Date(prev.created_at)) < 5 * 60 * 1000;
        const mine = m.author_id === state.me.id;
        const authorLabel = `${escapeHtml(m.author_name)}${m.author_role === 'admin' ? ' · DUIT' : ''} · ${fmtDateTime(m.created_at)}`;
        return `
          <div class="bubble ${mine ? 'mine' : ''}">
            ${sameSender ? '' : `<div class="author">${authorLabel}</div>`}
            <div>${escapeHtml(m.body).replace(/\n/g, '<br>')}</div>
          </div>`;
      }).join('');

  const canSend = p.stage !== 'cancelled';

  main.innerHTML = `
    <div class="page-head">
      <div>
        <button class="btn btn-ghost btn-sm" onclick="go('projects')">← Voltar aos projetos</button>
        <h1 style="margin-top:8px;">${escapeHtml(p.name)}</h1>
        <p class="lede">${p.deadline ? 'Entrega prevista: ' + fmtDate(p.deadline, true) : 'Sem data de entrega definida'} · Atualizado a ${fmtDate(p.updated_at)}</p>
      </div>
      ${statusPillForStage(p.stage)}
    </div>

    <div class="card" style="margin-bottom:18px;">
      <div style="display:flex; gap:8px; align-items:center; margin-bottom:10px;">
        <span class="eyebrow" style="margin:0;">Fase atual</span>
        <strong style="font-size:14px;">${stageLabel(p.stage)}</strong>
      </div>
      <div style="margin-top:6px;">
        <div class="project-stages">${stages}</div>
        <div class="stage-labels">${labels}</div>
      </div>
      ${p.description ? `
        <hr style="border:none; border-top:1px solid var(--line); margin:18px 0;">
        <div class="eyebrow" style="margin-bottom:6px;">Descrição</div>
        <div style="font-size:14px; line-height:1.6; color:var(--text);">${escapeHtml(p.description).replace(/\n/g,'<br>')}</div>
      ` : ''}
      <div style="margin-top:14px; padding:10px 14px; border:1px dashed var(--line); border-radius:10px; color:var(--muted); font-size:13px;">
        Esta vista é apenas de consulta. Para sugerir alterações, utilize o campo de notas mais abaixo — a equipa DUIT irá responder por aqui e por email.
      </div>
    </div>

    <div class="card">
      <h3 style="margin-bottom:6px;">Notas do projeto</h3>
      <p style="color:var(--muted); font-size:13px; margin-bottom:14px;">Conversa entre o cliente e a equipa DUIT sobre este projeto. Cada nova nota é também enviada por email.</p>
      <div class="thread" style="margin-bottom:6px;">
        ${threadHtml}
      </div>
      ${canSend ? `
        <form id="projectMsgForm">
          <div class="field">
            <label>Enviar nova nota</label>
            <textarea id="pmsg-body" rows="3" required placeholder="Descreva a sua dúvida, sugestão ou comentário…"></textarea>
          </div>
          <div class="modal-actions">
            <button class="btn btn-yellow" type="submit">Enviar nota ${svg('arrow')}</button>
          </div>
        </form>
      ` : `
        <div class="empty">O projeto encontra-se cancelado. Não é possível adicionar novas notas.</div>
      `}
    </div>
  `;
}

/* =========================================================================
   MOCKUPS
   ========================================================================= */
async function viewMockups(main) {
  const rows = await api('/api/mockups');
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Aprovações</div>
        <h1>Mockups</h1>
        <p class="lede">Clique num mockup para o consultar, pedir alterações ou aprovar.</p>
      </div>
    </div>
    <div class="mockup-grid">
      ${rows.length === 0 ? `<div class="empty" style="grid-column:1/-1">Nada a aprovar.</div>` :
        rows.map(m => `
          <div class="mockup-card" onclick="openMockup(${m.id})">
            ${mockupThumb(m.thumb_style, m.title)}
            <div class="mockup-info">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <div>
                  <div class="mockup-title">${escapeHtml(m.title)}</div>
                  <div class="mockup-meta">${escapeHtml(m.project_name)} · v${m.version}</div>
                </div>
                ${statusPill(m.status)}
              </div>
            </div>
          </div>
        `).join('')}
    </div>
  `;
}

async function openMockup(id) {
  const mockups = await api('/api/mockups');
  const m = mockups.find(x => x.id === id);
  if (!m) return;
  state.currentMockupId = id;
  document.getElementById('mk-title').textContent = m.title;
  document.getElementById('mk-meta').textContent = `${m.project_name} · v${m.version} · ${fmtDate(m.created_at)}`;
  const thumb = document.getElementById('mk-thumb');
  thumb.className = `mockup-thumb ${m.thumb_style || 'yellow'}`;
  thumb.style = 'aspect-ratio:16/10; margin-bottom:16px; border-radius:12px;';
  thumb.innerHTML = `<span class="mk-label">${escapeHtml(m.title)}</span>`;
  document.getElementById('mk-note').value = m.note || '';
  openModal('modal-mockup');
}

/* =========================================================================
   FICHEIROS
   ========================================================================= */
async function viewFiles(main) {
  const files = await api('/api/files');
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Partilhados com a DUIT</div>
        <h1>Ficheiros</h1>
        <p class="lede">Descarregue o que recebeu e envie o que for necessário.</p>
      </div>
      <div class="page-head-actions">
        <button class="btn btn-yellow" onclick="uploadFile()">${svg('plus')} Enviar ficheiro</button>
      </div>
    </div>
    <div class="card table-card">
      ${files.length === 0 ? `<div class="empty">Sem ficheiros.</div>` : files.map(f => `
        <div class="file-row">
          ${fileKindIcon(f.kind)}
          <div style="flex:1;">
            <div class="file-name">${escapeHtml(f.name)}</div>
            <div class="file-meta">
              ${escapeHtml(f.project_name || 'Sem projeto')} ·
              ${Math.round((f.size_kb || 0)/1024*10)/10} MB ·
              ${f.uploaded_by} · ${fmtDate(f.created_at)}
            </div>
          </div>
          <div style="display:flex; gap:4px;">
            <button class="btn btn-icon" title="Descarregar" onclick="toast('Download iniciado','dl')">${svg('dl')}</button>
            ${f.user_id === state.me.id && f.uploaded_by !== 'DUIT'
              ? `<button class="btn btn-icon" title="Apagar" onclick="deleteFile(${f.id})">${svg('trash')}</button>` : ''}
          </div>
        </div>
      `).join('')}
    </div>
    <input type="file" id="file-input" style="display:none" onchange="onFileChosen(this)">
  `;
}

function uploadFile() { document.getElementById('file-input').click(); }

async function onFileChosen(input) {
  const f = input.files[0]; if (!f) return;
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  const kind = ['pdf','fig','png','jpg','jpeg','zip'].includes(ext) ? ext : 'pdf';
  try {
    await api('/api/files', { method: 'POST', body: {
      name: f.name, kind, size_kb: Math.round(f.size/1024)
    }});
    toast('Ficheiro enviado.', 'check');
    go('files');
  } catch (err) { toast(err.message, 'cancel'); }
  input.value = '';
}

async function deleteFile(id) {
  if (!confirm('Apagar este ficheiro?')) return;
  try { await api(`/api/files/${id}`, { method: 'DELETE' }); toast('Ficheiro apagado.'); go('files'); }
  catch (err) { toast(err.message, 'cancel'); }
}

/* =========================================================================
   CALENDÁRIO (read-only)
   ========================================================================= */
async function viewCalendar(main) {
  const month = state.calMonth;
  const posts = await api(`/api/social-posts?month=${encodeURIComponent(month)}`);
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
      <div class="cal-day ${isToday ? 'today' : ''}">
        <div class="date">${d}</div>
        ${dayPosts.map(p => {
          const netShort = (p.network || '').slice(0,2).toUpperCase();
          return `
          <div class="cal-post ${p.status}" title="${escapeHtml(netLabel(p.network) + ' · ' + p.text + ' · ' + p.status)} — clique para ver/sugerir" onclick="openPostView(${p.id})" style="cursor:pointer;">
            <span class="net">${netShort}</span>
            ${escapeHtml(p.text.slice(0, 20))}${p.text.length > 20 ? '…' : ''}
          </div>`;
        }).join('')}
      </div>
    `);
  }

  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Redes sociais</div>
        <h1>Calendário de publicações</h1>
        <p class="lede">Consulte o que está agendado e aprove as publicações que precisam da sua validação.</p>
      </div>
      <div class="page-head-actions">
        ${canClient('calendar_create') ? `<button class="btn btn-yellow btn-sm" onclick="openClientPostEditor()">+ Novo conteúdo</button>` : ''}
        <button class="btn btn-ghost btn-sm" onclick="shiftMonth(-1)">←</button>
        <strong style="font-family:'Clash Display'; font-size:18px; min-width:180px; text-align:center;">${monthLabel(month)}</strong>
        <button class="btn btn-ghost btn-sm" onclick="shiftMonth(1)">→</button>
      </div>
    </div>
    <div class="cal">
      <div class="cal-grid">
        ${['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map(d => `<div class="cal-dow">${d}</div>`).join('')}
        ${cells.join('')}
      </div>
    </div>
  `;
}

function netCls(n) { return n === 'instagram' ? 'ig' : n === 'facebook' ? 'fb' : 'li'; }

function shiftMonth(delta) {
  const [y, m] = state.calMonth.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  state.calMonth = monthKey(d);
  go('calendar');
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

async function openPostView(id) {
  try {
    const posts = await api(`/api/social-posts?month=${encodeURIComponent(state.calMonth)}`);
    const p = posts.find(x => x.id === id);
    if (!p) { toast('Post não encontrado.', 'cancel'); return; }
    document.getElementById('mp-id').value = p.id;
    document.getElementById('mp-date-view').value = fmtDate(p.date);
    document.getElementById('mp-text-view').value = p.text || '';
    document.getElementById('mp-inspiration-view').value = p.inspiration || '';
    document.getElementById('mp-story-view').value = p.story || '';
    const statusMap = { draft: 'Rascunho', scheduled: 'Agendado', published: 'Publicado', cancelled: 'Cancelado' };
    document.getElementById('mp-status-view').value = statusMap[p.status] || p.status;
    document.getElementById('mp-suggestion').value = '';
    const lede = document.getElementById('modal-post-lede');
    if (lede) lede.textContent = p.client_suggestion
      ? `Já enviou uma sugestão anterior: "${p.client_suggestion}". Pode enviar outra se assim o entender.`
      : 'Consulte o detalhe do conteúdo.';
    const actions=document.querySelector('#modal-post .modal-actions');
    if(actions){
      const extras=[];
      if(canClient('calendar_edit')) extras.push(`<button type="button" class="btn btn-ghost" onclick="openClientPostEditor(${p.id})">Editar</button>`);
      if(canClient('calendar_delete')) extras.push(`<button type="button" class="btn btn-ghost" onclick="deleteClientPost(${p.id})">Apagar</button>`);
      const submit=actions.querySelector('button[type="submit"]');
      if(submit) submit.style.display=canClient('calendar_edit')?'none':'';
      actions.querySelectorAll('.client-post-extra').forEach(x=>x.remove());
      extras.reverse().forEach(html=>actions.insertAdjacentHTML('afterbegin',html.replace('class="btn','class="client-post-extra btn')));
    }
    openModal('modal-post');
  } catch (err) { toast(err.message, 'cancel'); }
}


function clientPermissionOptions(current={}){
  const groups=[
    ['Calendário',[
      ['calendar_view','Ver calendário'],
      ['calendar_create','Inserir conteúdos'],
      ['calendar_edit','Editar conteúdos'],
      ['calendar_delete','Apagar conteúdos']]],
    ['Apoio',[
      ['support_view','Ver pedidos de apoio'],
      ['support_create','Criar pedidos de apoio'],
      ['support_reply','Responder a pedidos de apoio']]],
    ['Outras áreas',[
      ['projects_view','Ver projetos'],
      ['quotes_view','Ver orçamentos'],
      ['subs_view','Ver subscrições'],
      ['payments_view','Ver pagamentos']]]
  ];
  return groups.map(([title,items])=>`
    <div class="card" style="padding:14px;margin-bottom:10px">
      <strong style="display:block;margin-bottom:10px">${title}</strong>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px">
        ${items.map(([key,label])=>`<label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
          <input type="checkbox" data-perm="${key}" ${current[key]?'checked':''} style="width:17px;height:17px;accent-color:#ffd60a"> ${label}
        </label>`).join('')}
      </div>
    </div>`).join('');
}

async function viewTeam(main){
  if(!isAccountOwner()&&!canClient('users_manage')) throw new Error('Sem permissão para gerir utilizadores.');
  const rows=await api('/api/client-users');
  main.innerHTML=`
    <div class="page-head">
      <div><div class="eyebrow">Conta ${escapeHtml(state.me.account_company||state.me.company||'')}</div><h1>Equipa</h1>
      <p class="lede">Crie acessos individuais e escolha exatamente o que cada pessoa pode fazer.</p></div>
      <div class="page-head-actions"><button class="btn btn-yellow" onclick="openTeamUserEditor()">+ Adicionar utilizador</button></div>
    </div>
    <div class="card table-card">
      <table class="table">
        <thead><tr><th>Utilizador</th><th>Tipo</th><th>Acesso</th><th>Permissões</th><th></th></tr></thead>
        <tbody>
          ${rows.map(u=>{
            const owner=Number(u.is_account_owner)!==0 && !u.parent_user_id;
            const perms=u.permissions||{};
            const labels=[];
            if(perms.calendar_view)labels.push('Calendário');
            if(perms.calendar_create)labels.push('Criar conteúdos');
            if(perms.support_view)labels.push('Apoio');
            if(perms.projects_view)labels.push('Projetos');
            if(perms.quotes_view)labels.push('Orçamentos');
            return `<tr>
              <td><strong>${escapeHtml(u.name)}</strong><div style="font-size:11px;color:var(--muted)">${escapeHtml(u.email)}</div></td>
              <td>${owner?'<span class="pill accent">Proprietário</span>':'<span class="pill">Utilizador</span>'}</td>
              <td>${Number(u.is_active)!==0?'<span class="pill ok">Ativo</span>':'<span class="pill err">Suspenso</span>'}</td>
              <td style="font-size:12px;color:var(--muted)">${owner?'Acesso total':(labels.join(' · ')||'Sem permissões')}</td>
              <td style="text-align:right;white-space:nowrap">
                ${owner?'':`<button class="btn btn-icon" onclick='openTeamUserEditor(${JSON.stringify(JSON.stringify(u))})'>✎</button>
                  <button class="btn btn-sm ${Number(u.is_active)!==0?'btn-ghost':'btn-yellow'}" onclick="toggleTeamUser(${u.id},${Number(u.is_active)!==0?0:1})">${Number(u.is_active)!==0?'Suspender':'Reativar'}</button>`}
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
}

function openTeamUserEditor(serialized){
  let user=null;
  if(serialized){
    try{user=JSON.parse(serialized)}catch(_){}
  }
  document.getElementById('team-user-editor')?.remove();
  const overlay=document.createElement('div');
  overlay.id='team-user-editor'; overlay.className='overlay open';
  overlay.innerHTML=`<div class="modal" style="max-width:760px">
    <div style="display:flex;justify-content:space-between;gap:12px;align-items:start">
      <div><div class="eyebrow">Subconta</div><h3 style="margin:4px 0">${user?'Editar utilizador':'Novo utilizador'}</h3></div>
      <button class="btn btn-icon" type="button" onclick="document.getElementById('team-user-editor').remove()">✕</button>
    </div>
    <form id="teamUserForm" style="margin-top:16px">
      <div class="grid g-2" style="gap:12px">
        <div class="field"><label>Nome</label><input id="tu-name" required value="${escapeHtml(user?.name||'')}"></div>
        <div class="field"><label>Email</label><input id="tu-email" type="email" required value="${escapeHtml(user?.email||'')}" ${user?'disabled':''}></div>
      </div>
      <div class="field"><label>Telefone</label><input id="tu-phone" value="${escapeHtml(user?.phone||'')}"></div>
      <div style="margin:15px 0 8px"><strong>O que este utilizador pode fazer?</strong><div style="font-size:12px;color:var(--muted);margin-top:3px">Pode alterar estas permissões quando quiser.</div></div>
      ${clientPermissionOptions(user?.permissions||{})}
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" onclick="document.getElementById('team-user-editor').remove()">Cancelar</button>
        <button class="btn btn-yellow" type="submit">${user?'Guardar alterações':'Criar acesso'}</button>
      </div>
    </form>
  </div>`;
  document.body.appendChild(overlay);
  document.getElementById('teamUserForm').onsubmit=async e=>{
    e.preventDefault();
    const permissions={};
    overlay.querySelectorAll('[data-perm]').forEach(el=>permissions[el.dataset.perm]=el.checked);
    const body={name:document.getElementById('tu-name').value.trim(),phone:document.getElementById('tu-phone').value.trim(),permissions};
    if(!user)body.email=document.getElementById('tu-email').value.trim();
    try{
      if(user)await api(`/api/client-users/${user.id}`,{method:'PATCH',body});
      else await api('/api/client-users',{method:'POST',body});
      overlay.remove();
      toast(user?'Utilizador atualizado.':'Utilizador criado e acesso enviado por email.','check');
      go('team');
    }catch(err){toast(err.message,'cancel')}
  };
}

async function toggleTeamUser(id,activate){
  if(!confirm(activate?'Reativar este utilizador?':'Suspender o acesso deste utilizador?'))return;
  try{
    await api(`/api/client-users/${id}/${activate?'activate':'suspend'}`,{method:'POST'});
    toast(activate?'Utilizador reativado.':'Utilizador suspenso.','check');
    go('team');
  }catch(err){toast(err.message,'cancel')}
}

async function openClientPostEditor(id=null){
  let post=null;
  if(id){
    const posts=await api(`/api/social-posts?month=${encodeURIComponent(state.calMonth)}`);
    post=posts.find(p=>Number(p.id)===Number(id))||null;
  }
  document.getElementById('client-post-editor')?.remove();
  const overlay=document.createElement('div');
  overlay.id='client-post-editor';overlay.className='overlay open';
  overlay.innerHTML=`<div class="modal" style="max-width:650px">
    <div style="display:flex;justify-content:space-between;align-items:start;gap:12px">
      <div><div class="eyebrow">Calendário</div><h3 style="margin:4px 0">${post?'Editar conteúdo':'Novo conteúdo'}</h3></div>
      <button class="btn btn-icon" onclick="document.getElementById('client-post-editor').remove()">✕</button>
    </div>
    <form id="clientPostForm" style="margin-top:16px">
      <div class="field"><label>Data</label><input id="cp-date" type="date" required></div>
      <div class="field"><label>Conteúdo / legenda</label><textarea id="cp-text" rows="5" required placeholder="Escreva o conteúdo..."></textarea></div>
      <div class="field"><label>Inspiração</label><textarea id="cp-inspiration" rows="3" placeholder="Referência, ideia, link ou orientação visual..."></textarea></div>
      <div class="field"><label>Story</label><textarea id="cp-story" rows="3" placeholder="Texto ou ideia para o story..."></textarea></div>
      <div class="field"><label>Estado</label><select id="cp-status"><option value="draft">Rascunho</option><option value="scheduled">Agendado</option></select></div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" onclick="document.getElementById('client-post-editor').remove()">Cancelar</button><button class="btn btn-yellow" type="submit">Guardar</button></div>
    </form>
  </div>`;
  document.body.appendChild(overlay);
  if(post){
    document.getElementById('cp-date').value=String(post.date||'').slice(0,10);
    document.getElementById('cp-text').value=post.text||'';
    document.getElementById('cp-inspiration').value=post.inspiration||'';
    document.getElementById('cp-story').value=post.story||'';
    document.getElementById('cp-status').value=['draft','scheduled'].includes(post.status)?post.status:'draft';
  }else document.getElementById('cp-date').value=todayISO();
  document.getElementById('clientPostForm').onsubmit=async e=>{
    e.preventDefault();
    const body={date:document.getElementById('cp-date').value,text:document.getElementById('cp-text').value.trim(),inspiration:document.getElementById('cp-inspiration').value.trim()||null,story:document.getElementById('cp-story').value.trim()||null,status:document.getElementById('cp-status').value};
    try{
      if(post)await api(`/api/social-posts/${post.id}`,{method:'PATCH',body});
      else await api('/api/social-posts',{method:'POST',body});
      overlay.remove();closeModal('modal-post');toast('Conteúdo guardado.','check');go('calendar');
    }catch(err){toast(err.message,'cancel')}
  };
}

async function deleteClientPost(id){
  if(!confirm('Apagar este conteúdo do calendário?'))return;
  try{await api(`/api/social-posts/${id}`,{method:'DELETE'});closeModal('modal-post');toast('Conteúdo apagado.','check');go('calendar')}catch(err){toast(err.message,'cancel')}
}

/* =========================================================================
   ANALÍTICA (estática)
   ========================================================================= */
async function viewAnalytics(main) {
  const labels = ['Nov','Dez','Jan','Fev','Mar','Abr'];
  const vals   = [46, 58, 72, 85, 94, 112];
  const max = Math.max(...vals);
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Performance das redes</div>
        <h1>Analítica</h1>
        <p class="lede">Visão geral do alcance e engagement dos últimos 6 meses.</p>
      </div>
    </div>
    <div class="grid g-4">
      <div class="card stat y"><div class="eyebrow">Alcance total</div><div class="value">112k</div><div class="delta">+19% vs mês anterior</div></div>
      <div class="card stat"><div class="eyebrow">Seguidores novos</div><div class="value">+1.4k</div><div class="delta">+22% vs mês anterior</div></div>
      <div class="card stat"><div class="eyebrow">Engajamento</div><div class="value">6.2%</div><div class="delta">+0.4 pp</div></div>
      <div class="card stat dark"><div class="eyebrow">Posts publicados</div><div class="value">48</div><div class="delta">100% cumpridos</div></div>
    </div>

    <div class="card" style="margin-top:24px;">
      <h3 style="margin-bottom:8px;">Alcance mensal</h3>
      <div class="chart-bars">
        ${vals.map((v,i) => `
          <div class="chart-bar ${i === vals.length-1 ? '' : 'dim'}" style="height:${(v/max)*100}%"></div>
        `).join('')}
      </div>
      <div class="chart-labels">${labels.map(l => `<span>${l}</span>`).join('')}</div>
    </div>
  `;
}

/* =========================================================================
   ORÇAMENTOS
   ========================================================================= */
async function viewQuotes(main) {
  const rows = await api('/api/quotes');
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Propostas da DUIT</div>
        <h1>Orçamentos</h1>
        <p class="lede">Clique num orçamento para consultar o detalhe e aceitar ou rejeitar. Os valores apresentados já incluem IVA à taxa de 23%.</p>
      </div>
    </div>
    <div class="grid g-2">
      ${rows.length === 0 ? `<div class="empty" style="grid-column:1/-1">Sem orçamentos.</div>` :
        rows.map(q => `
          <div class="card quote-card" onclick="openQuote(${q.id})" style="cursor:pointer; ${q.status === 'revised' ? 'border-left:3px solid #ffd60a;' : ''}">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
              <div>
                <div style="font-family:'Clash Display'; font-size:22px;">${escapeHtml(q.title)}</div>
                <div style="font-size:12px; color:var(--muted);">Nº ${q.number} · ${fmtDate(q.sent_at)}${q.status === 'revised' ? ' · nova versão' : ''}</div>
              </div>
              ${statusPill(q.status)}
            </div>
            <div class="quote-total" style="margin-top:14px;">
              <span style="color:var(--muted); font-size:12px;">Total c/ IVA</span>
              <strong style="font-family:'Clash Display'; font-size:22px;">${fmtMoney(q.total)}</strong>
            </div>
          </div>
        `).join('')}
    </div>
  `;
}

async function openQuote(id) {
  const q = await api(`/api/quotes/${id}`);
  state.currentQuote = q;
  const main = document.getElementById('main');
  main.innerHTML = `
    <div class="page-head">
      <div>
        <button class="btn btn-ghost btn-sm" onclick="go('quotes')">← Voltar</button>
        <h1 style="margin-top:8px;">${escapeHtml(q.title)}</h1>
        <p class="lede">Nº ${q.number} · Enviado ${fmtDate(q.sent_at)}${q.valid_until ? ' · Válido até ' + fmtDate(q.valid_until) : ''}</p>
      </div>
      ${statusPill(q.status)}
    </div>

    ${q.status === 'rejected' && q.rejection_reason ? `
      <div class="card" style="margin-bottom:14px; border-left:3px solid #ff3b30;">
        <div class="eyebrow" style="margin-bottom:6px;">Motivo da rejeição</div>
        <div style="font-size:14px; color:var(--text); white-space:pre-wrap;">${escapeHtml(q.rejection_reason)}</div>
      </div>
    ` : ''}

    <div class="card quote-card">
      ${q.description ? `
        <div class="eyebrow" style="margin-bottom:6px;">Descrição</div>
        <div style="font-size:14px; line-height:1.6; color:var(--text); white-space:pre-wrap; margin-bottom:18px; padding:12px 14px; background:var(--bg-2); border-left:3px solid var(--yellow); border-radius:6px;">${escapeHtml(q.description)}</div>
      ` : ''}
      <div class="quote-items">
        ${q.items.map(it => `
          <div class="quote-item">
            <div>
              <div style="font-weight:500;">${escapeHtml(it.label)}</div>
              <div style="font-size:12px; color:var(--muted); margin-top:2px;">${escapeHtml(it.detail || '')}</div>
            </div>
            <strong>${fmtMoney(it.amount)}</strong>
          </div>
        `).join('')}
      </div>

      <div style="margin-top:18px; padding-top:14px; border-top:1px solid var(--line);">
        <div style="display:flex; justify-content:space-between; padding:6px 0; color:var(--muted); font-size:13px;">
          <span>Subtotal</span>
          <span>${fmtMoney(q.subtotal)}</span>
        </div>
        <div style="display:flex; justify-content:space-between; padding:6px 0; color:var(--muted); font-size:13px; border-bottom:1px solid var(--line-2);">
          <span>IVA (23%)</span>
          <span>${fmtMoney(q.iva)}</span>
        </div>
        <div class="quote-total" style="padding:14px 0 0 0;">
          <span style="font-weight:600;">Total c/ IVA</span>
          <strong style="font-family:'Clash Display'; font-size:28px;">${fmtMoney(q.total)}</strong>
        </div>
      </div>

      ${(q.status === 'sent' || q.status === 'revised') ? `
        ${q.status === 'revised' ? `
          <div style="margin-top:18px; padding:12px 14px; border-radius:10px; background:#fffbe6; border:1px solid #ecd96a; color:#5a4a00; font-size:13px;">
            Esta é uma <strong>versão revista</strong> do orçamento, preparada pela equipa DUIT. Por favor confirme se aceita ou cancela.
          </div>
        ` : ''}
        <div class="modal-actions" style="margin-top:20px;">
          <button class="btn btn-ghost" onclick="openQuoteReject(${q.id})">${q.status === 'revised' ? 'Cancelar' : 'Rejeitar'}</button>
          <button class="btn btn-yellow" onclick="acceptQuote(${q.id})">${svg('check')} ${q.status === 'revised' ? 'Confirmar nova versão' : 'Aceitar orçamento'}</button>
        </div>
      ` : ''}
    </div>
  `;
}

async function acceptQuote(id) {
  if (!confirm('Confirma a aceitação deste orçamento?')) return;
  try {
    await api(`/api/quotes/${id}`, { method: 'PATCH', body: { status: 'accepted' } });
    toast('Orçamento aceite. A equipa DUIT vai avançar.', 'check');
    go('quotes');
  } catch (err) { toast(err.message, 'cancel'); }
}

function openQuoteReject(id) {
  document.getElementById('qr-id').value = id;
  document.getElementById('qr-reason').value = '';
  openModal('modal-quote-reject');
}

/* =========================================================================
   FATURAS
   ========================================================================= */
async function viewInvoices(main,offset=0) {
  if(!isAccountOwner())throw new Error('Sem permissão para consultar documentos.');
  const result=await api('/api/client/fiz/documents?offset='+Number(offset));
  if(state.view!=='invoices')return;
  const labels={INVOICE:'Fatura',INVOICE_RECEIPT:'Fatura-recibo',RECEIPT:'Recibo',CREDIT_NOTE:'Nota de crédito',DEBIT_NOTE:'Nota de débito',SIMPLIFIED_INVOICE:'Fatura simplificada',ISSUED:'Emitido',PAID:'Pago'};
  main.innerHTML='<div class="page-head"><div><div class="eyebrow">Histórico financeiro</div><h1>Documentos</h1><p class="lede">Faturas, recibos e outros documentos disponibilizados pela DUIT.</p></div></div>'+
   (result.unavailable?'<div class="card" style="margin-bottom:12px">Alguns documentos estão temporariamente indisponíveis.</div>':'')+
   '<div class="card table-card" style="overflow:auto">'+(!result.enabled?'<div class="empty">Os documentos ainda não foram disponibilizados.</div>':result.rows.length===0?'<div class="empty">Sem documentos nesta página.</div>':
    '<table class="table"><thead><tr><th>N.º</th><th>Tipo</th><th>Data</th><th>Valor</th><th>Estado</th><th></th></tr></thead><tbody>'+result.rows.map(i=>'<tr><td><strong>'+escapeHtml(i.number)+'</strong></td><td>'+escapeHtml(labels[i.type]||i.type)+'</td><td>'+escapeHtml(fmtDate(i.date))+'</td><td>'+(i.total==null?'—':fmtMoney(i.total))+'</td><td>'+escapeHtml(labels[i.status]||i.status)+'</td><td><a class="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer" href="/api/client/fiz/documents/'+encodeURIComponent(i.id)+'/pdf">PDF</a></td></tr>').join('')+'</tbody></table>')+'</div>'+
    (result.enabled?'<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px"><button class="btn btn-ghost btn-sm" id="fiz-prev" '+(offset===0?'disabled':'')+'>Anterior</button><button class="btn btn-ghost btn-sm" id="fiz-next" '+(result.more?'':'disabled')+'>Seguinte</button></div>':'');
  main.querySelector('#fiz-prev')?.addEventListener('click',()=>viewInvoices(main,Math.max(0,offset-20)).catch(e=>toast(e.message,'cancel')));
  main.querySelector('#fiz-next')?.addEventListener('click',()=>viewInvoices(main,offset+20).catch(e=>toast(e.message,'cancel')));
}

/* =========================================================================
   SUPORTE (FAQ + tickets)
   ========================================================================= */
async function viewSupport(main) {
  const tickets = await api('/api/tickets');
  const faqs = [
    { q: 'Quando são publicados os posts nas redes sociais?',
      a: 'Seguimos o calendário acordado consigo. Em "Calendário" pode ver o que está agendado e abrir um post para enviar uma sugestão à equipa.' },
    { q: 'Como acompanho o estado de um projeto?',
      a: 'Em "Projetos" encontra a lista dos seus projetos e a respetiva fase (análise, produção, revisão final, etc.). Sempre que mudamos a fase, recebe uma notificação por email — desde que tenha as notificações ativas no Perfil.' },
    { q: 'Como aceito ou rejeito um orçamento?',
      a: 'Em "Orçamentos" clique no orçamento para ver o detalhe e os itens incluídos. No fundo encontra os botões para aceitar ou rejeitar. Se precisar de uma alteração, abra um pedido de suporte antes de decidir.' },
    { q: 'Consigo cancelar uma subscrição a meio do mês?',
      a: 'Sim. Em "Subscrições" clique em "Cancelar". A equipa analisa em 48h. A subscrição continua ativa até ao fim do ciclo já pago.' },
    { q: 'Como altero a palavra-passe ou desativo as notificações?',
      a: 'Tudo no Perfil. Pode atualizar dados pessoais, mudar a palavra-passe e ativar/desativar emails de notificação. As alterações são imediatas.' },
  ];

  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">Precisa de ajuda?</div>
        <h1>Suporte</h1>
        <p class="lede">Abra um pedido para falar diretamente com a equipa DUIT. Em baixo encontra também respostas rápidas a perguntas frequentes.</p>
      </div>
      <div class="page-head-actions">
        ${canClient('support_create') ? `<button class="btn btn-yellow" onclick="openModal('modal-ticket')">${svg('plus')} Novo pedido</button>` : ''}
      </div>
    </div>

    <div class="card" style="margin-bottom:18px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
        <h3 style="margin:0;">Os seus pedidos</h3>
        <span style="font-size:12px; color:var(--muted);">${tickets.length} no total</span>
      </div>
      ${tickets.length === 0
        ? `<div class="empty" style="padding:24px 0;">Ainda não tem pedidos abertos.<br><br>
            <button class="btn btn-yellow" onclick="openModal('modal-ticket')">${svg('plus')} Abrir o primeiro pedido</button>
          </div>`
        : tickets.map(t => `
          <div class="project-row" onclick="openTicket(${t.id})" style="cursor:pointer; ${t.unread_count > 0 ? 'background:rgba(255,214,10,0.06);' : ''}">
            <div style="flex:1; min-width:0;">
              <div class="project-title" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span>${escapeHtml(t.subject)}</span>
                ${t.unread_count > 0 ? `<span class="badge-alert" title="${t.unread_count} mensagem(ns) por ler">${t.unread_count}</span>` : ''}
              </div>
              <div class="project-meta">
                ${priorityPill(t.priority)} · ${fmtDateTime(t.updated_at)} · ${t.message_count} ${t.message_count === 1 ? 'mensagem' : 'mensagens'}
              </div>
            </div>
            ${statusPill(t.status)}
          </div>
        `).join('')}
    </div>

    <details class="card" style="padding:0;">
      <summary style="padding:18px 22px; cursor:pointer; list-style:none; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <div style="font-family:'Clash Display'; font-size:16px;">Perguntas frequentes</div>
          <div style="font-size:12px; color:var(--muted); margin-top:2px;">Respostas rápidas para dúvidas comuns.</div>
        </div>
        <span style="color:var(--muted); font-size:13px;">▾</span>
      </summary>
      <div style="padding:0 22px 18px;">
        ${faqs.map((f, i) => `
          <div class="faq-item ${state.faqOpen.has(i) ? 'open' : ''}" onclick="toggleFaq(${i})">
            <div class="faq-q"><span>${f.q}</span>${svg('plus')}</div>
            <div class="faq-a">${f.a}</div>
          </div>
        `).join('')}
      </div>
    </details>
  `;
}

function toggleFaq(i) {
  if (state.faqOpen.has(i)) state.faqOpen.delete(i);
  else state.faqOpen.add(i);
  go('support');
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
        <p class="lede">Aberto a ${fmtDate(t.created_at)} · ${priorityPill(t.priority)}</p>
      </div>
      ${statusPill(t.status)}
    </div>
    <div class="card">
      <div class="thread">
        ${t.messages.map((m, i) => {
          const prev = t.messages[i - 1];
          const sameSender = prev && prev.user_id === m.user_id
            && (new Date(m.created_at) - new Date(prev.created_at)) < 5 * 60 * 1000;
          const mine = m.user_id === state.me.id;
          return `
            <div class="bubble ${mine ? 'mine' : ''}">
              ${sameSender ? '' : `<div class="author">${escapeHtml(m.author_name)} · ${fmtDateTime(m.created_at)}</div>`}
              <div>${escapeHtml(m.body).replace(/\n/g,'<br>')}</div>
            </div>
          `;
        }).join('')}
      </div>
      ${t.status !== 'closed' && canClient('support_reply') ? `
        <form id="msgForm" style="margin-top:20px;">
          <div class="field"><label>Nova mensagem</label><textarea id="msg-body" rows="3" required placeholder="Escreva aqui..."></textarea></div>
          <div class="modal-actions"><button class="btn btn-yellow" type="submit">Enviar ${svg('arrow')}</button></div>
        </form>
      ` : ''}
    </div>
  `;
}

/* =========================================================================
   PERFIL
   ========================================================================= */
async function viewProfile(main) {
  const me = state.me;
  main.innerHTML = `
    <div class="page-head">
      <div>
        <div class="eyebrow">A sua conta</div>
        <h1>Perfil</h1>
        <p class="lede">Dados que a DUIT utiliza para o(a) contactar e faturar.</p>
      </div>
    </div>
    <div class="grid g-2-1">
      <div class="card">
        <h3 style="margin-bottom:14px;">Dados pessoais</h3>
        <form id="profileForm">
          <div class="grid g-2" style="gap:12px;">
            <div class="field"><label>Nome</label><input id="pf-name" value="${escapeHtml(me.name || '')}"></div>
            <div class="field"><label>Empresa</label><input id="pf-company" value="${escapeHtml(me.company || '')}"></div>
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
        <h4 style="margin-bottom:8px;">Notificações por email</h4>
        <p style="color:var(--muted); font-size:13px; margin-bottom:10px;">Receber emails de atualizações de projetos, mockups e cancelamentos.</p>
        <label style="display:flex; align-items:center; gap:10px; cursor:pointer; padding:10px 12px; border:1px solid var(--line); border-radius:10px;">
          <input type="checkbox" id="pf-notifs" ${me.notifications_enabled !== 0 ? 'checked' : ''} style="width:18px; height:18px; accent-color:#ffd60a; cursor:pointer;">
          <span style="font-size:14px;">Quero receber notificações por email</span>
        </label>
        <hr style="border:none; border-top:1px solid var(--line); margin:18px 0;">
        <h4 style="margin-bottom:8px;">Aspeto</h4>
        <p style="color:var(--muted); font-size:13px; margin-bottom:10px;">Tema claro ou escuro. Fica guardado neste navegador.</p>
        <button class="btn btn-ghost btn-block" onclick="toggleTheme()">${svg('sparkle')} Alternar tema</button>
        <hr style="border:none; border-top:1px solid var(--line); margin:18px 0;">
        <h4 style="margin-bottom:8px;">A sua equipa DUIT</h4>
        <p style="color:var(--muted); font-size:13px;">Gestor principal: Nuno Alho · +351 918 390 570 · info@duit.pt</p>
      </div>
    </div>
  `;
}

/* =========================================================================
   FORM HANDLERS (global)
   ========================================================================= */
document.addEventListener('submit', async (e) => {
  if (e.target.id === 'cancelForm') {
    e.preventDefault();
    const id = document.getElementById('c-sub-id').value;
    const reason = document.getElementById('c-reason').value;
    const comment = document.getElementById('c-comment').value;
    const itemChecks = Array.from(document.querySelectorAll('#c-items .c-item'));
    const item_ids = itemChecks.filter(c => c.checked).map(c => Number(c.dataset.id));
    if (itemChecks.length > 0 && item_ids.length === 0) {
      toast('Selecione pelo menos um serviço para cancelar.', 'cancel');
      return;
    }
    try {
      await api('/api/cancellations', { method: 'POST',
        body: { subscription_id: Number(id), reason, comment, item_ids } });
      closeModal('modal-cancel');
      toast(item_ids.length === itemChecks.length || itemChecks.length === 0
        ? 'Pedido enviado. A equipa vai analisar.'
        : `Pedido enviado para ${item_ids.length} serviço(s). A equipa vai analisar.`, 'check');
      go('subs');
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'ticketForm') {
    e.preventDefault();
    const subject = document.getElementById('t-subject').value;
    const priority = document.getElementById('t-priority').value;
    const body = document.getElementById('t-body').value;
    try {
      await api('/api/tickets', { method: 'POST', body: { subject, priority, body } });
      closeModal('modal-ticket');
      e.target.reset();
      toast('Pedido enviado. Respondemos em 24h úteis.', 'check');
      go('support');
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'msgForm') {
    e.preventDefault();
    const body = document.getElementById('msg-body').value;
    try {
      await api(`/api/tickets/${state.currentTicket.id}/messages`, { method: 'POST', body: { body } });
      await openTicket(state.currentTicket.id);
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'quoteRejectForm') {
    e.preventDefault();
    const id = document.getElementById('qr-id').value;
    const rejection_reason = document.getElementById('qr-reason').value.trim();
    if (!rejection_reason) { toast('Indique o motivo da rejeição.', 'cancel'); return; }
    try {
      await api(`/api/quotes/${id}`, { method: 'PATCH', body: { status: 'rejected', rejection_reason } });
      closeModal('modal-quote-reject');
      e.target.reset();
      toast('Orçamento rejeitado. A equipa DUIT foi notificada.', 'check');
      go('quotes');
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'projectMsgForm') {
    e.preventDefault();
    const body = document.getElementById('pmsg-body').value.trim();
    if (!body) { toast('Escreva uma nota antes de enviar.', 'cancel'); return; }
    try {
      await api(`/api/projects/${state.currentProjectId}/messages`, { method: 'POST', body: { body } });
      toast('Nota enviada à equipa DUIT.', 'check');
      await openProject(state.currentProjectId);
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'postSuggestForm') {
    e.preventDefault();
    const id = document.getElementById('mp-id').value;
    const suggestion = document.getElementById('mp-suggestion').value.trim();
    if (!suggestion) {
      toast('Escreva a sua sugestão antes de enviar.', 'cancel');
      return;
    }
    try {
      await api(`/api/social-posts/${id}/suggestion`, { method: 'POST', body: { suggestion } });
      closeModal('modal-post');
      toast('Sugestão enviada à equipa.', 'check');
    } catch (err) { toast(err.message, 'cancel'); }
  }

  if (e.target.id === 'profileForm') {
    e.preventDefault();
    const notifEl = document.getElementById('pf-notifs');
    const body = {
      name: document.getElementById('pf-name').value,
      company: document.getElementById('pf-company').value,
      phone: document.getElementById('pf-phone').value,
      avatar_url: document.getElementById('pf-avatar').value,
      notifications_enabled: notifEl ? (notifEl.checked ? 1 : 0) : undefined,
    };
    try {
      await api('/api/auth/me', { method: 'PATCH', body });
      state.me = { ...state.me, ...body };
      renderShell();
      toast('Perfil guardado.', 'check');
    } catch (err) { toast(err.message, 'cancel'); }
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
  }
});

document.addEventListener('click', async (e) => {
  if (e.target.id === 'mk-approve' || e.target.id === 'mk-reject') {
    const status = e.target.id === 'mk-approve' ? 'approved' : 'changes_requested';
    const note = document.getElementById('mk-note').value;
    try {
      await api(`/api/mockups/${state.currentMockupId}`, { method: 'PATCH', body: { status, note } });
      closeModal('modal-mockup');
      toast(status === 'approved' ? 'Mockup aprovado.' : 'Feedback enviado à equipa.', 'check');
      go('mockups');
    } catch (err) { toast(err.message, 'cancel'); }
  }
});
