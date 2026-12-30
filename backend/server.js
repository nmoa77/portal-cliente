const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const db = require('./db');
const {fiscalInput}=require('./client-fiscal');
const calendarSheets = require('./calendar-sheets-sync');
const { deliver, T, listResendEmails } = require('./email');
const realEmailTracking=require('./fiz-real-email-status');
const {
  signToken, setAuthCookie, clearAuthCookie,
  requireAuth, requireAdmin
} = require('./auth');

// Registo e autenticação WebAuthn / Passkeys (apenas admin).
const app = express();
const PORT = process.env.PORT || 3000;

// Atrás do proxy do Railway (ou qualquer reverse proxy HTTPS) — necessário para
// o cookie `secure: true` funcionar e para req.ip refletir o cliente real.
app.set('trust proxy', 1);

app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
// WebAuthn precisa de JSON e cookies antes de tratar os pedidos.
require('./duit-passkeys').register(app);

// Site público DUIT — servido pelo mesmo serviço Railway, apenas nos hosts duit.pt / www.duit.pt.
const websiteRoot = path.join(__dirname, '..', 'website');
const websiteStatic = express.static(websiteRoot, {
  maxAge: '1h',
  setHeaders: (res) => res.setHeader('X-DUIT-Site', 'public'),
});
app.use((req,res,next)=>{
  const host=String(req.hostname||req.headers.host||'').toLowerCase().split(':')[0];
  if(host==='www.duit.pt'){
    return res.redirect(301,'https://duit.pt'+req.originalUrl);
  }
  if(host!=='duit.pt') return next();
  if(req.path.startsWith('/api/') || req.path==='/bio' || req.path.startsWith('/bio/')) return next();
  return websiteStatic(req,res,()=>{
    if(req.method==='GET' && !path.extname(req.path)){
      return res.sendFile(path.join(websiteRoot,'index.html'));
    }
    next();
  });
});
// PWA — garantir os MIME types correctos para manifest e service worker.
// Express por defeito serve .webmanifest como text/plain em algumas versões.
app.use(express.static(path.join(__dirname, '..', 'public'), {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.webmanifest') || filePath.endsWith('manifest.json')) {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    }
    // O service worker tem de ser servido sem cache agressivo, para apanhar
    // updates rapidamente após cada deploy.
    if (filePath.endsWith('/sw.js') || filePath.endsWith('\\sw.js')) {
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Service-Worker-Allowed', '/');
    }
  },
}));

// Healthcheck simples para o Railway
app.get('/healthz', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

// Rota pública das propostas de prospeção.
// O ebook tem rotas próprias por slug; /proposta é sempre uma proposta comercial.
app.get('/proposta', (req, res) => {
  return res.sendFile(path.join(__dirname, '..', 'public', 'prospect-response.html'));
});

const stageLabels = {
  new: 'Novo', analysis: 'Em análise', production: 'Em produção',
  final_review: 'Revisão final', done: 'Concluído', cancelled: 'Cancelado',
};

const CLIENT_PERMISSION_KEYS = [
  'calendar_view','calendar_create','calendar_edit','calendar_delete',
  'support_view','support_create','support_reply',
  'projects_view','quotes_view','subs_view','payments_view','users_manage'
];
function clientAccountUser(userId){
  return db.prepare(`SELECT id,name,email,company,phone,is_active,parent_user_id,is_account_owner,client_permissions
                       FROM users WHERE id=? AND role='client'`).get(userId);
}
function clientOwnerId(userId){
  const u=clientAccountUser(userId);
  return Number(u?.parent_user_id||u?.id||0);
}
function clientPerms(userId){
  const u=clientAccountUser(userId);
  if(!u) return {};
  if(!u.parent_user_id || Number(u.is_account_owner)!==0){
    return Object.fromEntries(CLIENT_PERMISSION_KEYS.map(k=>[k,true]));
  }
  let raw={};
  try{raw=JSON.parse(u.client_permissions||'{}')||{}}catch(_){}
  return Object.fromEntries(CLIENT_PERMISSION_KEYS.map(k=>[k,raw[k]===true]));
}
function clientCan(userId,key){
  return !!clientPerms(userId)[key];
}
function requireClientPermission(key){
  return (req,res,next)=>{
    if(req.user.role==='admin') return next();
    if(req.user.role!=='client') return res.status(403).json({error:'Sem permissão'});
    if(!clientCan(req.user.id,key)) return res.status(403).json({error:'Sem permissão para esta ação.'});
    next();
  };
}

calendarSheets.register(app);
// Stories DUIT — fase 1: preparação e partilha manual no Android.
require('./duit-social-stories').register(app);
// Ligação segura de contas profissionais à Meta (ainda sem publicar conteúdos).
require('./duit-meta-accounts').register(app);
require('./duit-linkedin-accounts').register(app);
require('./duit-linkedin-publisher').register(app);
// Exportação histórica pontual, independente dos relatórios mensais.
require('./meta-report-custom-christmas').register(app);
// Publicador protegido: desativado por defeito; depende de contas Meta selecionadas.
require('./duit-social-publisher').register(app);

/* ================================================================
   AUTH
   ================================================================ */
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email e password obrigatórios' });
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Credenciais inválidas' });
  }
  // Prospects (orçamentos sem conta ativa) não podem fazer login no portal —
  // só acedem ao orçamento via link público com token.
  if (user.is_prospect === 1 && Number(user.prospect_portal_active || 0) !== 1) {
    return res.status(403).json({ error: 'Esta conta ainda não está ativa. Aguardamos a sua resposta ao orçamento.' });
  }
  // Clientes ainda não ativados pelo admin também não podem entrar.
  if (user.is_active === 0) {
    return res.status(403).json({ error: 'A sua conta ainda não foi ativada. Aguarde o email da DUIT com os dados de acesso.' });
  }
  if (user.parent_user_id) {
    const owner = db.prepare("SELECT is_active FROM users WHERE id=? AND role='client'").get(user.parent_user_id);
    if (!owner || Number(owner.is_active) === 0) {
      return res.status(403).json({ error: 'O acesso da conta principal está suspenso.' });
    }
  }
  setAuthCookie(res, signToken(user));

  // Regista o acesso na tabela de notificações para o admin acompanhar.
  // Não envia email — apenas log interno consultável em /api/notifications.
  if (user.role === 'client') {
    try {
      const ip = (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim();
      const ua = (req.headers['user-agent'] || '').toString().slice(0, 200);
      const subject = `Acesso ao portal — ${user.name}`;
      const body = `${user.name} (${user.email}) iniciou sessão no portal.${ip ? `\nIP: ${ip}` : ''}${ua ? `\nUser-Agent: ${ua}` : ''}`;
      db.prepare(
        `INSERT INTO notifications (user_id, kind, to_email, subject, body) VALUES (?, ?, ?, ?, ?)`
      ).run(user.id, 'client_login', user.email, subject, body);
    } catch (e) { console.warn('client_login log:', e.message); }
  }

  if(user.is_prospect===1&&Number(user.prospect_portal_active||0)===1){try{db.prepare("UPDATE users SET prospect_portal_last_login_at=datetime('now') WHERE id=?").run(user.id)}catch(_){}}
  res.json({ id: user.id, name: user.name, email: user.email, role: user.role, is_prospect:Number(user.is_prospect||0), prospect_portal_active:Number(user.prospect_portal_active||0) });
});

app.post('/api/auth/logout', (req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = db.prepare(
    'SELECT id, name, email, role, company, phone, avatar_url, notifications_enabled, is_prospect, prospect_portal_active, parent_user_id, is_account_owner, client_permissions, is_active FROM users WHERE id = ?'
  ).get(req.user.id);
  if(user && user.role==='client'){
    const ownerId=clientOwnerId(user.id);
    const owner=ownerId?clientAccountUser(ownerId):null;
    let permissions=clientPerms(user.id);
    user.account_owner_id=ownerId||user.id;
    user.account_owner_name=owner?.name||user.name;
    user.account_company=owner?.company||user.company;
    user.is_account_owner=!user.parent_user_id || Number(user.is_account_owner)!==0 ? 1 : 0;
    user.permissions=permissions;
  }
  res.json(user);
});

app.patch('/api/auth/me', requireAuth, (req, res) => {
  const { name, company, phone, avatar_url, notifications_enabled } = req.body || {};
  let notifVal = null;
  if (typeof notifications_enabled === 'boolean') notifVal = notifications_enabled ? 1 : 0;
  else if (notifications_enabled === 0 || notifications_enabled === 1) notifVal = notifications_enabled;
  db.prepare(
    `UPDATE users SET
       name = COALESCE(?, name),
       company = COALESCE(?, company),
       phone = COALESCE(?, phone),
       avatar_url = COALESCE(?, avatar_url),
       notifications_enabled = COALESCE(?, notifications_enabled)
     WHERE id = ?`
  ).run(name ?? null, company ?? null, phone ?? null, avatar_url ?? null, notifVal, req.user.id);
  res.json({ ok: true });
});

// Pedido de recuperação — envia email com link válido durante 1 hora.
// Devolve sempre 200 para não revelar quais emails existem na BD.
app.post('/api/auth/forgot-password', (req, res) => {
  const { email } = req.body || {};
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ error: 'Indique o seu email.' });
  }
  const user = db.prepare('SELECT id, name, email FROM users WHERE email = ?').get(email.trim());
  if (user) {
    try {
      const token = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1h
      db.prepare(
        `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)`
      ).run(user.id, tokenHash, expires);

      const portalUrl = (process.env.PORTAL_URL || 'https://cliente.duit.pt').replace(/\/+$/, '');
      const resetUrl = `${portalUrl}/reset.html?token=${token}`;
      const tpl = T.passwordReset(user.name, resetUrl);
      // force: true porque é um email crítico de segurança — ignora preferência de notificações
      deliver(db, {
        to: user.email, subject: tpl.subject, body: tpl.body, html: tpl.html,
        user_id: user.id, kind: 'password_reset', force: true,
      });
    } catch (e) {
      console.warn('[auth] forgot-password falhou:', e.message);
    }
  }
  res.json({ ok: true });
});

// Aplica a nova palavra-passe a partir de um token válido.
app.post('/api/auth/reset-password', (req, res) => {
  const { token, password } = req.body || {};
  if (!token || !password) {
    return res.status(400).json({ error: 'Token e nova palavra-passe são obrigatórios.' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'A nova palavra-passe tem de ter pelo menos 8 caracteres.' });
  }
  const tokenHash = crypto.createHash('sha256').update(String(token)).digest('hex');
  const row = db.prepare(
    `SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?`
  ).get(tokenHash);

  if (!row)                                  return res.status(400).json({ error: 'Ligação inválida.' });
  if (row.used_at)                           return res.status(400).json({ error: 'Esta ligação já foi utilizada.' });
  if (new Date(row.expires_at) < new Date()) return res.status(400).json({ error: 'A ligação expirou. Solicite uma nova.' });

  const newHash = bcrypt.hashSync(password, 10);
  const tx = db.transaction(() => {
    db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(newHash, row.user_id);
    db.prepare(`UPDATE password_resets SET used_at = datetime('now') WHERE id = ?`).run(row.id);
    // Invalida quaisquer outros pedidos pendentes para o mesmo utilizador
    db.prepare(`UPDATE password_resets SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL`).run(row.user_id);
  });
  tx();
  res.json({ ok: true });
});

app.post('/api/auth/change-password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Preenche a password atual e a nova.' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'A nova password tem de ter pelo menos 8 caracteres.' });
  }
  const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
    return res.status(401).json({ error: 'Password atual incorreta.' });
  }
  const newHash = bcrypt.hashSync(newPassword, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, req.user.id);
  res.json({ ok: true });
});

/* ================================================================
   STATS
   ================================================================ */
app.get('/api/stats', requireAdmin, (req, res) => {
  // Totais (úteis para a home / cards principais)
  const clients = db.prepare(`SELECT COUNT(*) c FROM users WHERE role='client' AND parent_user_id IS NULL`).get().c;
  const activeSubs = db.prepare(`SELECT COUNT(*) c FROM subscriptions WHERE status='active'`).get().c;
  const openTickets = db.prepare(`SELECT COUNT(*) c FROM tickets WHERE status!='closed'`).get().c;
  const openProjects = db.prepare(`SELECT COUNT(*) c FROM projects WHERE stage NOT IN ('done','cancelled')`).get().c;
  const draftPosts = db.prepare(`SELECT COUNT(*) c FROM social_posts WHERE status='draft'`).get().c;
  // Receita recorrente = soma das avenças mensais de planos de redes sociais
  // (apenas itens ativos, com período mensal e categoria 'social' no plano).
  const monthlyRevenue = db.prepare(
    `SELECT COALESCE(SUM(si.price), 0) r
       FROM subscription_items si
       JOIN plans p ON p.id = si.plan_id
      WHERE si.status = 'active'
        AND si.period = 'mês'
        AND p.category = 'social'`
  ).get().r;

  // Alertas (apenas itens novos/não lidos — desaparecem quando o admin os trata)
  const pendingCancels = db.prepare(`SELECT COUNT(*) c FROM cancellation_requests WHERE status='pending'`).get().c;
  const pendingQuotes = db.prepare(`SELECT COUNT(*) c FROM quotes WHERE status IN ('sent','revised')`).get().c;
  const pendingSubs = db.prepare(`SELECT COUNT(*) c FROM subscriptions WHERE status='pending'`).get().c;
  // Notas de cliente em projetos ainda não vistas pelo admin
  const unreadClientNotes = db.prepare(
    `SELECT COUNT(*) c
       FROM project_messages pm
       JOIN users u ON u.id = pm.author_id
      WHERE u.role = 'client' AND pm.read_by_admin_at IS NULL`
  ).get().c;
  // Orçamentos respondidos pelo cliente que ainda não foram vistos pelo admin
  const unseenQuoteResponses = db.prepare(
    `SELECT COUNT(*) c FROM quotes WHERE responded_at IS NOT NULL AND seen_by_admin_at IS NULL`
  ).get().c;
  // Pedidos DUIT Start ainda não abertos pelo admin
  let unreadDuitStart = 0;
  try {
    unreadDuitStart = db.prepare(
      `SELECT COUNT(*) c FROM duit_start_prospect_orders WHERE admin_viewed_at IS NULL`
    ).get().c;
  } catch (_) { unreadDuitStart = 0; }
  // Leads novos da mesma lista CRM, sem contar pedidos DUIT Start.
  let unreadLeads = 0;
  try { unreadLeads = require('./leads-actions').countUnreadLeads(); }
  catch (err) { console.warn('[stats] Erro ao contar leads novos:', err.message); }
  // Tickets abertos com mensagens de cliente ainda não lidas pelo admin
  const unreadAdminTickets = db.prepare(
    `SELECT COUNT(DISTINCT t.id) c FROM tickets t
       JOIN messages m ON m.ticket_id = t.id
       JOIN users u ON u.id = m.user_id
      WHERE t.status != 'closed'
        AND u.role = 'client'
        AND m.read_by_admin_at IS NULL`
  ).get().c;
  // Sugestões de cliente em posts ainda não tratadas
  const pendingPostSuggestions = db.prepare(
    `SELECT COUNT(*) c FROM social_posts WHERE client_suggestion IS NOT NULL AND TRIM(client_suggestion) != ''`
  ).get().c;
  // Rascunhos de posts para hoje (data igual a hoje no fuso do servidor) que ainda
  // estão por tratar — mesmo conceito da vista diária do calendário.
  const todayDrafts = db.prepare(
    `SELECT COUNT(*) c FROM social_posts
      WHERE status='draft' AND date = date('now','localtime')`
  ).get().c;
  // Prospects (utilizadores criados via orçamento público, ainda sem conta ativa)
  const totalProspects = db.prepare(
    `SELECT COUNT(*) c FROM users WHERE role='client' AND is_prospect=1`
  ).get().c;
  let prospectsToSend = 0;
  try {
    prospectsToSend = db.prepare(`
      SELECT COUNT(*) c
        FROM users u
        JOIN prospect_crm pc ON pc.user_id=u.id
       WHERE u.is_prospect=1
         AND pc.lead_status='por_contactar'
         AND pc.email_sent_at IS NULL
         AND pc.email_first_sent_at IS NULL
         AND COALESCE(pc.email_send_count,0)=0
         AND u.email IS NOT NULL AND TRIM(u.email)<>''
    `).get().c;
  } catch (_) { prospectsToSend = 0; }
  // Anúncios ativos (dentro do intervalo de datas, se definido)
  const activeAnnouncements = db.prepare(
    `SELECT COUNT(*) c FROM announcements
      WHERE channel IN ('app','both') AND (starts_at IS NULL OR starts_at <= datetime('now'))
        AND (ends_at   IS NULL OR ends_at   >= datetime('now'))`
  ).get().c;
  // Prospects que já responderam ao orçamento (aceite ou rejeitado) e ainda
  // estão por converter — alerta ativo
  const pendingProspectActions = db.prepare(
    `SELECT COUNT(DISTINCT u.id) c
       FROM users u
       JOIN quotes q ON q.user_id = u.id
      WHERE u.role='client' AND u.is_prospect=1
        AND q.status IN ('accepted','rejected')`
  ).get().c;

  res.json({
    // totais
    clients, activeSubs, openTickets, openProjects,
    awaitingPosts: draftPosts, draftPosts, monthlyRevenue,
    // alertas
    pendingCancels, pendingQuotes, pendingSubs,
    unreadClientNotes, unseenQuoteResponses,
    unreadAdminTickets, unreadDuitStart, unreadLeads, pendingPostSuggestions, todayDrafts,
    totalProspects, prospectsToSend, pendingProspectActions, activeAnnouncements,
  });
});

// Lista das notas de cliente mais recentes (para a dashboard do admin)
app.get('/api/admin/recent-client-notes', requireAdmin, (req, res) => {
  const rows = db.prepare(
    `SELECT pm.id, pm.project_id, pm.body, pm.created_at, pm.read_by_admin_at,
            u.id author_id, u.name author_name, u.company author_company,
            p.name project_name, p.user_id project_user_id
       FROM project_messages pm
       JOIN users u ON u.id = pm.author_id
       JOIN projects p ON p.id = pm.project_id
      WHERE u.role = 'client'
      ORDER BY pm.read_by_admin_at IS NULL DESC, pm.created_at DESC
      LIMIT 15`
  ).all();
  res.json(rows);
});

// Marcar manualmente todas as notas de cliente de um projeto como lidas
app.post('/api/projects/:id/messages/mark-read', requireAdmin, (req, res) => {
  const proj = db.prepare('SELECT id FROM projects WHERE id=?').get(req.params.id);
  if (!proj) return res.status(404).json({ error: 'Projeto não encontrado' });
  const info = db.prepare(
    `UPDATE project_messages
        SET read_by_admin_at = datetime('now')
      WHERE project_id = ? AND read_by_admin_at IS NULL
        AND author_id IN (SELECT id FROM users WHERE role='client')`
  ).run(req.params.id);
  res.json({ ok: true, marked: info.changes });
});

app.get('/api/client-summary', requireAuth, (req, res) => {
  if (req.user.role === 'admin') return res.status(400).json({ error: 'Só para clientes' });
  const uid = clientOwnerId(req.user.id);
  const activeSubs = db.prepare(`SELECT COUNT(*) c FROM subscriptions WHERE user_id=? AND status='active'`).get(uid).c;
  const openProjects = db.prepare(`SELECT COUNT(*) c FROM projects WHERE user_id=? AND stage NOT IN ('done','cancelled')`).get(uid).c;
  const pendingMockups = db.prepare(
    `SELECT COUNT(*) c FROM mockups m JOIN projects p ON p.id=m.project_id
     WHERE p.user_id=? AND m.status='pending'`
  ).get(uid).c;
  const pendingQuotes = db.prepare(
    `SELECT COUNT(*) c FROM quotes WHERE user_id=? AND status IN ('sent','revised')`
  ).get(uid).c;
  const revisedQuotes = db.prepare(
    `SELECT id, number, title, sent_at FROM quotes WHERE user_id=? AND status='revised' ORDER BY sent_at DESC`
  ).all(uid);
  const monthTotal = db.prepare(
    `SELECT COALESCE(SUM(price),0) r FROM subscriptions WHERE user_id=? AND status='active' AND period='mês'`
  ).get(uid).r;
  const weekPosts = db.prepare(`SELECT COUNT(*) c FROM social_posts WHERE user_id=?`).get(uid).c;
  const draftPosts = db.prepare(`SELECT COUNT(*) c FROM social_posts WHERE user_id=? AND status='draft'`).get(uid).c;

  /* Alertas (não-lidos) */
  // Notas de admin em projetos do cliente, ainda não vistas
  const unreadProjectNotes = db.prepare(
    `SELECT COUNT(*) c FROM project_messages pm
       JOIN projects p ON p.id = pm.project_id
       JOIN users au ON au.id = pm.author_id
      WHERE p.user_id = ? AND au.role='admin' AND pm.read_by_client_at IS NULL`
  ).get(uid).c;
  // Renovações iminentes de planos de redes sociais (5 dias ou menos).
  // Usado para mostrar um aviso na home do cliente.
  const upcomingSocialRenewals = db.prepare(
    `SELECT si.id, si.label, si.price, si.renewal_date,
            s.id subscription_id, s.name subscription_name
       FROM subscription_items si
       JOIN subscriptions s ON s.id = si.subscription_id
       JOIN plans p ON p.id = si.plan_id
      WHERE s.user_id = ?
        AND p.category = 'social'
        AND si.status = 'active'
        AND si.renewal_date IS NOT NULL
        AND date(si.renewal_date) >= date('now','localtime')
        AND date(si.renewal_date) <= date('now','localtime','+5 days')
      ORDER BY si.renewal_date ASC`
  ).all(uid);

  // Tem subscrição ativa de redes sociais? Determina se mostra widget de posts.
  const hasSocial = db.prepare(
    `SELECT COUNT(*) c FROM subscription_items si
       JOIN subscriptions s ON s.id = si.subscription_id
       JOIN plans p ON p.id = si.plan_id
      WHERE s.user_id = ? AND p.category = 'social' AND si.status = 'active'`
  ).get(uid).c > 0;

  // Estatísticas de posts dos últimos 3 meses + próximo mês (apenas se for cliente social)
  let socialPostStats = [];
  if (hasSocial) {
    socialPostStats = db.prepare(
      `SELECT substr(date, 1, 7) AS month,
              SUM(CASE WHEN status='published' THEN 1 ELSE 0 END) AS published,
              SUM(CASE WHEN status='scheduled' THEN 1 ELSE 0 END) AS scheduled,
              SUM(CASE WHEN status='draft'     THEN 1 ELSE 0 END) AS draft,
              SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) AS cancelled,
              COUNT(*) AS total
         FROM social_posts
        WHERE user_id = ?
          AND date >= date('now','start of month','-2 months')
          AND date <= date('now','start of month','+1 month','+1 month','-1 day')
        GROUP BY substr(date, 1, 7)
        ORDER BY month`
    ).all(uid);
  }

  // Tickets em curso com mensagens de admin ainda não lidas pelo cliente
  const unreadClientTickets = db.prepare(
    `SELECT COUNT(DISTINCT t.id) c FROM tickets t
       JOIN messages m ON m.ticket_id = t.id
       JOIN users u ON u.id = m.user_id
      WHERE t.user_id = ?
        AND t.status != 'closed'
        AND u.role = 'admin'
        AND m.read_by_client_at IS NULL`
  ).get(uid).c;

  const perms=clientPerms(req.user.id);
  const me=clientAccountUser(req.user.id);
  const ownerMode=!me?.parent_user_id || Number(me?.is_account_owner)!==0;
  res.json({
    activeSubs: ownerMode||perms.subs_view ? activeSubs : 0,
    openProjects: ownerMode||perms.projects_view ? openProjects : 0,
    pendingMockups: ownerMode||perms.projects_view ? pendingMockups : 0,
    pendingQuotes: ownerMode||perms.quotes_view ? pendingQuotes : 0,
    revisedQuotes: ownerMode||perms.quotes_view ? revisedQuotes : [],
    monthTotal: ownerMode||perms.subs_view ? monthTotal : 0,
    weekPosts: ownerMode||perms.calendar_view ? weekPosts : 0,
    awaitingPosts: ownerMode||perms.calendar_view ? draftPosts : 0,
    draftPosts: ownerMode||perms.calendar_view ? draftPosts : 0,
    hasSocial: ownerMode||perms.calendar_view ? hasSocial : false,
    socialPostStats: ownerMode||perms.calendar_view ? socialPostStats : [],
    unreadProjectNotes: ownerMode||perms.projects_view ? unreadProjectNotes : 0,
    unreadClientTickets: ownerMode||perms.support_view ? unreadClientTickets : 0,
    upcomingSocialRenewals: ownerMode||perms.subs_view ? upcomingSocialRenewals : [],
  });
});

/* ================================================================
   PROSPECTS — utilizadores criados a partir de orçamentos públicos,
   ainda sem acesso ativo ao portal. Convertem-se em clientes quando
   admin promove (envia email com password inicial).
   ================================================================ */
app.get('/api/prospects', requireAdmin, (req, res) => {
  const rows = db.prepare(
    `SELECT u.id, u.name, u.email, u.company, u.phone, u.created_at,
            (SELECT COUNT(*) FROM quotes q WHERE q.user_id=u.id) AS quote_count,
            (SELECT COUNT(*) FROM quotes q WHERE q.user_id=u.id AND q.status='accepted') AS accepted_count,
            (SELECT COUNT(*) FROM quotes q WHERE q.user_id=u.id AND q.status='rejected') AS rejected_count,
            (SELECT COUNT(*) FROM quotes q WHERE q.user_id=u.id AND q.status IN ('sent','revised')) AS pending_count,
            (SELECT MAX(q.responded_at) FROM quotes q WHERE q.user_id=u.id) AS last_response
       FROM users u
      WHERE u.role='client' AND u.is_prospect=1
      ORDER BY u.created_at DESC`
  ).all();
  // Para cada prospect, anexa as quotes (resumo)
  const enriched = rows.map(p => {
    const quotes = db.prepare(
      `SELECT q.id, q.number, q.title, q.status, q.sent_at, q.responded_at,
              q.public_token, q.rejection_reason,
              q.first_viewed_at, q.last_viewed_at, q.view_count,
              (SELECT COALESCE(SUM(amount),0) FROM quote_items WHERE quote_id=q.id) AS subtotal
         FROM quotes q WHERE q.user_id=? ORDER BY q.sent_at DESC`
    ).all(p.id);
    return { ...p, quotes };
  });
  res.json(enriched);
});

app.post('/api/prospects/:id/convert', requireAdmin, (req, res) => {
  const u = db.prepare(`SELECT * FROM users WHERE id=? AND is_prospect=1`).get(req.params.id);
  if (!u) return res.status(404).json({ error: 'Prospect não encontrado ou já convertido.' });
  // Gera password temporária e envia email de boas-vindas (mesma flow de novo cliente).
  const tempPassword = crypto.randomBytes(8).toString('base64url').slice(0, 12);
  const hash = bcrypt.hashSync(tempPassword, 10);
  db.prepare(
    `UPDATE users SET password_hash=?, is_prospect=0 WHERE id=?`
  ).run(hash, u.id);
  try {
    const tpl = T.welcome(u.name, u.email, tempPassword);
    deliver(db, {
      to: u.email, subject: tpl.subject, body: tpl.body, html: tpl.html,
      user_id: u.id, kind: 'welcome_after_conversion', force: true,
    });
  } catch (e) { console.warn('welcome on convert:', e.message); }
  res.json({ ok: true });
});

app.delete('/api/prospects/:id', requireAdmin, (req, res) => {
  const info = db.prepare(`DELETE FROM users WHERE id=? AND is_prospect=1`).run(req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'Prospect não encontrado.' });
  res.json({ ok: true });
});

/* ================================================================
   CLIENTES
   ================================================================ */
app.get('/api/clients', requireAdmin, (req, res) => {
  const rows = db.prepare(
    `SELECT u.id, u.name, u.email, u.company, u.phone, u.nif, u.fiscal_name, u.fiscal_address, u.fiscal_postal_code, u.fiscal_city, u.fiscal_country, u.billing_email, u.avatar_url, u.created_at,
            u.is_prospect, u.is_active,
            (SELECT COUNT(*) FROM users su WHERE su.parent_user_id=u.id AND su.role='client') AS subaccounts,
            (SELECT COUNT(*) FROM subscriptions s WHERE s.user_id=u.id AND s.status='active') AS subs,
            (SELECT COUNT(*) FROM projects p WHERE p.user_id=u.id AND p.stage NOT IN ('done','cancelled')) AS projects,
            (SELECT COUNT(*) FROM tickets t WHERE t.user_id=u.id AND t.status!='closed') AS open_tickets,
            (SELECT COALESCE(SUM(price),0) FROM subscriptions s WHERE s.user_id=u.id AND s.status='active' AND s.period='mês') AS mrr,
            (SELECT COUNT(*) FROM subscription_items si
               JOIN subscriptions s ON s.id = si.subscription_id
               JOIN plans p ON p.id = si.plan_id
              WHERE s.user_id = u.id
                AND s.status = 'active'
                AND p.category = 'social'
                AND si.status = 'active') AS social_subs
       FROM users u WHERE u.role='client' AND u.is_prospect=0 AND u.parent_user_id IS NULL ORDER BY u.is_active ASC, u.name`
  ).all();
  res.json(rows);
});

app.post('/api/clients', requireAdmin, (req, res) => {
  const { name, email, company, phone } = req.body || {};
  let fiscal; try{fiscal=fiscalInput(req.body||{});}catch(e){return res.status(400).json({error:e.message});}
  if (!name || !email) return res.status(400).json({ error: 'Nome e email obrigatórios' });
  if (db.prepare('SELECT id FROM users WHERE email=?').get(email)) {
    return res.status(409).json({ error: 'Já existe um utilizador com este email' });
  }

  // Um cliente tem acesso ao portal independentemente de ter uma subscrição.
  // Ao criar a conta, gera logo credenciais, ativa-a e envia as boas-vindas.
  const tempPassword = crypto.randomBytes(8).toString('base64url').slice(0, 12);
  const hash = bcrypt.hashSync(tempPassword, 10);
  const info = db.prepare(
    `INSERT INTO users (name, email, password_hash, role, company, phone, is_active,nif,fiscal_name,fiscal_address,fiscal_postal_code,fiscal_city,fiscal_country,billing_email)
     VALUES (?, ?, ?, 'client', ?, ?, 1,?,?,?,?,?,?,?)`
  ).run(name, email, hash, company || '', phone || '', ...Object.values(fiscal));

  const userId = Number(info.lastInsertRowid);
  try {
    const tpl = T.welcome(name, email, tempPassword);
    deliver(db, {
      to: email, subject: tpl.subject, body: tpl.body, html: tpl.html,
      user_id: userId, kind: 'welcome', force: true,
    });
  } catch (e) {
    console.warn('welcome on create client:', e.message);
  }

  res.status(201).json({ id: userId, is_active: 1, welcome_sent: true });
});

// Ativa um cliente: gera password aleatória, marca conta como ativa e envia
// email de boas-vindas com as credenciais.
app.post('/api/clients/:id/activate', requireAdmin, (req, res) => {
  const u = db.prepare(`SELECT * FROM users WHERE id=? AND role='client'`).get(req.params.id);
  if (!u) return res.status(404).json({ error: 'Cliente não encontrado.' });
  if (u.is_active === 1) return res.status(409).json({ error: 'Esta conta já está ativa.' });
  if (u.is_prospect === 1) return res.status(400).json({ error: 'Este utilizador é um prospect — use a opção "Converter em cliente".' });

  const tempPassword = crypto.randomBytes(8).toString('base64url').slice(0, 12);
  const hash = bcrypt.hashSync(tempPassword, 10);
  db.prepare(`UPDATE users SET password_hash=?, is_active=1 WHERE id=?`).run(hash, u.id);
  try {
    const tpl = T.welcome(u.name, u.email, tempPassword);
    deliver(db, {
      to: u.email, subject: tpl.subject, body: tpl.body, html: tpl.html,
      user_id: u.id, kind: 'welcome', force: true,
    });
  } catch (e) { console.warn('welcome on activate:', e.message); }
  res.json({ ok: true });
});

// Desativar um cliente (caso precisem suspender o acesso) — não apaga dados.
app.post('/api/clients/:id/deactivate', requireAdmin, (req, res) => {
  const u = db.prepare(`SELECT id FROM users WHERE id=? AND role='client'`).get(req.params.id);
  if (!u) return res.status(404).json({ error: 'Cliente não encontrado.' });
  db.prepare(`UPDATE users SET is_active=0 WHERE id=?`).run(u.id);
  res.json({ ok: true });
});

app.patch('/api/clients/:id', requireAdmin, (req, res) => {
  const { name, email, company, phone, password } = req.body || {};
  let fiscal; try{fiscal=fiscalInput(req.body||{});}catch(e){return res.status(400).json({error:e.message});}
  const client = db.prepare(`SELECT id FROM users WHERE id=? AND role='client'`).get(req.params.id);
  if (!client) return res.status(404).json({ error: 'Cliente não encontrado' });
  if (email) {
    const dup = db.prepare(`SELECT id FROM users WHERE email=? AND id<>?`).get(email, req.params.id);
    if (dup) return res.status(409).json({ error: 'Já existe outro utilizador com este email' });
  }
  const password_hash = password ? bcrypt.hashSync(password, 10) : null;
  db.prepare(
    `UPDATE users SET
       name=COALESCE(?, name),
       email=COALESCE(?, email),
       company=COALESCE(?, company),
       phone=COALESCE(?, phone),
       nif=COALESCE(?,nif), fiscal_name=COALESCE(?,fiscal_name), fiscal_address=COALESCE(?,fiscal_address),
       fiscal_postal_code=COALESCE(?,fiscal_postal_code), fiscal_city=COALESCE(?,fiscal_city), fiscal_country=COALESCE(?,fiscal_country), billing_email=COALESCE(?,billing_email),
       password_hash=COALESCE(?, password_hash)
     WHERE id=? AND role='client'`
  ).run(
    name ?? null, email ?? null, company ?? null, phone ?? null,
    ...Object.values(fiscal), password_hash, req.params.id
  );
  res.json({ ok: true });
});

app.delete('/api/clients/:id', requireAdmin, (req, res) => {
  db.prepare(`DELETE FROM users WHERE parent_user_id=? AND role='client'`).run(req.params.id);
  const info = db.prepare(`DELETE FROM users WHERE id=? AND role='client' AND parent_user_id IS NULL`).run(req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'Cliente não encontrado' });
  res.json({ ok: true });
});


/* ================================================================
   SUBCONTAS DE CLIENTE
   ================================================================ */
app.get('/api/client-users', requireAuth, (req,res)=>{
  const me=req.user.role==='client'?clientAccountUser(req.user.id):null;
  const ownerId=req.user.role==='admin'?Number(req.query?.owner_id||0):clientOwnerId(req.user.id);
  if(!ownerId) return res.status(400).json({error:'Conta principal em falta.'});
  if(req.user.role!=='admin'){
    const isOwner=!me?.parent_user_id || Number(me?.is_account_owner)!==0;
    if(!isOwner && !clientCan(req.user.id,'users_manage')) return res.status(403).json({error:'Sem permissão para gerir utilizadores.'});
  }
  const rows=db.prepare(`
    SELECT id,name,email,phone,is_active,parent_user_id,is_account_owner,client_permissions,created_at
      FROM users
     WHERE role='client' AND (id=? OR parent_user_id=?)
     ORDER BY CASE WHEN id=? THEN 0 ELSE 1 END,name
  `).all(ownerId,ownerId,ownerId).map(u=>{
    let permissions={};
    try{permissions=JSON.parse(u.client_permissions||'{}')||{}}catch(_){}
    return {...u,permissions};
  });
  res.json(rows);
});

app.post('/api/client-users', requireAuth, async (req,res)=>{
  const me=req.user.role==='client'?clientAccountUser(req.user.id):null;
  const ownerId=req.user.role==='admin'?Number(req.body?.owner_id||0):clientOwnerId(req.user.id);
  if(!ownerId) return res.status(400).json({error:'Conta principal em falta.'});
  if(req.user.role!=='admin'){
    const isOwner=!me?.parent_user_id || Number(me?.is_account_owner)!==0;
    if(!isOwner && !clientCan(req.user.id,'users_manage')) return res.status(403).json({error:'Sem permissão para criar utilizadores.'});
  }
  const owner=clientAccountUser(ownerId);
  if(!owner || owner.parent_user_id) return res.status(400).json({error:'Conta principal inválida.'});
  const name=String(req.body?.name||'').trim();
  const email=String(req.body?.email||'').trim().toLowerCase();
  const phone=String(req.body?.phone||'').trim();
  const src=req.body?.permissions||{};
  if(!name||!email) return res.status(400).json({error:'Nome e email são obrigatórios.'});
  if(db.prepare('SELECT id FROM users WHERE lower(email)=lower(?)').get(email)) return res.status(409).json({error:'Já existe um utilizador com este email.'});
  const permissions=Object.fromEntries(CLIENT_PERMISSION_KEYS.map(k=>[k,src[k]===true]));
  permissions.users_manage=false;
  const tempPassword=crypto.randomBytes(8).toString('base64url').slice(0,12);
  const hash=bcrypt.hashSync(tempPassword,10);
  const info=db.prepare(`
    INSERT INTO users(name,email,password_hash,role,company,phone,is_active,parent_user_id,is_account_owner,client_permissions)
    VALUES(?,?,?,'client',?,?,1,?,0,?)
  `).run(name,email,hash,owner?.company||'',phone,ownerId,JSON.stringify(permissions));
  try{
    const tpl=T.welcome(name,email,tempPassword);
    await deliver(db,{to:email,subject:tpl.subject,body:tpl.body,html:tpl.html,user_id:Number(info.lastInsertRowid),kind:'welcome_subaccount',force:true});
  }catch(e){console.warn('welcome subaccount:',e.message)}
  res.status(201).json({id:Number(info.lastInsertRowid),welcome_sent:true});
});

app.patch('/api/client-users/:id', requireAuth, (req,res)=>{
  const targetAny=db.prepare(`SELECT * FROM users WHERE id=? AND role='client' AND parent_user_id IS NOT NULL`).get(req.params.id);
  if(!targetAny) return res.status(404).json({error:'Utilizador não encontrado.'});
  const ownerId=req.user.role==='admin'?Number(targetAny.parent_user_id):clientOwnerId(req.user.id);
  const me=req.user.role==='client'?clientAccountUser(req.user.id):null;
  if(req.user.role!=='admin'){
    const isOwner=!me?.parent_user_id || Number(me?.is_account_owner)!==0;
    if(!isOwner && !clientCan(req.user.id,'users_manage')) return res.status(403).json({error:'Sem permissão para gerir utilizadores.'});
  }
  const target=db.prepare(`SELECT * FROM users WHERE id=? AND parent_user_id=? AND role='client'`).get(req.params.id,ownerId);
  if(!target) return res.status(404).json({error:'Utilizador não encontrado.'});
  const name=req.body?.name===undefined?null:String(req.body.name).trim();
  const phone=req.body?.phone===undefined?null:String(req.body.phone).trim();
  let permissions=null;
  if(req.body?.permissions){
    const src=req.body.permissions;
    permissions=Object.fromEntries(CLIENT_PERMISSION_KEYS.map(k=>[k,src[k]===true]));
    permissions.users_manage=false;
  }
  db.prepare(`UPDATE users SET name=COALESCE(?,name),phone=COALESCE(?,phone),client_permissions=COALESCE(?,client_permissions) WHERE id=?`)
    .run(name,phone,permissions?JSON.stringify(permissions):null,target.id);
  res.json({ok:true});
});

app.post('/api/client-users/:id/suspend', requireAuth, (req,res)=>{
  const target=db.prepare(`SELECT parent_user_id FROM users WHERE id=? AND role='client' AND parent_user_id IS NOT NULL`).get(req.params.id);
  if(!target)return res.status(404).json({error:'Utilizador não encontrado.'});
  const ownerId=req.user.role==='admin'?Number(target.parent_user_id):clientOwnerId(req.user.id);
  const me=req.user.role==='client'?clientAccountUser(req.user.id):null;
  if(req.user.role!=='admin'){
    const isOwner=!me?.parent_user_id || Number(me?.is_account_owner)!==0;
    if(!isOwner && !clientCan(req.user.id,'users_manage')) return res.status(403).json({error:'Sem permissão.'});
  }
  const info=db.prepare(`UPDATE users SET is_active=0 WHERE id=? AND parent_user_id=? AND role='client'`).run(req.params.id,ownerId);
  if(!info.changes)return res.status(404).json({error:'Utilizador não encontrado.'});
  res.json({ok:true});
});
app.post('/api/client-users/:id/activate', requireAuth, (req,res)=>{
  const target=db.prepare(`SELECT parent_user_id FROM users WHERE id=? AND role='client' AND parent_user_id IS NOT NULL`).get(req.params.id);
  if(!target)return res.status(404).json({error:'Utilizador não encontrado.'});
  const ownerId=req.user.role==='admin'?Number(target.parent_user_id):clientOwnerId(req.user.id);
  const me=req.user.role==='client'?clientAccountUser(req.user.id):null;
  if(req.user.role!=='admin'){
    const isOwner=!me?.parent_user_id || Number(me?.is_account_owner)!==0;
    if(!isOwner && !clientCan(req.user.id,'users_manage')) return res.status(403).json({error:'Sem permissão.'});
  }
  const info=db.prepare(`UPDATE users SET is_active=1 WHERE id=? AND parent_user_id=? AND role='client'`).run(req.params.id,ownerId);
  if(!info.changes)return res.status(404).json({error:'Utilizador não encontrado.'});
  res.json({ok:true});
});

/* ================================================================
   PLANOS (templates)
   ================================================================ */
app.get('/api/plans', requireAuth, (req, res) => {
  const rows = db.prepare(`SELECT * FROM plans ORDER BY category, price`).all();
  res.json(rows.map(p => ({ ...p, features: JSON.parse(p.features || '[]') })));
});

app.post('/api/plans', requireAdmin, (req, res) => {
  const { category, name, description, price, period, features, is_featured } = req.body || {};
  if (!category || !name) return res.status(400).json({ error: 'Categoria e nome obrigatórios' });
  const info = db.prepare(
    `INSERT INTO plans (category, name, description, price, period, features, is_featured)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(category, name, description || '', price || 0, period || 'mês',
        JSON.stringify(features || []), is_featured ? 1 : 0);
  res.status(201).json({ id: info.lastInsertRowid });
});

app.patch('/api/plans/:id', requireAdmin, (req, res) => {
  const { category, name, description, price, period, features, is_featured } = req.body || {};
  const info = db.prepare(
    `UPDATE plans SET
       category=COALESCE(?, category),
       name=COALESCE(?, name),
       description=COALESCE(?, description),
       price=COALESCE(?, price),
       period=COALESCE(?, period),
       features=COALESCE(?, features),
       is_featured=COALESCE(?, is_featured)
     WHERE id=?`
  ).run(
    category ?? null, name ?? null, description ?? null,
    price ?? null, period ?? null,
    features ? JSON.stringify(features) : null,
    is_featured === undefined ? null : (is_featured ? 1 : 0),
    req.params.id
  );
  if (!info.changes) return res.status(404).json({ error: 'Plano não encontrado' });
  res.json({ ok: true });
});

app.delete('/api/plans/:id', requireAdmin, (req, res) => {
  db.prepare(`DELETE FROM plans WHERE id=?`).run(req.params.id);
  res.json({ ok: true });
});

/* ================================================================
   SUBSCRIÇÕES
   - Cada subscrição tem 1 ou mais linhas (subscription_items), em que cada
     linha pode estar associada a um serviço (plans).
   - O preço final de cada linha é calculado a partir do preço por defeito
     do serviço menos um desconto opcional (€). Se desconto = 0, o preço
     final é o preço por defeito.
   - O preço total da subscrição é a soma dos preços finais das linhas.
   ================================================================ */

// Helpers de data — usados pelos planos de redes sociais (renovam sempre no
// fim do mês, sem entrada manual do admin).
function lastDayOfMonth(d = new Date()) {
  const y = d.getFullYear();
  const m = d.getMonth();
  const last = new Date(y, m + 1, 0); // 0º dia do mês seguinte = último deste
  const pad = (n) => String(n).padStart(2, '0');
  return `${last.getFullYear()}-${pad(last.getMonth()+1)}-${pad(last.getDate())}`;
}
function lastDayOfNextMonth(d = new Date()) {
  const y = d.getFullYear();
  const m = d.getMonth();
  const last = new Date(y, m + 2, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${last.getFullYear()}-${pad(last.getMonth()+1)}-${pad(last.getDate())}`;
}

function loadSubItems(subId) {
  const rows = db.prepare(
    `SELECT si.id, si.plan_id, si.label, si.detail, si.default_price, si.discount, si.price,
            si.period, si.renewal_date, si.status,
            p.category AS plan_category, p.name AS plan_name
       FROM subscription_items si
       LEFT JOIN plans p ON p.id = si.plan_id
      WHERE si.subscription_id = ?
      ORDER BY si.id`
  ).all(subId);
  // Auto-rolling: planos de redes sociais activos cuja data de renovação
  // já passou avançam automaticamente para o fim do mês seguinte.
  const today = new Date().toISOString().slice(0,10);
  let touched = false;
  for (const it of rows) {
    if (it.plan_category === 'social' && it.status === 'active'
        && it.renewal_date && it.renewal_date < today) {
      const next = lastDayOfNextMonth();
      db.prepare(`UPDATE subscription_items SET renewal_date=? WHERE id=?`).run(next, it.id);
      it.renewal_date = next;
      touched = true;
    }
  }
  return rows;
}

function attachItemsAndTotal(sub) {
  const items = loadSubItems(sub.id);
  // Para totais, contam apenas serviços ativos (não-cancelados/expirados)
  const active = items.filter(it => it.status === 'active' || it.status === 'pending');
  const total = +active.reduce((s, it) => s + (Number(it.price) || 0), 0).toFixed(2);
  const monthly = +active
    .filter(it => (it.period || 'mês') === 'mês')
    .reduce((s, it) => s + (Number(it.price) || 0), 0).toFixed(2);
  const yearly = +active
    .filter(it => (it.period || 'mês') === 'ano')
    .reduce((s, it) => s + (Number(it.price) || 0), 0).toFixed(2);
  return { ...sub, items, total, monthlyTotal: monthly, yearlyTotal: yearly };
}

function replaceSubItems(subId, items) {
  if (!Array.isArray(items)) return;
  db.prepare(`DELETE FROM subscription_items WHERE subscription_id=?`).run(subId);
  const insert = db.prepare(
    `INSERT INTO subscription_items
       (subscription_id, plan_id, label, detail, default_price, discount, price, period, renewal_date, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const it of items) {
    let plan = null;
    if (it.plan_id) {
      plan = db.prepare(`SELECT id, name, description, price, period FROM plans WHERE id=?`).get(it.plan_id);
    }
    const label = (it.label || (plan && plan.name) || '').trim();
    if (!label) continue;
    const detail = (it.detail ?? (plan && plan.description) ?? '').trim();
    const defaultPrice = plan ? Number(plan.price || 0) : Number(it.default_price || 0);
    const discount = Math.max(0, Number(it.discount) || 0);
    const finalPrice = Math.max(0, +(defaultPrice - discount).toFixed(2));
    let period = (it.period === 'ano' || it.period === 'mês')
      ? it.period
      : (plan && plan.period) || 'mês';
    let renewalDate = it.renewal_date || null;
    // Planos de redes sociais são sempre mensais, com renovação no último dia
    // do mês — nunca aceita data manual nem outro período.
    if (plan && plan.category === 'social') {
      period = 'mês';
      // Mantém a data existente se ainda for futura; senão usa o fim deste mês
      // ou do mês seguinte se o atual já passou.
      const today = new Date().toISOString().slice(0,10);
      if (!renewalDate || renewalDate < today) {
        renewalDate = lastDayOfMonth() < today ? lastDayOfNextMonth() : lastDayOfMonth();
      }
    }
    const allowedStatuses = ['active','pending','paused','cancelled','expired'];
    const status = allowedStatuses.includes(it.status) ? it.status : 'active';
    insert.run(
      subId, plan ? plan.id : (it.plan_id || null),
      label, detail, defaultPrice, discount, finalPrice,
      period, renewalDate, status
    );
  }
}

function recomputeSubHeader(subId) {
  // Atualiza preço total, nome resumido, detalhe, tipo, renovação e ESTADO
  // a partir das linhas (subscription_items).
  const items = loadSubItems(subId);
  // Os totais e a data de renovação só consideram serviços ativos/pendentes
  const live = items.filter(it => it.status === 'active' || it.status === 'pending');
  const total = live.reduce((s, it) => s + (Number(it.price) || 0), 0);

  // Resumo / detalhe: usar os ativos quando existirem; senão, qualquer um.
  const showItems = live.length > 0 ? live : items;
  const summary = showItems.length === 0
    ? ''
    : (showItems.length === 1 ? showItems[0].label : `${showItems[0].label} + ${showItems.length - 1}`);

  let type = null;
  const cats = [...new Set(showItems.map(i => i.plan_category).filter(Boolean))];
  if (cats.length === 1) type = cats[0];

  const detailParts = showItems.length > 1
    ? showItems.map(it => it.label).join(' · ')
    : (showItems[0]?.detail || '');

  const periods = [...new Set(live.map(i => i.period || 'mês'))];
  const periodSummary = periods.length === 1 ? periods[0] : (periods.length > 1 ? 'misto' : 'mês');

  const dates = live.map(i => i.renewal_date).filter(Boolean).sort();
  const earliestRenewal = dates[0] || null;

  // Estado derivado da subscrição a partir das linhas:
  // - se houver ao menos 1 'active'                    → 'active'
  // - se não houver ativas mas houver 'paused'         → 'paused'
  // - se não houver ativas/paused mas houver 'pending' → 'pending'
  // - se não houver linhas vivas e ao menos 1 'expired'→ 'expired'
  // - caso contrário (todos cancelados ou sem linhas)  → 'cancelled'
  let derivedStatus = 'cancelled';
  const has = (st) => items.some(it => it.status === st);
  if (items.length === 0) derivedStatus = 'cancelled';
  else if (has('active'))  derivedStatus = 'active';
  else if (has('paused'))  derivedStatus = 'paused';
  else if (has('pending')) derivedStatus = 'pending';
  else if (has('expired')) derivedStatus = 'expired';

  if (type) {
    db.prepare(
      `UPDATE subscriptions SET price=?, name=COALESCE(NULLIF(?, ''), name),
                                detail=?, type=?, period=?, renewal_date=?, status=? WHERE id=?`
    ).run(+total.toFixed(2), summary, detailParts, type, periodSummary, earliestRenewal, derivedStatus, subId);
  } else {
    db.prepare(
      `UPDATE subscriptions SET price=?, name=COALESCE(NULLIF(?, ''), name),
                                detail=?, period=?, renewal_date=?, status=? WHERE id=?`
    ).run(+total.toFixed(2), summary, detailParts, periodSummary, earliestRenewal, derivedStatus, subId);
  }
}

app.get('/api/subscriptions', requireAuth, (req, res) => {
  if (req.user.role === 'admin') {
    const rows = db.prepare(
      `SELECT s.*, u.name client_name, u.email client_email, u.company client_company
         FROM subscriptions s JOIN users u ON u.id=s.user_id ORDER BY s.renewal_date`
    ).all();
    return res.json(rows.map(attachItemsAndTotal));
  }
  const rows = db.prepare(
    `SELECT * FROM subscriptions WHERE user_id=? ORDER BY type`
  ).all(req.user.id);
  res.json(rows.map(attachItemsAndTotal));
});

app.get('/api/subscriptions/:id', requireAuth, (req, res) => {
  const s = db.prepare(
    `SELECT s.*, u.name client_name, u.email client_email, u.company client_company
       FROM subscriptions s JOIN users u ON u.id=s.user_id WHERE s.id=?`
  ).get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Subscrição não encontrada' });
  if (req.user.role !== 'admin' && s.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Sem permissão' });
  }
  res.json(attachItemsAndTotal(s));
});

app.post('/api/subscriptions', requireAdmin, (req, res) => {
  const { user_id, status, items } = req.body || {};
  if (!user_id) return res.status(400).json({ error: 'Cliente obrigatório' });
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Adicione pelo menos um serviço.' });
  }

  // Cabeçalho temporário — name/detail/type/period/renewal_date/price são recalculados.
  const info = db.prepare(
    `INSERT INTO subscriptions (user_id, plan_id, type, name, detail, status, price, period, renewal_date)
     VALUES (?, NULL, 'hosting', '—', '', ?, 0, 'mês', NULL)`
  ).run(user_id, status || 'active');
  const subId = info.lastInsertRowid;

  replaceSubItems(subId, items);
  recomputeSubHeader(subId);

  res.status(201).json({ id: subId });
});

app.patch('/api/subscriptions/:id', requireAdmin, (req, res) => {
  const sub = db.prepare(`SELECT * FROM subscriptions WHERE id=?`).get(req.params.id);
  if (!sub) return res.status(404).json({ error: 'Subscrição não encontrada' });

  const { status, items } = req.body || {};

  if (Array.isArray(items)) {
    if (items.length === 0) {
      return res.status(400).json({ error: 'A subscrição tem de ter pelo menos um serviço.' });
    }
    replaceSubItems(req.params.id, items);
  }

  // Se admin escolher um estado para a subscrição, propaga a todos os items
  // (assim o estado não é "desfeito" pela recomputação).
  if (status !== undefined) {
    const allowed = ['active','pending','paused','cancelled','expired'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: 'Estado inválido' });
    }
    db.prepare(`UPDATE subscription_items SET status=? WHERE subscription_id=?`)
      .run(status, req.params.id);
  }

  recomputeSubHeader(req.params.id);
  res.json({ ok: true });
});

// Alterar o estado de um único serviço dentro de uma subscrição (reativar, pausar, etc.)
app.patch('/api/subscription-items/:id/status', requireAdmin, (req, res) => {
  const { status } = req.body || {};
  const allowed = ['active','pending','paused','cancelled','expired'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Estado inválido' });
  const item = db.prepare(`SELECT subscription_id FROM subscription_items WHERE id=?`).get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Serviço não encontrado' });
  db.prepare(`UPDATE subscription_items SET status=? WHERE id=?`).run(status, req.params.id);
  recomputeSubHeader(item.subscription_id);
  res.json({ ok: true });
});

app.delete('/api/subscriptions/:id', requireAdmin, (req, res) => {
  const info = db.prepare(`DELETE FROM subscriptions WHERE id=?`).run(req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'Subscrição não encontrada' });
  res.json({ ok: true });
});

/* ================================================================
   PROJETOS
   ================================================================ */
app.get('/api/projects', requireAuth, (req, res) => {
  if (req.user.role === 'admin') {
    const rows = db.prepare(
      `SELECT p.*, u.name client_name, u.company client_company,
              (SELECT COUNT(*) FROM project_messages pm
                 JOIN users au ON au.id = pm.author_id
                WHERE pm.project_id = p.id
                  AND au.role = 'client'
                  AND pm.read_by_admin_at IS NULL) AS unread_notes
         FROM projects p JOIN users u ON u.id=p.user_id ORDER BY p.updated_at DESC`
    ).all();
    return res.json(rows);
  }
  res.json(db.prepare(
    `SELECT p.*,
            (SELECT COUNT(*) FROM project_messages pm
               JOIN users au ON au.id = pm.author_id
              WHERE pm.project_id = p.id
                AND au.role = 'admin'
                AND pm.read_by_client_at IS NULL) AS unread_notes
       FROM projects p WHERE user_id=? ORDER BY updated_at DESC`
  ).all(req.user.id));
});

app.post('/api/projects', requireAdmin, (req, res) => {
  const { user_id, name, description, stage, deadline } = req.body || {};
  if (!user_id || !name) return res.status(400).json({ error: 'Cliente e nome obrigatórios' });
  const finalStage = stage || 'new';
  const info = db.prepare(
    `INSERT INTO projects (user_id, name, description, stage, deadline) VALUES (?, ?, ?, ?, ?)`
  ).run(user_id, name, description || '', finalStage, deadline || null);

  // Notifica o cliente da criação do novo projeto (respeita opt-out)
  try {
    const client = db.prepare(`SELECT name, email FROM users WHERE id=?`).get(user_id);
    if (client && client.email) {
      const fmtDeadline = (deadline && /^\d{4}-\d{2}-\d{2}/.test(deadline))
        ? `${deadline.slice(8,10)}/${deadline.slice(5,7)}/${deadline.slice(0,4)}`
        : (deadline || null);
      const tpl = T.projectCreated(
        client.name, name,
        stageLabels[finalStage] || finalStage,
        fmtDeadline,
        description || null
      );
      deliver(db, {
        to: client.email, subject: tpl.subject, body: tpl.body, html: tpl.html,
        user_id, kind: 'project_created',
      });
    }
  } catch (e) { console.warn('projectCreated notify:', e.message); }

  res.status(201).json({ id: info.lastInsertRowid });
});

app.patch('/api/projects/:id', requireAdmin, (req, res) => {
  const { stage, message, name, description, deadline } = req.body || {};
  const proj = db.prepare(
    `SELECT p.*, u.name client_name, u.email client_email
       FROM projects p JOIN users u ON u.id=p.user_id WHERE p.id=?`
  ).get(req.params.id);
  if (!proj) return res.status(404).json({ error: 'Projeto não encontrado' });
  db.prepare(
    `UPDATE projects SET
       stage=COALESCE(?, stage),
       name=COALESCE(?, name),
       description=COALESCE(?, description),
       deadline=COALESCE(?, deadline),
       updated_at=datetime('now')
     WHERE id=?`
  ).run(stage ?? null, name ?? null, description ?? null, deadline ?? null, req.params.id);
  // Só notifica o cliente se a fase mudou
  if (stage && stage !== proj.stage) {
    const tpl = T.projectStatus(proj.client_name, name || proj.name, stageLabels[stage] || stage, message);
    deliver(db, { to: proj.client_email, subject: tpl.subject, body: tpl.body, html: tpl.html, user_id: proj.user_id, kind: 'project_status' });
  }
  res.json({ ok: true });
});

app.delete('/api/projects/:id', requireAdmin, (req, res) => {
  db.prepare(`DELETE FROM projects WHERE id=?`).run(req.params.id);
  res.json({ ok: true });
});

// Detalhe de um projeto (cliente vê apenas o seu)
app.get('/api/projects/:id', requireAuth, (req, res) => {
  const proj = db.prepare(
    `SELECT p.*, u.name client_name, u.email client_email, u.company client_company
       FROM projects p JOIN users u ON u.id=p.user_id WHERE p.id=?`
  ).get(req.params.id);
  if (!proj) return res.status(404).json({ error: 'Projeto não encontrado' });
  if (req.user.role !== 'admin' && proj.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Sem permissão' });
  }
  // Anexa ficheiros e mockups associados (read-only)
  const files = db.prepare(
    `SELECT id, name, kind, size_kb, uploaded_by, created_at
       FROM files WHERE project_id=? ORDER BY created_at DESC`
  ).all(req.params.id);
  const mockups = db.prepare(
    `SELECT id, title, version, status, thumb_style, note, created_at
       FROM mockups WHERE project_id=? ORDER BY created_at DESC`
  ).all(req.params.id);
  // Para o cliente expomos o e-mail/empresa só se for admin
  if (req.user.role !== 'admin') {
    delete proj.client_email;
  }
  res.json({ ...proj, files, mockups });
});

// Listar notas/mensagens de um projeto
app.get('/api/projects/:id/messages', requireAuth, (req, res) => {
  const proj = db.prepare('SELECT user_id FROM projects WHERE id=?').get(req.params.id);
  if (!proj) return res.status(404).json({ error: 'Projeto não encontrado' });
  if (req.user.role !== 'admin' && proj.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Sem permissão' });
  }
  const rows = db.prepare(
    `SELECT pm.*, u.name author_name, u.role author_role
       FROM project_messages pm JOIN users u ON u.id=pm.author_id
      WHERE pm.project_id=? ORDER BY pm.created_at ASC`
  ).all(req.params.id);
  // Quando o admin consulta a thread, marca como lidas as notas pendentes do cliente
  if (req.user.role === 'admin') {
    try {
      db.prepare(
        `UPDATE project_messages
            SET read_by_admin_at = datetime('now')
          WHERE project_id = ? AND read_by_admin_at IS NULL
            AND author_id IN (SELECT id FROM users WHERE role='client')`
      ).run(req.params.id);
    } catch (e) { console.warn('mark-read on view:', e.message); }
  }
  // Quando o cliente consulta a thread, marca como lidas as notas pendentes da DUIT
  if (req.user.role === 'client') {
    try {
      db.prepare(
        `UPDATE project_messages
            SET read_by_client_at = datetime('now')
          WHERE project_id = ? AND read_by_client_at IS NULL
            AND author_id IN (SELECT id FROM users WHERE role='admin')`
      ).run(req.params.id);
    } catch (e) { console.warn('mark-read on view (client):', e.message); }
  }
  res.json(rows);
});

// Enviar nota num projeto (cliente ou admin)
app.post('/api/projects/:id/messages', requireAuth, (req, res) => {
  const { body } = req.body || {};
  if (!body || !body.trim()) return res.status(400).json({ error: 'Mensagem obrigatória' });

  const proj = db.prepare(
    `SELECT p.*, u.name client_name, u.email client_email
       FROM projects p JOIN users u ON u.id=p.user_id WHERE p.id=?`
  ).get(req.params.id);
  if (!proj) return res.status(404).json({ error: 'Projeto não encontrado' });
  if (req.user.role !== 'admin' && proj.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Sem permissão' });
  }

  db.prepare(
    `INSERT INTO project_messages (project_id, author_id, body) VALUES (?, ?, ?)`
  ).run(req.params.id, req.user.id, body.trim());
  db.prepare(`UPDATE projects SET updated_at=datetime('now') WHERE id=?`).run(req.params.id);

  // Notifica a outra parte
  try {
    if (req.user.role === 'admin') {
      // admin escreveu → notifica cliente
      const tpl = T.projectMessage(proj.client_name, proj.name, 'DUIT', body.trim());
      deliver(db, {
        to: proj.client_email, subject: tpl.subject, body: tpl.body, html: tpl.html,
        user_id: proj.user_id, kind: 'project_message',
      });
    } else {
      // cliente escreveu → notifica todos os admins
      const admins = db.prepare(`SELECT id, name, email FROM users WHERE role='admin'`).all();
      const author = db.prepare(`SELECT name, company FROM users WHERE id=?`).get(req.user.id);
      const authorLabel = author?.company ? `${author.name} · ${author.company}` : (author?.name || 'Cliente');
      for (const a of admins) {
        const tpl = T.projectMessage(a.name, proj.name, authorLabel, body.trim());
        deliver(db, {
          to: a.email, subject: tpl.subject, body: tpl.body, html: tpl.html,
          user_id: a.id, kind: 'project_message', force: true,
        });
      }
    }
  } catch (e) { console.warn('projectMessage notify:', e.message); }

  res.status(201).json({ ok: true });
});

/* ================================================================
   MOCKUPS (aprovações)
   ================================================================ */
app.get('/api/mockups', requireAuth, (req, res) => {
  if (req.user.role === 'admin') {
    const rows = db.prepare(
      `SELECT m.*, p.name project_name, u.name client_name, u.id user_id
         FROM mockups m JOIN projects p ON p.id=m.project_id JOIN users u ON u.id=p.user_id
        ORDER BY m.created_at DESC`
    ).all();
    return res.json(rows);
  }
  res.json(db.prepare(
    `SELECT m.*, p.name project_name
       FROM mockups m JOIN projects p ON p.id=m.project_id
      WHERE p.user_id=? ORDER BY m.status='pending' DESC, m.created_at DESC`
  ).all(req.user.id));
});

app.post('/api/mockups', requireAdmin, (req, res) => {
  const { project_id, title, version, thumb_style } = req.body || {};
  if (!project_id || !title) return res.status(400).json({ error: 'Projeto e título obrigatórios' });
  const info = db.prepare(
    `INSERT INTO mockups (project_id, title, version, thumb_style) VALUES (?, ?, ?, ?)`
  ).run(project_id, title, version || 1, thumb_style || 'yellow');
  const proj = db.prepare(`SELECT p.*, u.name client_name, u.email client_email FROM projects p JOIN users u ON u.id=p.user_id WHERE p.id=?`).get(project_id);
  if (proj) {
    const tpl = T.mockupReady(proj.client_name, title);
    deliver(db, { to: proj.client_email, subject: tpl.subject, body: tpl.body, html: tpl.html, user_id: proj.user_id, kind: 'mockup_ready' });
  }
  res.status(201).json({ id: info.lastInsertRowid });
});

app.patch('/api/mockups/:id', requireAuth, (req, res) => {
  const { status, note } = req.body || {};
  const mk = db.prepare(
    `SELECT m.*, p.user_id FROM mockups m JOIN projects p ON p.id=m.project_id WHERE m.id=?`
  ).get(req.params.id);
  if (!mk) return res.status(404).json({ error: 'Mockup não encontrado' });
  if (req.user.role !== 'admin' && mk.user_id !== req.user.id) return res.status(403).json({ error: 'Sem permissão' });
  db.prepare(`UPDATE mockups SET status=COALESCE(?, status), note=COALESCE(?, note) WHERE id=?`)
    .run(status || null, note || null, req.params.id);
  res.json({ ok: true });
});

/* ================================================================
   FICHEIROS
   ================================================================ */
app.get('/api/files', requireAuth, (req, res) => {
  if (req.user.role === 'admin') {
    const rows = db.prepare(
      `SELECT f.*, p.name project_name, u.name client_name
         FROM files f LEFT JOIN projects p ON p.id=f.project_id
                      JOIN users u ON u.id=f.user_id ORDER BY f.created_at DESC`
    ).all();
    return res.json(rows);
  }
  res.json(db.prepare(
    `SELECT f.*, p.name project_name
       FROM files f LEFT JOIN projects p ON p.id=f.project_id
      WHERE f.user_id=? ORDER BY f.created_at DESC`
  ).all(req.user.id));
});

app.post('/api/files', requireAuth, (req, res) => {
  const { project_id, name, kind, size_kb, user_id } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Nome obrigatório' });
  const finalUid = req.user.role === 'admin' ? (user_id || req.user.id) : req.user.id;
  const uploadedBy = req.user.role === 'admin' ? 'DUIT' : 'Cliente';
  const info = db.prepare(
    `INSERT INTO files (project_id, user_id, name, kind, size_kb, uploaded_by) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(project_id || null, finalUid, name, kind || 'pdf', size_kb || 0, uploadedBy);
  res.status(201).json({ id: info.lastInsertRowid });
});

app.delete('/api/files/:id', requireAuth, (req, res) => {
  const f = db.prepare(`SELECT * FROM files WHERE id=?`).get(req.params.id);
  if (!f) return res.status(404).json({ error: 'Ficheiro não encontrado' });
  if (req.user.role !== 'admin' && f.user_id !== req.user.id) return res.status(403).json({ error: 'Sem permissão' });
  db.prepare(`DELETE FROM files WHERE id=?`).run(req.params.id);
  res.json({ ok: true });
});

/* ================================================================
   CANCELAMENTOS
   ================================================================ */
function loadCancellationItems(crId) {
  return db.prepare(
    `SELECT cri.id, cri.subscription_item_id, cri.label, cri.price, cri.period
       FROM cancellation_request_items cri
      WHERE cri.cancellation_request_id = ?
      ORDER BY cri.id`
  ).all(crId);
}

app.get('/api/cancellations', requireAuth, (req, res) => {
  if (req.user.role === 'admin') {
    const rows = db.prepare(
      `SELECT c.*, s.name service_name, s.price service_price, s.period service_period,
              u.name client_name, u.email client_email, u.company client_company
         FROM cancellation_requests c
         JOIN subscriptions s ON s.id=c.subscription_id
         JOIN users u ON u.id=c.user_id
        ORDER BY c.status='pending' DESC, c.created_at DESC`
    ).all();
    return res.json(rows.map(r => ({ ...r, items: loadCancellationItems(r.id) })));
  }
  const rows = db.prepare(
    `SELECT c.*, s.name service_name FROM cancellation_requests c
       JOIN subscriptions s ON s.id=c.subscription_id
      WHERE c.user_id=? ORDER BY c.created_at DESC`
  ).all(req.user.id);
  res.json(rows.map(r => ({ ...r, items: loadCancellationItems(r.id) })));
});

app.post('/api/cancellations', requireAuth, (req, res) => {
  const { subscription_id, reason, comment, item_ids } = req.body || {};
  if (!subscription_id) return res.status(400).json({ error: 'subscription_id obrigatório' });
  const sub = db.prepare(`SELECT * FROM subscriptions WHERE id=?`).get(subscription_id);
  if (!sub) return res.status(404).json({ error: 'Subscrição não encontrada' });
  if (req.user.role !== 'admin' && sub.user_id !== req.user.id) return res.status(403).json({ error: 'Sem permissão' });

  const allItems = db.prepare(
    `SELECT id, label, price, period FROM subscription_items WHERE subscription_id = ? ORDER BY id`
  ).all(subscription_id);
  if (allItems.length === 0) {
    return res.status(400).json({ error: 'Esta subscrição não tem serviços para cancelar.' });
  }

  // Decide quais items vão ser cancelados.
  // - Se item_ids vier vazio/ausente → cancelamento total (todos os items)
  // - Se item_ids vier preenchido → cancela apenas os indicados
  let chosen = [];
  if (Array.isArray(item_ids) && item_ids.length > 0) {
    const requested = new Set(item_ids.map(Number));
    chosen = allItems.filter(it => requested.has(it.id));
    if (chosen.length === 0) {
      return res.status(400).json({ error: 'Nenhum dos serviços indicados pertence a esta subscrição.' });
    }
  } else {
    chosen = allItems.slice();
  }

  const info = db.prepare(
    `INSERT INTO cancellation_requests (subscription_id, user_id, reason, comment) VALUES (?, ?, ?, ?)`
  ).run(subscription_id, sub.user_id, reason || '', comment || '');
  const crId = info.lastInsertRowid;

  const insertItem = db.prepare(
    `INSERT INTO cancellation_request_items (cancellation_request_id, subscription_item_id, label, price, period)
     VALUES (?, ?, ?, ?, ?)`
  );
  for (const it of chosen) {
    insertItem.run(crId, it.id, it.label, it.price, it.period);
  }

  // Email — usa o nome resumido se for cancelamento total, senão lista os serviços escolhidos
  const partial = chosen.length < allItems.length;
  const serviceLabel = partial
    ? chosen.map(it => it.label).join(' · ')
    : sub.name;
  const tpl = T.cancelRequest('', serviceLabel);
  deliver(db, {
    to: req.user.email, subject: tpl.subject, body: tpl.body, html: tpl.html,
    user_id: sub.user_id, kind: 'cancel_request',
  });
  res.status(201).json({ id: crId, partial });
});

app.patch('/api/cancellations/:id', requireAdmin, (req, res) => {
  const { status } = req.body || {};
  if (!['approved','rejected','paused'].includes(status)) return res.status(400).json({ error: 'Status inválido' });
  const cr = db.prepare(
    `SELECT c.*, s.name service_name, u.name client_name, u.email client_email
       FROM cancellation_requests c
       JOIN subscriptions s ON s.id=c.subscription_id
       JOIN users u ON u.id=c.user_id WHERE c.id=?`
  ).get(req.params.id);
  if (!cr) return res.status(404).json({ error: 'Pedido não encontrado' });

  db.prepare(`UPDATE cancellation_requests SET status=?, decided_at=datetime('now') WHERE id=?`)
    .run(status, req.params.id);

  // Estados a aplicar aos items consoante a decisão do admin:
  //   'approved' → items ficam 'cancelled' (preservados para histórico/reativação)
  //   'paused'   → items ficam 'paused'    (admin proporá pausa temporária)
  //   'rejected' → items mantêm-se 'active' (cliente fica como estava)
  if (status === 'approved' || status === 'paused') {
    const targetItemStatus = status === 'approved' ? 'cancelled' : 'paused';
    const reqItems = loadCancellationItems(cr.id);
    const targetIds = reqItems.map(ri => ri.subscription_item_id).filter(Boolean);

    if (targetIds.length > 0) {
      // Pedido com items específicos (caso novo)
      const placeholders = targetIds.map(() => '?').join(',');
      db.prepare(
        `UPDATE subscription_items SET status=? WHERE id IN (${placeholders})`
      ).run(targetItemStatus, ...targetIds);
    } else {
      // Pedido legado sem items registados → aplica a todos
      db.prepare(
        `UPDATE subscription_items SET status=? WHERE subscription_id=?`
      ).run(targetItemStatus, cr.subscription_id);
    }
    recomputeSubHeader(cr.subscription_id);
  }

  // Email — se o pedido tem items registados, listamos os nomes dos serviços
  // afetados; caso contrário (pedidos legados sem items) usamos o nome da subscrição.
  const reqItemsForEmail = loadCancellationItems(cr.id);
  const labels = reqItemsForEmail.map(ri => ri.label).filter(Boolean);
  const serviceLabel = labels.length > 0 ? labels.join(' · ') : cr.service_name;
  const tpl = T.cancelDecision(cr.client_name, serviceLabel, status === 'approved');
  deliver(db, { to: cr.client_email, subject: tpl.subject, body: tpl.body, html: tpl.html, user_id: cr.user_id, kind: 'cancel_decision' });
  res.json({ ok: true });
});

/* ================================================================
   ORÇAMENTOS
   Notas:
   - Os valores guardados em quote_items são SEM IVA (subtotal).
   - O total mostrado e enviado por email inclui IVA de 23%.
   ================================================================ */
const IVA_RATE = 0.23;

function fmtIsoDate(d) {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return d || null;
  return `${d.slice(8,10)}/${d.slice(5,7)}/${d.slice(0,4)}`;
}

async function sendQuoteEmail(quoteId, kind='quote_sent') {
  const q = db.prepare(`
    SELECT q.*, u.name client_name, u.email client_email, u.is_prospect
      FROM quotes q JOIN users u ON u.id=q.user_id
     WHERE q.id=?
  `).get(quoteId);
  if (!q) return { sent:false, error:'Orçamento não encontrado.' };

  let publicToken = q.public_token;
  if (!publicToken) {
    publicToken = crypto.randomBytes(24).toString('base64url');
    db.prepare('UPDATE quotes SET public_token=? WHERE id=?').run(publicToken, q.id);
  }

  const subtotal = Number(db.prepare('SELECT COALESCE(SUM(amount),0) s FROM quote_items WHERE quote_id=?').get(q.id).s || 0);
  const iva = +(subtotal * IVA_RATE).toFixed(2);
  const total = +(subtotal + iva).toFixed(2);

  if (!q.client_email) return { sent:false, error:'Cliente sem email.' };

  // Todos os orçamentos passam a poder abrir exatamente a mesma vista pública.
  const tpl = T.quoteSentProspect(
    q.client_name, q.title, q.number, subtotal, iva, total,
    fmtIsoDate(q.valid_until), publicToken
  );
  const delivery = await deliver(db, {
    to:q.client_email, subject:tpl.subject, body:tpl.body, html:tpl.html,
    user_id:q.user_id, kind, force:q.is_prospect===1
  });

  db.prepare(`
    UPDATE quotes SET
      status=CASE WHEN status='draft' THEN 'sent' ELSE status END,
      sent_at=datetime('now'),
      email_resend_id=?,
      email_status=?,
      email_status_at=datetime('now')
    WHERE id=?
  `).run(delivery?.id||null, delivery?.status||(delivery?.sent?'sent':'failed'), q.id);

  return { ...delivery, public_token:publicToken };
}

// Admin-only indicators for real fiscal documents and accepted email attempts.
function quoteFizSendStates(db){
  const tables=['fiz_real_invoices','fiz_real_receipts','fiz_real_emails'];
  if(!tables.every(name=>db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name)))return new Map();
  const rows=db.prepare(`
    WITH documents AS (
      SELECT quote_id,remote_id,'INVOICE' AS kind FROM fiz_real_invoices
      WHERE state='ISSUED' AND remote_id IS NOT NULL AND number IS NOT NULL
      UNION ALL
      SELECT r.quote_id,r.remote_id,'RECEIPT' FROM fiz_real_receipts r
      JOIN fiz_real_invoices i ON i.id=r.invoice_id AND i.quote_id=r.quote_id
      WHERE r.state='ISSUED' AND r.remote_id IS NOT NULL AND r.number IS NOT NULL
    )
    SELECT d.quote_id,d.kind,e.state,e.provider_event FROM documents d LEFT JOIN fiz_real_emails e
    ON e.id=(SELECT MAX(id) FROM fiz_real_emails WHERE quote_id=d.quote_id AND remote_id=d.remote_id)
  `).all();
  const empty=()=>({total:0,sent:0,delivered:0,opened:0,failed:0,pending:0,unsent:0,accepted:0,delayed:0});
  const result=new Map();
  for(const row of rows){
    if(!result.has(row.quote_id))result.set(row.quote_id,{invoice:empty(),receipt:empty()});
    const v=result.get(row.quote_id)[row.kind==='INVOICE'?'invoice':'receipt'],status=realEmailTracking.statusOf(row);
    v.total++;
    if(realEmailTracking.sentStates.has(status))v.sent++;
    if(realEmailTracking.deliveredStates.has(status))v.delivered++;
    if(status==='opened'||status==='clicked')v.opened++;
    if(realEmailTracking.failures.has(status))v.failed++;
    else if(status==='delivery_delayed')v.delayed++;
    else if(status==='unsent')v.unsent++;
    else if(['pending','queued','scheduled'].includes(status))v.pending++;
    else if(['accepted','sent'].includes(status))v.accepted++;
  }
  return result;
}

app.get('/api/quotes', requireAuth, async (req, res) => {
  const where = req.user.role === 'admin' ? '' : 'WHERE q.user_id=?';
  const params = req.user.role === 'admin' ? [] : [req.user.id];

  // Garantir link público para pré-visualização e acesso do cliente.
  if (req.user.role === 'admin') {
    const missing=db.prepare("SELECT id FROM quotes WHERE public_token IS NULL OR trim(public_token)=''").all();
    const upd=db.prepare('UPDATE quotes SET public_token=? WHERE id=?');
    for(const row of missing) upd.run(crypto.randomBytes(24).toString('base64url'),row.id);
  }

  // Sincroniza o último estado conhecido no Resend.
  if (req.user.role === 'admin') {
    try {
      const remote=await listResendEmails(300);
      realEmailTracking.syncFromList(db,remote);
      const byId=new Map((remote||[]).map(x=>[String(x.id||''),x]));
      const tracked=db.prepare("SELECT id,email_resend_id,email_status FROM quotes WHERE email_resend_id IS NOT NULL AND trim(email_resend_id)<>''").all();
      const upd=db.prepare("UPDATE quotes SET email_status=?,email_status_at=datetime('now') WHERE id=?");
      for(const q of tracked){
        const rr=byId.get(String(q.email_resend_id||''));
        const st=String(rr?.last_event||rr?.status||'').trim();
        if(st && st!==q.email_status) upd.run(st,q.id);
      }
    } catch(e) { console.warn('quote email status sync:',e.message); }
  }

  const quotes = db.prepare(
    `SELECT q.*, u.name client_name, u.company client_company,
            (SELECT COALESCE(SUM(amount),0) FROM quote_items WHERE quote_id=q.id) subtotal,
            (SELECT COALESCE(SUM(amount),0) FROM quote_payments WHERE quote_id=q.id) paid_total,
            (SELECT COUNT(*) FROM quote_payments WHERE quote_id=q.id) payment_count
       FROM quotes q JOIN users u ON u.id=q.user_id ${where}
      ORDER BY COALESCE(q.sent_at,'') DESC, q.id DESC`
  ).all(...params);

  let fizSendStates=null;
  if(req.user.role==='admin'){
    try{fizSendStates=quoteFizSendStates(db);}catch(e){console.warn('quote FIZ email indicators:',e.message);}
  }
  const enriched = quotes.map(q => {
    const iva = +(Number(q.subtotal||0) * IVA_RATE).toFixed(2);
    const total = +(Number(q.subtotal||0) + iva).toFixed(2);
    const paid=+Number(q.paid_total||0).toFixed(2);
    const balance=+Math.max(0,total-paid).toFixed(2);
    return { ...q, iva, total, paid_total:paid, balance, unseen_response: !!(q.responded_at && !q.seen_by_admin_at), ...(req.user.role==='admin'?{fiz_send_state:fizSendStates?(fizSendStates.get(q.id)||{invoice:{total:0,sent:0},receipt:{total:0,sent:0}}):null}:{}) };
  });
  res.json(enriched);
});

app.get('/api/quotes/:id', requireAuth, (req, res) => {
  const q = db.prepare(
    `SELECT q.*, u.name client_name, u.email client_email, u.company client_company,
            u.phone client_phone, u.is_prospect client_is_prospect,
            (SELECT COALESCE(SUM(amount),0) FROM quote_items WHERE quote_id=q.id) subtotal
       FROM quotes q JOIN users u ON u.id=q.user_id WHERE q.id=?`
  ).get(req.params.id);
  if (!q) return res.status(404).json({ error: 'Orçamento não encontrado' });
  if (req.user.role !== 'admin' && q.user_id !== req.user.id) return res.status(403).json({ error: 'Sem permissão' });

  // Quando o admin abre um orçamento já respondido, marca como visto
  if (req.user.role === 'admin' && q.responded_at && !q.seen_by_admin_at) {
    try {
      db.prepare(`UPDATE quotes SET seen_by_admin_at=datetime('now') WHERE id=?`).run(q.id);
      q.seen_by_admin_at = new Date().toISOString();
    } catch (e) { /* ignore */ }
  }

  const items = db.prepare(`SELECT * FROM quote_items WHERE quote_id=? ORDER BY id`).all(req.params.id);
  const iva = +(q.subtotal * IVA_RATE).toFixed(2);
  const total = +(q.subtotal + iva).toFixed(2);
  const payments=db.prepare(`SELECT * FROM quote_payments WHERE quote_id=? ORDER BY paid_at DESC,id DESC`).all(req.params.id);
  const paid_total=+payments.reduce((s,p)=>s+Number(p.amount||0),0).toFixed(2);
  const balance=+Math.max(0,total-paid_total).toFixed(2);
  res.json({ ...q, items, iva, total, payments, paid_total, balance });
});

app.post('/api/quotes', requireAdmin, (req, res) => {
  const { number, user_id, title, description, valid_until, items, prospect } = req.body || {};
  if (!number || !title) return res.status(400).json({ error: 'Campos obrigatórios em falta' });
  if (!user_id && !prospect) return res.status(400).json({ error: 'Indique um cliente existente ou os dados do prospect.' });

  let recipientUserId = user_id;
  let isProspectQuote = false;

  // Se vier um prospect, criamos um utilizador "ghost" sem login ativo,
  // ou reutilizamos um existente com o mesmo email.
  if (!user_id && prospect && prospect.email) {
    const existing = db.prepare(`SELECT id, is_prospect FROM users WHERE email=?`).get(prospect.email.trim().toLowerCase());
    if (existing) {
      recipientUserId = existing.id;
      isProspectQuote = existing.is_prospect === 1;
    } else {
      const unguessable = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10);
      const info = db.prepare(
        `INSERT INTO users (name, email, password_hash, role, company, phone, is_prospect, notifications_enabled)
         VALUES (?, ?, ?, 'client', ?, ?, 1, 1)`
      ).run(
        (prospect.name || prospect.company || prospect.email).trim(),
        prospect.email.trim().toLowerCase(),
        unguessable,
        prospect.company || null,
        prospect.phone || null,
      );
      recipientUserId = info.lastInsertRowid;
      isProspectQuote = true;
    }
  } else if (user_id) {
    const u = db.prepare(`SELECT is_prospect FROM users WHERE id=?`).get(user_id);
    isProspectQuote = u && u.is_prospect === 1;
  }

  if (!recipientUserId) return res.status(400).json({ error: 'Não foi possível identificar o destinatário.' });

  const publicToken = crypto.randomBytes(24).toString('base64url');
  const info = db.prepare(
    `INSERT INTO quotes (number, user_id, title, description, valid_until, status, public_token, sent_at)
     VALUES (?, ?, ?, ?, ?, 'draft', ?, NULL)`
  ).run(number, recipientUserId, title, description || null, valid_until || null, publicToken);
  const quoteId = info.lastInsertRowid;

  const insertItem = db.prepare(
    `INSERT INTO quote_items (quote_id, label, detail, amount) VALUES (?, ?, ?, ?)`
  );
  (items || []).forEach(it => insertItem.run(quoteId, it.label, it.detail || '', Number(it.amount) || 0));

  // Guardar primeiro. O envio é feito explicitamente a partir da listagem.

  res.status(201).json({ id: quoteId, public_token: publicToken });
});

app.post('/api/quotes/:id/send', requireAdmin, async (req,res)=>{
  const q=db.prepare('SELECT id,status FROM quotes WHERE id=?').get(req.params.id);
  if(!q)return res.status(404).json({error:'Orçamento não encontrado'});
  const out=await sendQuoteEmail(q.id,'quote_sent');
  if(!out?.sent)return res.status(502).json({error:out?.error||'Não foi possível enviar o orçamento.'});
  res.json({ok:true,public_token:out.public_token,email_status:out.status||'sent'});
});

app.get('/api/quotes/:id/payments', requireAdmin, (req,res)=>{
  res.json(db.prepare('SELECT * FROM quote_payments WHERE quote_id=? ORDER BY paid_at DESC,id DESC').all(req.params.id));
});

app.post('/api/quotes/:id/payments', requireAdmin, (req,res)=>{
  const q=db.prepare('SELECT id,status FROM quotes WHERE id=?').get(req.params.id);
  if(!q)return res.status(404).json({error:'Orçamento não encontrado'});
  if(q.status!=='accepted')return res.status(409).json({error:'Só pode registar pagamentos depois do orçamento ser aceite.'});
  const amount=Number(req.body?.amount||0);
  if(!Number.isFinite(amount)||amount<=0)return res.status(400).json({error:'Indique um valor de pagamento válido.'});
  const paidAt=String(req.body?.paid_at||'').trim()||null;
  const method=String(req.body?.method||'').trim()||null;
  const note=String(req.body?.note||'').trim()||null;
  const cents=Math.round(amount*100);
  if(!Number.isSafeInteger(cents)||cents<=0)return res.status(400).json({error:'Indique um valor de pagamento válido.'});
  const result=db.transaction(()=>{
    const subtotal=Number(db.prepare('SELECT COALESCE(SUM(amount),0) s FROM quote_items WHERE quote_id=?').get(q.id).s);
    const total=Math.round((subtotal+Number((subtotal*IVA_RATE).toFixed(2)))*100);
    const paid=Math.round(Number(db.prepare('SELECT COALESCE(SUM(amount),0) s FROM quote_payments WHERE quote_id=?').get(q.id).s)*100);
    if(cents>Math.max(0,total-paid))return null;
    return db.prepare(`INSERT INTO quote_payments(quote_id,amount,paid_at,method,note)
      VALUES(?,?,COALESCE(?,datetime('now')),?,?)`).run(q.id,cents/100,paidAt,method,note);
  })();
  if(!result)return res.status(409).json({error:'O pagamento excede o saldo em falta do orçamento.'});
  res.status(201).json({id:Number(result.lastInsertRowid)});
});

app.delete('/api/quotes/:quoteId/payments/:paymentId', requireAdmin, (req,res)=>{
  db.prepare('DELETE FROM quote_payments WHERE id=? AND quote_id=?').run(req.params.paymentId,req.params.quoteId);
  res.json({ok:true});
});

app.patch('/api/quotes/:id', requireAuth, (req, res) => {
  const q = db.prepare(
    `SELECT q.*, u.name client_name, u.email client_email, u.company client_company
       FROM quotes q JOIN users u ON u.id=q.user_id WHERE q.id=?`
  ).get(req.params.id);
  if (!q) return res.status(404).json({ error: 'Orçamento não encontrado' });
  if (req.user.role !== 'admin' && q.user_id !== req.user.id) return res.status(403).json({ error: 'Sem permissão' });
  const { status, number, title, description, valid_until, user_id, items, rejection_reason } = req.body || {};

  // Cliente só pode aceitar ou rejeitar
  if (req.user.role !== 'admin') {
    if (!['accepted','rejected'].includes(status)) return res.status(400).json({ error: 'Estado inválido' });
    if (status === 'rejected' && (!rejection_reason || !rejection_reason.trim())) {
      return res.status(400).json({ error: 'Indique o motivo da rejeição.' });
    }
    db.prepare(
      `UPDATE quotes
          SET status=?, rejection_reason=?, responded_at=datetime('now'), seen_by_admin_at=NULL
        WHERE id=?`
    ).run(status, status === 'rejected' ? rejection_reason.trim() : null, req.params.id);

    // Notifica todos os admins
    try {
      const admins = db.prepare(`SELECT id, name, email FROM users WHERE role='admin'`).all();
      const clientLabel = q.client_company ? `${q.client_name} · ${q.client_company}` : q.client_name;
      for (const a of admins) {
        const tpl = T.quoteResponded(a.name, clientLabel, q.title, q.number, status, status === 'rejected' ? rejection_reason.trim() : null);
        deliver(db, {
          to: a.email, subject: tpl.subject, body: tpl.body, html: tpl.html,
          user_id: a.id, kind: 'quote_response', force: true,
        });
      }
    } catch (e) { console.warn('quoteResponded notify:', e.message); }

    return res.json({ ok: true });
  }

  // Admin — pode alterar tudo
  if (status && !['accepted','rejected','draft','sent','revised'].includes(status)) {
    return res.status(400).json({ error: 'Estado inválido' });
  }
  if (number && number !== q.number) {
    const dup = db.prepare(`SELECT id FROM quotes WHERE number=? AND id<>?`).get(number, req.params.id);
    if (dup) return res.status(409).json({ error: 'Já existe outro orçamento com este número' });
  }

  /* Lógica automática de revisão:
     - Se o orçamento já estava num estado vivo (sent/accepted/rejected/revised)
       e o admin guardou alterações (sem escolher draft/accepted/rejected manualmente)
     - Promover a 'revised', limpar resposta anterior, atualizar sent_at, notificar cliente.
  */
  const wasLive = ['sent','accepted','rejected','revised'].includes(q.status);
  const adminChoseTerminal = ['draft','accepted','rejected'].includes(status);
  const triggerRevision = wasLive && !adminChoseTerminal;

  let finalStatus = status ?? q.status;
  if (triggerRevision) finalStatus = 'revised';

  // Atualiza orçamento. Se houver revisão, refresca sent_at e limpa estado da resposta anterior.
  if (triggerRevision) {
    db.prepare(
      `UPDATE quotes SET
         status=?,
         number=COALESCE(?, number),
         title=COALESCE(?, title),
         description=COALESCE(?, description),
         valid_until=COALESCE(?, valid_until),
         user_id=COALESCE(?, user_id),
         rejection_reason=NULL,
         responded_at=NULL,
         seen_by_admin_at=NULL,
         sent_at=datetime('now')
       WHERE id=?`
    ).run(
      finalStatus, number ?? null, title ?? null,
      description ?? null,
      valid_until ?? null, user_id ?? null, req.params.id
    );
  } else {
    db.prepare(
      `UPDATE quotes SET
         status=COALESCE(?, status),
         number=COALESCE(?, number),
         title=COALESCE(?, title),
         description=COALESCE(?, description),
         valid_until=COALESCE(?, valid_until),
         user_id=COALESCE(?, user_id)
       WHERE id=?`
    ).run(
      status ?? null, number ?? null, title ?? null,
      description ?? null,
      valid_until ?? null, user_id ?? null, req.params.id
    );
  }

  if (Array.isArray(items)) {
    db.prepare(`DELETE FROM quote_items WHERE quote_id=?`).run(req.params.id);
    const insertItem = db.prepare(
      `INSERT INTO quote_items (quote_id, label, detail, amount) VALUES (?, ?, ?, ?)`
    );
    items.forEach(it => insertItem.run(req.params.id, it.label, it.detail || '', Number(it.amount) || 0));
  }

  // Notifica destinatário quando o orçamento foi revisto — para prospects, usa o link público
  if (triggerRevision) {
    try {
      const subtotal = db.prepare(
        `SELECT COALESCE(SUM(amount),0) s FROM quote_items WHERE quote_id=?`
      ).get(req.params.id).s;
      const iva = +(subtotal * IVA_RATE).toFixed(2);
      const total = +(subtotal + iva).toFixed(2);
      const fresh = db.prepare(
        `SELECT q.title, q.number, q.valid_until, q.public_token,
                u.name client_name, u.email client_email, u.is_prospect
           FROM quotes q JOIN users u ON u.id=q.user_id WHERE q.id=?`
      ).get(req.params.id);
      if (fresh && fresh.client_email) {
        // Se for prospect e ainda não tiver token, gera-o agora.
        let publicToken = fresh.public_token;
        if (fresh.is_prospect === 1 && !publicToken) {
          publicToken = crypto.randomBytes(24).toString('base64url');
          db.prepare(`UPDATE quotes SET public_token=? WHERE id=?`).run(publicToken, req.params.id);
        }
        const tpl = (fresh.is_prospect === 1 && publicToken)
          ? T.quoteSentProspect(fresh.client_name, fresh.title, fresh.number,
                                subtotal, iva, total, fmtIsoDate(fresh.valid_until), publicToken)
          : T.quoteResent(fresh.client_name, fresh.title, fresh.number,
                          subtotal, iva, total, fmtIsoDate(fresh.valid_until));
        deliver(db, {
          to: fresh.client_email, subject: tpl.subject, body: tpl.body, html: tpl.html,
          user_id: q.user_id, kind: 'quote_revised',
          force: fresh.is_prospect === 1,
        });
      }
    } catch (e) { console.warn('quoteRevised notify:', e.message); }
  }

  res.json({ ok: true, revised: !!triggerRevision });
});

// Reenviar orçamento (transforma um rejected/accepted/draft em 'sent' de novo,
// limpa motivo de rejeição e notifica o cliente).
app.post('/api/quotes/:id/resend', requireAdmin, async (req, res) => {
  const q = db.prepare(
    `SELECT q.*, u.name client_name, u.email client_email, u.is_prospect
       FROM quotes q JOIN users u ON u.id=q.user_id WHERE q.id=?`
  ).get(req.params.id);
  if (!q) return res.status(404).json({ error: 'Orçamento não encontrado' });

  // Para prospects, garantir que existe um public_token (se ainda não tiver, gerar agora).
  let publicToken = q.public_token;
  if (q.is_prospect === 1 && !publicToken) {
    publicToken = crypto.randomBytes(24).toString('base64url');
    db.prepare(`UPDATE quotes SET public_token=? WHERE id=?`).run(publicToken, q.id);
  }

  // Se foi rejeitado, faz reset completo (volta a 'sent', limpa motivo). Caso contrário,
  // apenas atualiza o sent_at — o estado e a resposta anterior ficam intactos.
  if (q.status === 'rejected') {
    db.prepare(
      `UPDATE quotes
          SET status='sent',
              rejection_reason=NULL,
              responded_at=NULL,
              seen_by_admin_at=NULL,
              sent_at=datetime('now')
        WHERE id=?`
    ).run(q.id);
  } else {
    db.prepare(`UPDATE quotes SET sent_at=datetime('now') WHERE id=?`).run(q.id);
  }

  const delivery=await sendQuoteEmail(q.id,'quote_resent');
  if(!delivery?.sent)return res.status(502).json({error:delivery?.error||'Não foi possível reenviar o orçamento.'});

  res.json({ ok: true });
});

/* ================================================================
   ORÇAMENTOS — endpoints públicos (sem autenticação)
   Permite a um prospect aceder ao seu orçamento e responder, apenas
   através do token enviado por email. O token é único por orçamento.
   ================================================================ */

function loadPublicQuote(token) {
  const q = db.prepare(
    `SELECT q.*, u.name client_name, u.company client_company,
            (SELECT COALESCE(SUM(amount),0) FROM quote_items WHERE quote_id=q.id) subtotal
       FROM quotes q JOIN users u ON u.id=q.user_id
      WHERE q.public_token = ?`
  ).get(token);
  if (!q) return null;
  const items = db.prepare(`SELECT id, label, detail, amount FROM quote_items WHERE quote_id=? ORDER BY id`).all(q.id);
  const iva = +(q.subtotal * IVA_RATE).toFixed(2);
  const total = +(q.subtotal + iva).toFixed(2);
  return { ...q, items, iva, total };
}

app.get('/api/public/quotes/:token', (req, res) => {
  const q = loadPublicQuote(req.params.token);
  if (!q) return res.status(404).json({ error: 'Orçamento não encontrado ou ligação expirada.' });

  const isPreview = String(req.query?.preview||'') === '1';

  // Regista apenas visitas reais do cliente. O preview do admin não conta.
  try {
    if (!isPreview) {
    const isFirstView = !q.first_viewed_at;
    db.prepare(
      `UPDATE quotes
          SET first_viewed_at = COALESCE(first_viewed_at, datetime('now')),
              last_viewed_at = datetime('now'),
              view_count = view_count + 1
        WHERE id = ?`
    ).run(q.id);

    if (isFirstView) {
      try {
        const fresh = db.prepare(
          `SELECT q.title, q.number, u.name client_name, u.company client_company
             FROM quotes q JOIN users u ON u.id = q.user_id WHERE q.id = ?`
        ).get(q.id);
        const admins = db.prepare(`SELECT id, name, email FROM users WHERE role='admin'`).all();
        const clientLabel = fresh && fresh.client_company
          ? `${fresh.client_name} · ${fresh.client_company}`
          : (fresh ? fresh.client_name : 'Prospect');
        for (const a of admins) {
          const tpl = T.quoteFirstViewed
            ? T.quoteFirstViewed(a.name, clientLabel, fresh.title, fresh.number)
            : null;
          if (tpl) {
            deliver(db, {
              to: a.email, subject: tpl.subject, body: tpl.body, html: tpl.html,
              user_id: a.id, kind: 'quote_first_view', force: true,
            });
          }
        }
      } catch (e) { console.warn('quoteFirstViewed notify:', e.message); }
    }
    }
  } catch (e) { console.warn('public quote view tracking:', e.message); }

  // Não revela emails internos nem informação além do estritamente necessário
  res.json({
    id: q.id,
    number: q.number,
    title: q.title,
    description: q.description,
    sent_at: q.sent_at,
    valid_until: q.valid_until,
    status: q.status,
    rejection_reason: q.rejection_reason,
    responded_at: q.responded_at,
    client_name: q.client_name,
    client_company: q.client_company,
    items: q.items,
    subtotal: q.subtotal,
    iva: q.iva,
    total: q.total,
  });
});

app.post('/api/public/quotes/:token/respond', (req, res) => {
  const { status, rejection_reason } = req.body || {};
  if (!['accepted','rejected'].includes(status)) return res.status(400).json({ error: 'Estado inválido' });
  if (status === 'rejected' && (!rejection_reason || !rejection_reason.trim())) {
    return res.status(400).json({ error: 'Indique o motivo da rejeição.' });
  }

  const q = db.prepare(
    `SELECT q.*, u.name client_name, u.company client_company, u.email client_email
       FROM quotes q JOIN users u ON u.id=q.user_id
      WHERE q.public_token = ?`
  ).get(req.params.token);
  if (!q) return res.status(404).json({ error: 'Orçamento não encontrado ou ligação expirada.' });

  // Só pode responder a orçamentos vivos (sent ou revised), não a já decididos
  if (!['sent','revised'].includes(q.status)) {
    return res.status(409).json({ error: 'Este orçamento já foi respondido.' });
  }

  db.prepare(
    `UPDATE quotes
        SET status=?, rejection_reason=?, responded_at=datetime('now'), seen_by_admin_at=NULL
      WHERE id=?`
  ).run(status, status === 'rejected' ? rejection_reason.trim() : null, q.id);

  // Notifica todos os admins
  try {
    const admins = db.prepare(`SELECT id, name, email FROM users WHERE role='admin'`).all();
    const clientLabel = q.client_company ? `${q.client_name} · ${q.client_company}` : q.client_name;
    for (const a of admins) {
      const tpl = T.quoteResponded(a.name, clientLabel, q.title, q.number, status, status === 'rejected' ? rejection_reason.trim() : null);
      deliver(db, {
        to: a.email, subject: tpl.subject, body: tpl.body, html: tpl.html,
        user_id: a.id, kind: 'quote_response', force: true,
      });
    }
  } catch (e) { console.warn('quoteResponded (public) notify:', e.message); }

  res.json({ ok: true });
});

/* ================================================================
   FATURAS
   ================================================================ */
app.get('/api/invoices', requireAuth, (req, res) => {
  const where = req.user.role === 'admin' ? '' : 'WHERE i.user_id=?';
  const params = req.user.role === 'admin' ? [] : [req.user.id];
  res.json(db.prepare(
    `SELECT i.*, u.name client_name, u.company client_company FROM invoices i JOIN users u ON u.id=i.user_id ${where}
      ORDER BY i.issued_at DESC`
  ).all(...params));
});

app.post('/api/invoices', requireAdmin, (req, res) => {
  const { number, user_id, description, amount, status } = req.body || {};
  if (!number || !user_id || !description) return res.status(400).json({ error: 'Campos obrigatórios em falta' });
  const info = db.prepare(
    `INSERT INTO invoices (number, user_id, description, amount, status) VALUES (?, ?, ?, ?, ?)`
  ).run(number, user_id, description, amount || 0, status || 'pending');
  res.status(201).json({ id: info.lastInsertRowid });
});

/* ================================================================
   NOTAS (admin privado sobre cada cliente)
   ================================================================ */
app.get('/api/notes/:user_id', requireAdmin, (req, res) => {
  res.json(db.prepare(
    `SELECT n.*, u.name author_name FROM notes n JOIN users u ON u.id=n.author_id
      WHERE n.about_user_id=? ORDER BY n.created_at DESC`
  ).all(req.params.user_id));
});

app.post('/api/notes', requireAdmin, (req, res) => {
  const { about_user_id, body } = req.body || {};
  if (!about_user_id || !body) return res.status(400).json({ error: 'about_user_id e body obrigatórios' });
  const info = db.prepare(
    `INSERT INTO notes (about_user_id, author_id, body) VALUES (?, ?, ?)`
  ).run(about_user_id, req.user.id, body);
  res.status(201).json({ id: info.lastInsertRowid });
});

app.delete('/api/notes/:id', requireAdmin, (req, res) => {
  db.prepare(`DELETE FROM notes WHERE id=?`).run(req.params.id);
  res.json({ ok: true });
});

/* ================================================================
   POSTS SOCIAIS (calendário)
   ================================================================ */
app.get('/api/social-posts', requireAuth, requireClientPermission('calendar_view'), (req, res) => {
  const { month, user_id } = req.query; // month = YYYY-MM
  const monthPrefix = month ? `${month}-%` : '%';
  if (req.user.role === 'admin') {
    const params = [monthPrefix];
    let where = `WHERE sp.date LIKE ?`;
    if (user_id) { where += ` AND sp.user_id=?`; params.push(user_id); }
    return res.json(db.prepare(
      `SELECT sp.*, u.name client_name, u.company client_company
         FROM social_posts sp JOIN users u ON u.id=sp.user_id ${where} ORDER BY sp.date`
    ).all(...params));
  }
  const ownerId=clientOwnerId(req.user.id);
  res.json(db.prepare(
    `SELECT * FROM social_posts WHERE user_id=? AND date LIKE ? ORDER BY date`
  ).all(ownerId, monthPrefix));
});

app.post('/api/social-posts', requireAuth, async (req, res) => {
  const { user_id, network, date, text, inspiration, story, status } = req.body || {};
  if(req.user.role!=='admin'&&!clientCan(req.user.id,'calendar_create')) return res.status(403).json({error:'Sem permissão para criar conteúdos.'});
  const targetUserId=req.user.role==='admin'?Number(user_id||0):clientOwnerId(req.user.id);
  if (!targetUserId || !date || !text) return res.status(400).json({ error: 'Campos obrigatórios em falta' });
  const finalNetwork = network || 'instagram';
  const info = db.prepare(
    `INSERT INTO social_posts (user_id, network, date, text, inspiration, story, status) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(targetUserId, finalNetwork, date, text, inspiration || null, story || null, status || 'draft');
  await calendarSheets.notifyPostChanged(Number(info.lastInsertRowid),'upsert');
  res.status(201).json({ id: info.lastInsertRowid });
});

app.patch('/api/social-posts/:id', requireAuth, async (req, res) => {
  const post = db.prepare(`SELECT * FROM social_posts WHERE id=?`).get(req.params.id);
  if (!post) return res.status(404).json({ error: 'Post não encontrado' });
  if(req.user.role!=='admin'){
    if(!clientCan(req.user.id,'calendar_edit')) return res.status(403).json({error:'Sem permissão para editar conteúdos.'});
    if(Number(post.user_id)!==clientOwnerId(req.user.id)) return res.status(403).json({error:'Sem permissão'});
  }
  const { network, date, text, inspiration, story, status, client_suggestion } = req.body || {};
  db.prepare(
    `UPDATE social_posts SET
       network=COALESCE(?, network), date=COALESCE(?, date),
       text=COALESCE(?, text),
       inspiration=?,
       story=?,
       status=COALESCE(?, status),
       client_suggestion=COALESCE(?, client_suggestion)
     WHERE id=?`
  ).run(network ?? null, date ?? null, text ?? null,
        inspiration === undefined ? post.inspiration : (inspiration || null),
        story === undefined ? post.story : (story || null),
        status ?? null,
        client_suggestion === undefined ? null : client_suggestion,
        req.params.id);
  await calendarSheets.notifyPostChanged(Number(req.params.id),'upsert');
  const savedPost=db.prepare('SELECT id,user_id,date,status FROM social_posts WHERE id=?').get(req.params.id);
  res.json({ ok: true, ...savedPost });
});

// Cliente envia sugestão de alteração — não altera o post em si
app.post('/api/social-posts/:id/suggestion', requireAuth, (req, res) => {
  const post = db.prepare(`SELECT * FROM social_posts WHERE id=?`).get(req.params.id);
  if (!post) return res.status(404).json({ error: 'Post não encontrado' });
  if (req.user.role !== 'admin' && Number(post.user_id) !== clientOwnerId(req.user.id)) {
    return res.status(403).json({ error: 'Sem permissão' });
  }
  const { suggestion } = req.body || {};
  if (!suggestion || !String(suggestion).trim()) {
    return res.status(400).json({ error: 'Sugestão vazia' });
  }
  db.prepare(`UPDATE social_posts SET client_suggestion=? WHERE id=?`)
    .run(String(suggestion).trim(), req.params.id);
  // Notifica a equipa DUIT
  const admin = db.prepare(`SELECT email FROM users WHERE role='admin' LIMIT 1`).get();
  if (admin) {
    deliver(db, {
      to: admin.email,
      subject: `Sugestão de alteração — post ${post.date}`,
      body: `O cliente enviou uma sugestão para o post de ${post.date}:\n\n"${suggestion}"\n\nPost original: ${post.text}`,
      user_id: post.user_id,
      kind: 'post_suggestion',
    });
  }
  res.json({ ok: true });
});

app.delete('/api/social-posts/:id', requireAuth, async (req, res) => {
  const post=db.prepare('SELECT * FROM social_posts WHERE id=?').get(req.params.id);
  if(!post)return res.status(404).json({error:'Post não encontrado'});
  if(req.user.role!=='admin'){
    if(!clientCan(req.user.id,'calendar_delete'))return res.status(403).json({error:'Sem permissão para apagar conteúdos.'});
    if(Number(post.user_id)!==clientOwnerId(req.user.id))return res.status(403).json({error:'Sem permissão'});
  }
  await calendarSheets.notifyPostChanged(Number(req.params.id),'delete');
  db.prepare(`DELETE FROM social_posts WHERE id=?`).run(req.params.id);
  res.json({ ok: true });
});

// Bulk delete: apaga todos os posts de um cliente num dado mês
app.post('/api/social-posts/bulk-delete', requireAdmin, (req, res) => {
  const { user_id, month, keep } = req.body || {}; // keep: 'published' | 'all' (apaga tudo)
  if (!user_id || !month) return res.status(400).json({ error: 'user_id e month (YYYY-MM) obrigatórios' });
  let sql = `DELETE FROM social_posts WHERE user_id=? AND date LIKE ?`;
  const params = [user_id, `${month}-%`];
  if (keep === 'published') sql += ` AND status != 'published'`;
  const info = db.prepare(sql).run(...params);
  const user = db.prepare(`SELECT * FROM users WHERE id=?`).get(user_id);
  if (user) {
    const tpl = T.postsCleared(user.name, month);
    deliver(db, { to: user.email, subject: tpl.subject, body: tpl.body, html: tpl.html, user_id, kind: 'posts_cleared' });
  }
  res.json({ ok: true, deleted: info.changes });
});

// Bulk generate: cria posts vazios (rascunho) num mês com base em posts/semana e dias da semana
// body: { user_id, month:'YYYY-MM', network:'instagram|facebook|linkedin',
//         posts_per_week: 1..7, weekdays: [1..7] opcional (1=Seg, 7=Dom),
//         skip_existing: true|false }
app.post('/api/social-posts/bulk-generate', requireAdmin, (req, res) => {
  const { user_id, month, network, posts_per_week, weekdays, skip_existing } = req.body || {};
  if (!user_id || !month || !network) {
    return res.status(400).json({ error: 'user_id, month (YYYY-MM) e network obrigatórios' });
  }
  const ppw = Math.min(7, Math.max(1, Number(posts_per_week) || 1));
  const validNet = ['instagram','facebook','linkedin'];
  if (!validNet.includes(network)) return res.status(400).json({ error: 'Rede inválida' });
  const [y, m] = month.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return res.status(400).json({ error: 'Mês inválido (YYYY-MM)' });

  // Organizar dias do mês em semanas ISO (segunda-feira como início)
  const daysInMonth = new Date(y, m, 0).getDate();
  const weeks = []; let currentWeek = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(y, m - 1, d);
    const iso = String(d).padStart(2,'0');
    const dateStr = `${y}-${String(m).padStart(2,'0')}-${iso}`;
    // JS: 0=Dom..6=Sáb → normalizar para 1=Seg..7=Dom
    const js = dt.getDay();
    const wd = js === 0 ? 7 : js;
    currentWeek.push({ dateStr, wd });
    if (wd === 7) { weeks.push(currentWeek); currentWeek = []; }
  }
  if (currentWeek.length) weeks.push(currentWeek);

  // Selecionar dias
  const chosenDays = new Set(Array.isArray(weekdays) ? weekdays.map(Number).filter(n => n >= 1 && n <= 7) : []);
  const dates = [];
  for (const week of weeks) {
    if (chosenDays.size > 0) {
      const picks = week.filter(d => chosenDays.has(d.wd)).slice(0, ppw);
      picks.forEach(d => dates.push(d.dateStr));
    } else {
      // Aleatório: escolher ppw dias distintos dentro da semana
      const pool = [...week];
      const picks = [];
      while (picks.length < ppw && pool.length) {
        const i = Math.floor(Math.random() * pool.length);
        picks.push(pool.splice(i, 1)[0]);
      }
      picks.sort((a,b) => a.dateStr.localeCompare(b.dateStr))
           .forEach(d => dates.push(d.dateStr));
    }
  }

  // Evitar duplicar se já existe algo nesse dia (opcional)
  const existing = new Set(
    db.prepare(`SELECT date FROM social_posts WHERE user_id=? AND date LIKE ?`)
      .all(user_id, `${month}-%`)
      .map(r => r.date)
  );

  const insert = db.prepare(
    `INSERT INTO social_posts (user_id, network, date, text, status) VALUES (?, ?, ?, ?, 'draft')`
  );
  const txn = db.transaction((list) => {
    let created = 0;
    for (const date of list) {
      if (skip_existing && existing.has(date)) continue;
      insert.run(user_id, network, date, '');
      created++;
    }
    return created;
  });
  const created = txn(dates);

  res.json({ ok: true, created, planned: dates.length });
});

/* ================================================================
   META ADS — vocabulários geríveis pelo admin (dropdowns dinâmicos)
   ================================================================ */
const AD_VOCAB_CATEGORIES = ['produto','objetivo','publico','segmentacao','formato','pais','temperatura'];

app.get('/api/ad-vocabularies', requireAdmin, (req, res) => {
  const rows = db.prepare(
    `SELECT id, category, value, sort_order FROM ad_vocabularies ORDER BY category, sort_order, value`
  ).all();
  const grouped = {};
  for (const cat of AD_VOCAB_CATEGORIES) grouped[cat] = [];
  for (const r of rows) {
    if (!grouped[r.category]) grouped[r.category] = [];
    grouped[r.category].push(r);
  }
  res.json(grouped);
});

app.post('/api/ad-vocabularies', requireAdmin, (req, res) => {
  const { category, value } = req.body || {};
  if (!category || !value) return res.status(400).json({ error: 'Categoria e valor obrigatórios.' });
  if (!AD_VOCAB_CATEGORIES.includes(category)) return res.status(400).json({ error: 'Categoria inválida.' });
  const trim = value.trim();
  if (!trim) return res.status(400).json({ error: 'Valor não pode ser vazio.' });
  const max = db.prepare(`SELECT COALESCE(MAX(sort_order),0)+1 AS n FROM ad_vocabularies WHERE category=?`).get(category).n;
  try {
    const info = db.prepare(
      `INSERT INTO ad_vocabularies (category, value, sort_order) VALUES (?, ?, ?)`
    ).run(category, trim, max);
    res.status(201).json({ id: info.lastInsertRowid });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return res.status(409).json({ error: 'Esse valor já existe nesta categoria.' });
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/ad-vocabularies/:id', requireAdmin, (req, res) => {
  const info = db.prepare(`DELETE FROM ad_vocabularies WHERE id=?`).run(req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'Entrada não encontrada.' });
  res.json({ ok: true });
});

// Repor vocabulários para os valores predefinidos (apaga tudo e ressemeia).
app.post('/api/ad-vocabularies/reset', requireAdmin, (req, res) => {
  const defaults = db.AD_VOCAB_DEFAULTS || {};
  const insert = db.prepare(`INSERT INTO ad_vocabularies (category, value, sort_order) VALUES (?, ?, ?)`);
  const tx = db.transaction(() => {
    db.prepare(`DELETE FROM ad_vocabularies`).run();
    for (const [cat, vals] of Object.entries(defaults)) {
      vals.forEach((v, i) => insert.run(cat, v, i));
    }
  });
  tx();
  res.json({ ok: true });
});

/* ================================================================
   META ADS — campanhas, conjuntos e anúncios, com estatísticas
   ================================================================ */

// Constrói a nomenclatura de uma campanha no estilo do Excel original.
function buildCampaignNomenclature(c) {
  return [
    c.empresa,
    c.area,
    `${c.produto} | ${c.ref_year}-${c.ref_month}-${c.ref_day} | ${c.objetivo} | ${c.budget || 0} | ${capitalize(c.temperatura)} | ${c.country || ''}`,
  ].filter(Boolean).join(' ::. ');
}
function buildSetNomenclature(s) {
  return `${s.ref_year}-${s.ref_month}-${s.ref_day} | ${s.audience_name} | ${s.segmentation}`;
}
function buildAdNomenclature(a) {
  return `${a.formato} | ${a.ref_year}-${a.ref_month}-${a.ref_day} | ${a.variacao}`;
}
function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }

function loadCampaignFull(campaignId) {
  const c = db.prepare(
    `SELECT ac.*, u.name client_name, u.company client_company
       FROM ad_campaigns ac JOIN users u ON u.id = ac.user_id
      WHERE ac.id = ?`
  ).get(campaignId);
  if (!c) return null;
  c.empresa = c.client_company || c.client_name;
  const sets = db.prepare(`SELECT * FROM ad_sets WHERE campaign_id = ? ORDER BY id`).all(campaignId);
  for (const s of sets) {
    s.ads = db.prepare(`SELECT * FROM ad_creatives WHERE ad_set_id = ? ORDER BY id`).all(s.id);
    s.nomenclature = buildSetNomenclature(s);
    for (const a of s.ads) a.nomenclature = buildAdNomenclature(a);
  }
  return {
    ...c,
    nomenclature: buildCampaignNomenclature(c),
    sets,
  };
}

// Auto-desativa campanhas cuja data fim já passou (corre na listagem).
function autoDeactivateExpiredCampaigns() {
  try {
    db.prepare(
      `UPDATE ad_campaigns
          SET status = 'inactive'
        WHERE status = 'active'
          AND ends_at IS NOT NULL
          AND date(ends_at) < date('now','localtime')`
    ).run();
  } catch (e) { console.warn('autoDeactivate campaigns:', e.message); }
}

// Lista de campanhas para o admin
app.get('/api/ad-campaigns', requireAdmin, (req, res) => {
  autoDeactivateExpiredCampaigns();
  const rows = db.prepare(
    `SELECT ac.*, u.name client_name, u.company client_company,
            (SELECT COUNT(*) FROM ad_sets s WHERE s.campaign_id = ac.id) AS set_count,
            (SELECT COUNT(*) FROM ad_creatives c
               JOIN ad_sets s ON s.id = c.ad_set_id
              WHERE s.campaign_id = ac.id) AS ad_count
       FROM ad_campaigns ac
       JOIN users u ON u.id = ac.user_id
      ORDER BY ac.ref_year DESC, ac.ref_month DESC, ac.ref_day DESC, ac.id DESC`
  ).all();
  res.json(rows.map(c => ({
    ...c,
    empresa: c.client_company || c.client_name,
    nomenclature: buildCampaignNomenclature({ ...c, empresa: c.client_company || c.client_name }),
  })));
});

app.get('/api/ad-campaigns/:id', requireAdmin, (req, res) => {
  const full = loadCampaignFull(Number(req.params.id));
  if (!full) return res.status(404).json({ error: 'Campanha não encontrada.' });
  res.json(full);
});

app.post('/api/ad-campaigns', requireAdmin, (req, res) => {
  const { user_id, produto, area, objetivo, temperatura, country,
          ref_year, ref_month, ref_day, budget, starts_at, ends_at, notes } = req.body || {};
  if (!user_id || !produto || !objetivo) {
    return res.status(400).json({ error: 'Cliente, produto e objetivo obrigatórios.' });
  }
  const now = new Date();
  const info = db.prepare(
    `INSERT INTO ad_campaigns
       (user_id, produto, area, objetivo, temperatura, country,
        ref_year, ref_month, ref_day, budget, starts_at, ends_at, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    user_id, produto.trim(), area ? String(area).trim() : null, objetivo.trim(),
    temperatura || 'morno',
    country || 'Portugal',
    Number(ref_year) || now.getFullYear(),
    Number(ref_month) || (now.getMonth()+1),
    Number(ref_day) || now.getDate(),
    Number(budget) || 0,
    starts_at || null, ends_at || null,
    notes || null
  );
  res.status(201).json({ id: info.lastInsertRowid });
});

app.patch('/api/ad-campaigns/:id', requireAdmin, (req, res) => {
  const c = db.prepare(`SELECT id FROM ad_campaigns WHERE id=?`).get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Campanha não encontrada.' });
  const { produto, area, objetivo, temperatura, country,
          ref_year, ref_month, ref_day, budget, starts_at, ends_at,
          impressions, clicks, ctr, cpc, spent, notes } = req.body || {};

  // Auto-cálculo de CTR e CPC quando não vêm preenchidos
  let finalCtr = ctr;
  if ((ctr === undefined || ctr === null || ctr === '') &&
      impressions && clicks) {
    finalCtr = +((Number(clicks) / Number(impressions)) * 100).toFixed(2);
  }
  let finalCpc = cpc;
  if ((cpc === undefined || cpc === null || cpc === '') &&
      spent && clicks) {
    finalCpc = +(Number(spent) / Number(clicks)).toFixed(2);
  }

  db.prepare(
    `UPDATE ad_campaigns SET
       produto = COALESCE(?, produto),
       area = ?,
       objetivo = COALESCE(?, objetivo),
       temperatura = COALESCE(?, temperatura),
       country = COALESCE(?, country),
       ref_year = COALESCE(?, ref_year),
       ref_month = COALESCE(?, ref_month),
       ref_day = COALESCE(?, ref_day),
       budget = COALESCE(?, budget),
       starts_at = ?,
       ends_at = ?,
       impressions = ?,
       clicks = ?,
       ctr = ?,
       cpc = ?,
       spent = ?,
       notes = ?,
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    produto ?? null, area === undefined ? null : (area || null), objetivo ?? null,
    temperatura ?? null,
    country ?? null,
    ref_year ?? null, ref_month ?? null, ref_day ?? null,
    budget === undefined ? null : Number(budget),
    starts_at || null, ends_at || null,
    impressions === undefined || impressions === '' ? null : Number(impressions),
    clicks === undefined || clicks === '' ? null : Number(clicks),
    finalCtr === undefined || finalCtr === '' ? null : Number(finalCtr),
    finalCpc === undefined || finalCpc === '' ? null : Number(finalCpc),
    spent === undefined || spent === '' ? null : Number(spent),
    notes ?? null,
    req.params.id
  );
  res.json({ ok: true });
});

app.delete('/api/ad-campaigns/:id', requireAdmin, (req, res) => {
  const info = db.prepare(`DELETE FROM ad_campaigns WHERE id=?`).run(req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'Campanha não encontrada.' });
  res.json({ ok: true });
});

// Alterna manualmente o estado (Ativa / Inativa).
app.post('/api/ad-campaigns/:id/toggle-status', requireAdmin, (req, res) => {
  const c = db.prepare(`SELECT id, status FROM ad_campaigns WHERE id=?`).get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Campanha não encontrada.' });
  const next = c.status === 'active' ? 'inactive' : 'active';
  db.prepare(`UPDATE ad_campaigns SET status=?, updated_at=datetime('now') WHERE id=?`).run(next, c.id);
  res.json({ ok: true, status: next });
});

// Conjuntos de anúncios (ad sets)
app.post('/api/ad-sets', requireAdmin, (req, res) => {
  const { campaign_id, audience_name, segmentation, ref_year, ref_month, ref_day } = req.body || {};
  if (!campaign_id || !audience_name || !segmentation) {
    return res.status(400).json({ error: 'Campanha, público e segmentação obrigatórios.' });
  }
  const camp = db.prepare(`SELECT id, ref_year, ref_month, ref_day FROM ad_campaigns WHERE id=?`).get(campaign_id);
  if (!camp) return res.status(404).json({ error: 'Campanha não encontrada.' });
  const info = db.prepare(
    `INSERT INTO ad_sets (campaign_id, audience_name, segmentation, ref_year, ref_month, ref_day)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    campaign_id, audience_name.trim(), segmentation.trim(),
    Number(ref_year) || camp.ref_year,
    Number(ref_month) || camp.ref_month,
    Number(ref_day) || camp.ref_day,
  );
  res.status(201).json({ id: info.lastInsertRowid });
});

app.patch('/api/ad-sets/:id', requireAdmin, (req, res) => {
  const s = db.prepare(`SELECT id FROM ad_sets WHERE id=?`).get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Conjunto não encontrado.' });
  const { audience_name, segmentation, ref_year, ref_month, ref_day } = req.body || {};
  db.prepare(
    `UPDATE ad_sets SET
       audience_name=COALESCE(?, audience_name),
       segmentation=COALESCE(?, segmentation),
       ref_year=COALESCE(?, ref_year),
       ref_month=COALESCE(?, ref_month),
       ref_day=COALESCE(?, ref_day)
     WHERE id=?`
  ).run(audience_name ?? null, segmentation ?? null,
        ref_year ?? null, ref_month ?? null, ref_day ?? null,
        req.params.id);
  res.json({ ok: true });
});

app.delete('/api/ad-sets/:id', requireAdmin, (req, res) => {
  const info = db.prepare(`DELETE FROM ad_sets WHERE id=?`).run(req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'Conjunto não encontrado.' });
  res.json({ ok: true });
});

// Anúncios (criativos)
app.post('/api/ad-creatives', requireAdmin, (req, res) => {
  const { ad_set_id, formato, variacao, ref_year, ref_month, ref_day } = req.body || {};
  if (!ad_set_id || !formato) {
    return res.status(400).json({ error: 'Conjunto e formato obrigatórios.' });
  }
  const set = db.prepare(`SELECT id, ref_year, ref_month, ref_day FROM ad_sets WHERE id=?`).get(ad_set_id);
  if (!set) return res.status(404).json({ error: 'Conjunto não encontrado.' });
  const info = db.prepare(
    `INSERT INTO ad_creatives (ad_set_id, formato, variacao, ref_year, ref_month, ref_day)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    ad_set_id, formato.trim(), Number(variacao) || 1,
    Number(ref_year) || set.ref_year,
    Number(ref_month) || set.ref_month,
    Number(ref_day) || set.ref_day,
  );
  res.status(201).json({ id: info.lastInsertRowid });
});

app.patch('/api/ad-creatives/:id', requireAdmin, (req, res) => {
  const a = db.prepare(`SELECT id FROM ad_creatives WHERE id=?`).get(req.params.id);
  if (!a) return res.status(404).json({ error: 'Anúncio não encontrado.' });
  const { formato, variacao, ref_year, ref_month, ref_day, notes } = req.body || {};
  db.prepare(
    `UPDATE ad_creatives SET
       formato=COALESCE(?, formato),
       variacao=COALESCE(?, variacao),
       ref_year=COALESCE(?, ref_year),
       ref_month=COALESCE(?, ref_month),
       ref_day=COALESCE(?, ref_day),
       notes=?
     WHERE id=?`
  ).run(
    formato ?? null,
    variacao === undefined ? null : Number(variacao),
    ref_year ?? null, ref_month ?? null, ref_day ?? null,
    notes ?? null,
    req.params.id
  );
  res.json({ ok: true });
});

app.delete('/api/ad-creatives/:id', requireAdmin, (req, res) => {
  const info = db.prepare(`DELETE FROM ad_creatives WHERE id=?`).run(req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'Anúncio não encontrado.' });
  res.json({ ok: true });
});

/* ================================================================
   ANÚNCIOS — admin publica para todos os clientes verem na Home
   ================================================================ */

require('./announcement-email')(app, db, requireAdmin, { T, deliver });

// Helper para classificar o estado de um anúncio em relação ao tempo atual.
function announcementStatus(a) {
  const now = new Date().toISOString().slice(0,19).replace('T',' ');
  if (a.ends_at && a.ends_at < now) return 'expired';
  if (a.starts_at && a.starts_at > now) return 'scheduled';
  return 'active';
}

// Listagem para admin (todos os anúncios + contagens)
app.get('/api/admin/announcements', requireAdmin, (req, res) => {
  const rows = db.prepare(
    `SELECT a.*, u.name author_name,
            (SELECT COUNT(*) FROM announcement_dismissals d WHERE d.announcement_id=a.id) AS dismissed_count,
            (SELECT COUNT(*) FROM announcement_email_deliveries e WHERE e.announcement_id=a.id) AS email_attempts,
            (SELECT COUNT(*) FROM announcement_email_deliveries e WHERE e.announcement_id=a.id AND e.state='sent') AS email_sent
       FROM announcements a
       LEFT JOIN users u ON u.id = a.author_id
      ORDER BY a.created_at DESC`
  ).all();
  res.json(rows.map(a => ({ ...a, status: announcementStatus(a) })));
});

app.post('/api/admin/announcements', requireAdmin, (req, res) => {
  const { title, body, kind, starts_at, ends_at, dismissible, channel = 'app', email_subject } = req.body || {};
  if (!['app','email','both'].includes(channel)) return res.status(400).json({error:'Canal inválido.'});
  const subject = String(email_subject || '').trim();
  const heading = channel === 'email' ? subject : String(title || '').trim();
  if (!heading || !String(body || '').trim() || (channel !== 'app' && (!subject || subject.length > 160 || /[\r\n]/.test(subject)))) return res.status(400).json({error:'Preencha o título/assunto e a mensagem.'});
  const allowed = ['info','warning','success','urgent'];
  const k = allowed.includes(kind) ? kind : 'info';
  const info = db.prepare(
    `INSERT INTO announcements (title, body, kind, starts_at, ends_at, dismissible, author_id, channel, email_subject)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    heading, String(body).trim(), k,
    channel === 'email' ? null : starts_at || null, channel === 'email' ? null : ends_at || null,
    (dismissible === false || dismissible === 0) ? 0 : 1,
    req.user.id, channel, channel === 'app' ? null : subject
  );
  res.status(201).json({ id: info.lastInsertRowid });
});

app.patch('/api/admin/announcements/:id', requireAdmin, (req, res) => {
  const { title, body, kind, starts_at, ends_at, dismissible, channel, email_subject } = req.body || {};
  const a = db.prepare(`SELECT * FROM announcements WHERE id=?`).get(req.params.id);
  if (!a) return res.status(404).json({ error: 'Anúncio não encontrado.' });
  const nextChannel = channel ?? a.channel;
  const subject = String(email_subject ?? a.email_subject ?? '').trim();
  const heading = nextChannel === 'email' ? subject : String(title ?? a.title).trim();
  const content = String(body ?? a.body).trim();
  if (!['app','email','both'].includes(nextChannel) || !heading || !content || (nextChannel !== 'app' && (!subject || subject.length > 160 || /[\r\n]/.test(subject)))) return res.status(400).json({error:'Canal, título/assunto ou mensagem inválido.'});
  const attempted = db.prepare('SELECT 1 FROM announcement_email_deliveries WHERE announcement_id=? LIMIT 1').get(a.id);
  if (attempted && (nextChannel !== a.channel || subject !== a.email_subject || content !== a.body)) return res.status(409).json({error:'O conteúdo do email já tem histórico de envio. Crie um novo anúncio para o alterar.'});
  const allowed = ['info','warning','success','urgent'];
  db.prepare(
    `UPDATE announcements SET
        title=COALESCE(?, title),
        body=COALESCE(?, body),
        kind=COALESCE(?, kind),
        starts_at=?,
        ends_at=?,
        dismissible=COALESCE(?, dismissible),
        channel=?, email_subject=?, updated_at=datetime('now')
      WHERE id=?`
  ).run(
    heading,
    content,
    kind && allowed.includes(kind) ? kind : null,
    nextChannel === 'email' ? null : (starts_at === undefined ? a.starts_at : starts_at || null),
    nextChannel === 'email' ? null : (ends_at === undefined ? a.ends_at : ends_at || null),
    dismissible === undefined ? null : (dismissible ? 1 : 0),
    nextChannel, nextChannel === 'app' ? null : subject, req.params.id
  );
  res.json({ ok: true });
});

app.delete('/api/admin/announcements/:id', requireAdmin, (req, res) => {
  if (db.prepare('SELECT 1 FROM announcement_email_deliveries WHERE announcement_id=? LIMIT 1').get(req.params.id)) return res.status(409).json({error:'Não é possível apagar um anúncio com histórico de email. Termine o aviso na app através de Editar.'});
  const info = db.prepare(`DELETE FROM announcements WHERE id=?`).run(req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'Anúncio não encontrado.' });
  res.json({ ok: true });
});

// Limpa todas as dismissals de um anúncio (para o admin "reforçar" um aviso
// para quem já o tinha dispensado).
app.post('/api/admin/announcements/:id/reset-dismissals', requireAdmin, (req, res) => {
  db.prepare(`DELETE FROM announcement_dismissals WHERE announcement_id=?`).run(req.params.id);
  res.json({ ok: true });
});

// Cliente: anúncios ativos que ainda não dispensou.
app.get('/api/announcements', requireAuth, (req, res) => {
  if (req.user.role === 'admin') return res.json([]);
  const rows = db.prepare(
    `SELECT a.id, a.title, a.body, a.kind, a.dismissible, a.created_at,
            a.starts_at, a.ends_at,
            CASE WHEN d.id IS NULL THEN 0 ELSE 1 END AS dismissed
       FROM announcements a
       LEFT JOIN announcement_dismissals d
              ON d.announcement_id = a.id AND d.user_id = ?
      WHERE a.channel IN ('app','both') AND (a.starts_at IS NULL OR a.starts_at <= datetime('now'))
        AND (a.ends_at   IS NULL OR a.ends_at   >= datetime('now'))
      ORDER BY a.created_at DESC`
  ).all(req.user.id);
  // Filtra os que já foram dispensados pelo próprio cliente
  res.json(rows.filter(r => r.dismissed === 0));
});

// Cliente: dispensar um anúncio (só se for dismissible).
app.post('/api/announcements/:id/dismiss', requireAuth, (req, res) => {
  if (req.user.role === 'admin') return res.status(400).json({ error: 'Apenas clientes podem dispensar anúncios.' });
  const a = db.prepare(`SELECT id, dismissible FROM announcements WHERE id=? AND channel IN ('app','both')`).get(req.params.id);
  if (!a) return res.status(404).json({ error: 'Anúncio não encontrado.' });
  if (a.dismissible !== 1) return res.status(409).json({ error: 'Este aviso não pode ser dispensado.' });
  db.prepare(
    `INSERT OR IGNORE INTO announcement_dismissals (announcement_id, user_id) VALUES (?, ?)`
  ).run(a.id, req.user.id);
  res.json({ ok: true });
});

/* ================================================================
   NOTIFICAÇÕES (admin vê emails enviados)
   ================================================================ */
app.get('/api/notifications', requireAdmin, (req, res) => {
  res.json(db.prepare(
    `SELECT n.*, u.name user_name FROM notifications n
       LEFT JOIN users u ON u.id=n.user_id
      ORDER BY n.created_at DESC LIMIT 50`
  ).all());
});

/* ================================================================
   TICKETS
   ================================================================ */
app.get('/api/tickets', requireAuth, (req, res) => {
  if (req.user.role === 'admin') {
    return res.json(db.prepare(
      `SELECT t.*, u.name client_name, u.company client_company,
              (SELECT COUNT(*) FROM messages m WHERE m.ticket_id=t.id) message_count,
              (SELECT COUNT(*) FROM messages m
                 JOIN users u2 ON u2.id = m.user_id
                WHERE m.ticket_id=t.id AND u2.role='client' AND m.read_by_admin_at IS NULL
              ) unread_count
         FROM tickets t JOIN users u ON u.id=t.user_id
        ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END,
                 CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,
                 t.updated_at DESC`
    ).all());
  }
  if(!clientCan(req.user.id,'support_view'))return res.status(403).json({error:'Sem permissão para ver apoio.'});
  const ownerId=clientOwnerId(req.user.id);
  res.json(db.prepare(
    `SELECT t.*,
            (SELECT COUNT(*) FROM messages m WHERE m.ticket_id=t.id) message_count,
            (SELECT COUNT(*) FROM messages m
               JOIN users u2 ON u2.id = m.user_id
              WHERE m.ticket_id=t.id AND u2.role='admin' AND m.read_by_client_at IS NULL
            ) unread_count
       FROM tickets t WHERE t.user_id=? ORDER BY t.updated_at DESC`
  ).all(ownerId));
});

app.post('/api/tickets', requireAuth, (req, res) => {
  const { subject, priority, body } = req.body || {};
  if (!subject || !body) return res.status(400).json({ error: 'Assunto e mensagem obrigatórios' });
  if(req.user.role!=='admin'&&!clientCan(req.user.id,'support_create'))return res.status(403).json({error:'Sem permissão para criar pedidos de apoio.'});
  const userId = req.user.role === 'admin' ? (req.body.user_id || req.user.id) : clientOwnerId(req.user.id);
  const t = db.prepare(
    `INSERT INTO tickets (user_id, subject, priority) VALUES (?, ?, ?)`
  ).run(userId, subject, priority || 'normal');
  db.prepare(`INSERT INTO messages (ticket_id, user_id, body) VALUES (?, ?, ?)`)
    .run(t.lastInsertRowid, req.user.id, body);
  res.status(201).json({ id: t.lastInsertRowid });
});

app.get('/api/tickets/:id', requireAuth, (req, res) => {
  const ticket = db.prepare(
    `SELECT t.*, u.name client_name, u.email client_email, u.company client_company
       FROM tickets t JOIN users u ON u.id=t.user_id WHERE t.id=?`
  ).get(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Ticket não encontrado' });
  if (req.user.role !== 'admin' && Number(ticket.user_id) !== clientOwnerId(req.user.id)) return res.status(403).json({ error: 'Sem permissão' });
  if (req.user.role !== 'admin' && !clientCan(req.user.id,'support_view')) return res.status(403).json({ error: 'Sem permissão para ver apoio.' });

  // Marca como lidas as mensagens do "outro lado"
  try {
    if (req.user.role === 'admin') {
      db.prepare(
        `UPDATE messages
            SET read_by_admin_at = datetime('now')
          WHERE ticket_id = ? AND read_by_admin_at IS NULL
            AND user_id IN (SELECT id FROM users WHERE role='client')`
      ).run(req.params.id);
    } else {
      db.prepare(
        `UPDATE messages
            SET read_by_client_at = datetime('now')
          WHERE ticket_id = ? AND read_by_client_at IS NULL
            AND user_id IN (SELECT id FROM users WHERE role='admin')`
      ).run(req.params.id);
    }
  } catch (e) { console.warn('mark-read on ticket view:', e.message); }

  const messages = db.prepare(
    `SELECT m.*, u.name author_name, u.role author_role
       FROM messages m JOIN users u ON u.id=m.user_id
      WHERE m.ticket_id=? ORDER BY m.created_at ASC`
  ).all(req.params.id);
  res.json({ ...ticket, messages });
});

app.post('/api/tickets/:id/messages', requireAuth, (req, res) => {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Ticket não encontrado' });
  if (req.user.role !== 'admin' && Number(ticket.user_id) !== clientOwnerId(req.user.id)) return res.status(403).json({ error: 'Sem permissão' });
  if (req.user.role !== 'admin' && !clientCan(req.user.id,'support_reply')) return res.status(403).json({ error: 'Sem permissão para responder.' });
  const { body } = req.body || {};
  if (!body) return res.status(400).json({ error: 'Mensagem obrigatória' });
  db.prepare(`INSERT INTO messages (ticket_id, user_id, body) VALUES (?, ?, ?)`)
    .run(req.params.id, req.user.id, body);
  db.prepare(`UPDATE tickets SET updated_at=datetime('now') WHERE id=?`).run(req.params.id);
  res.status(201).json({ ok: true });
});

app.patch('/api/tickets/:id', requireAdmin, (req, res) => {
  const { status } = req.body || {};
  if (!status) return res.status(400).json({ error: 'Campo status obrigatório' });
  const info = db.prepare(
    `UPDATE tickets SET status=?, updated_at=datetime('now') WHERE id=?`
  ).run(status, req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'Ticket não encontrado' });
  res.json({ ok: true });
});

/* ================================================================
   ZONA DE PERIGO — limpar BD
   ================================================================ */
app.post('/api/admin/wipe-db', requireAdmin, (req, res) => {
  const { confirm } = req.body || {};
  if (confirm !== 'APAGAR TUDO') {
    return res.status(400).json({
      error: 'Escreve exatamente "APAGAR TUDO" para confirmar.'
    });
  }

  const meId = req.user.id;

  // apaga tudo menos o admin atual; ordem conta para FKs mas usamos transação + FKs off
  const wipe = db.transaction(() => {
    db.pragma('foreign_keys = OFF');
    const tables = [
      'messages', 'tickets', 'notifications', 'social_posts', 'notes',
      'quote_items', 'quotes', 'invoices', 'cancellation_requests',
      'files', 'mockups', 'projects', 'subscriptions', 'plans',
    ];
    for (const t of tables) db.exec(`DELETE FROM "${t}"`);
    db.prepare(`DELETE FROM users WHERE id != ?`).run(meId);

    // reset AUTOINCREMENT (se sqlite_sequence existir)
    try { db.exec(`DELETE FROM sqlite_sequence`); } catch (e) {}

    db.pragma('foreign_keys = ON');
  });

  try {
    wipe();
    console.log(`[wipe-db] BD esvaziada pelo admin id=${meId} (${req.user.email})`);
    res.json({ ok: true });
  } catch (e) {
    console.error('[wipe-db] erro:', e);
    res.status(500).json({ error: 'Não consegui limpar a BD: ' + e.message });
  }
});

/* ================================================================
   Fallback
   ================================================================ */
app.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

app.listen(PORT, () => {
  console.log('\n╔══════════════════════════════════════════════════╗');
  console.log('║  DUIT · Portal do Cliente                        ║');
  console.log(`║  http://localhost:${PORT}                              ║`);
  console.log('╠══════════════════════════════════════════════════╣');
  console.log('║  Admin:   admin@duit.pt       / admin123         ║');
  console.log('║  Cliente: ana@exemplo.pt      / cliente123       ║');
  console.log('║           joao@exemplo.pt     / cliente123       ║');
  console.log('║           rita@exemplo.pt     / cliente123       ║');
  console.log('╚══════════════════════════════════════════════════╝\n');
});
