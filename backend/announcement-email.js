const crypto = require('crypto');

module.exports = function registerAnnouncementEmail(app, db, requireAdmin, {T, deliver}) {
  const cols = db.prepare('PRAGMA table_info(announcements)').all();
  if (!cols.some(c => c.name === 'channel')) db.exec("ALTER TABLE announcements ADD COLUMN channel TEXT NOT NULL DEFAULT 'app'");
  if (!cols.some(c => c.name === 'email_subject')) db.exec('ALTER TABLE announcements ADD COLUMN email_subject TEXT');
  db.exec(`CREATE TABLE IF NOT EXISTS announcement_email_deliveries (
    announcement_id INTEGER NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
    email TEXT NOT NULL COLLATE NOCASE, user_id INTEGER, name TEXT, state TEXT NOT NULL,
    attempt TEXT NOT NULL, provider_id TEXT, error TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (announcement_id,email)
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS announcement_email_tests (
    id TEXT PRIMARY KEY, announcement_id INTEGER NOT NULL, subject TEXT NOT NULL,
    email TEXT NOT NULL, state TEXT NOT NULL, provider_id TEXT, error TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  const find = id => db.prepare("SELECT * FROM announcements WHERE id=? AND channel IN ('email','both')").get(id);
  const clients = () => {
    const seen = new Set();
    return db.prepare(`SELECT id,name,email,notifications_enabled FROM users
      WHERE role='client' AND is_active=1 AND COALESCE(is_prospect,0)=0
      AND parent_user_id IS NULL ORDER BY name,id`).all().filter(u => {
        u.email = String(u.email || '').trim();
        const key = u.email.toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key) || seen.has(key)) return false;
        seen.add(key); return true;
      });
  };
  const version = a => crypto.createHash('sha256').update(JSON.stringify([a.channel,a.email_subject,a.body])).digest('hex');
  const history = id => db.prepare('SELECT email,user_id,name,state,created_at,error FROM announcement_email_deliveries WHERE announcement_id=? ORDER BY created_at DESC,email').all(id);
  const tests = id => db.prepare('SELECT email,subject,state,created_at,error FROM announcement_email_tests WHERE announcement_id=? ORDER BY created_at DESC,id').all(id);
  app.get('/api/admin/announcements/email-history', requireAdmin, (req,res) => {
    const rows = db.prepare(`
      SELECT d.announcement_id, a.email_subject AS subject, d.email, d.name, d.state, d.created_at, d.error, 'client' AS type
      FROM announcement_email_deliveries d JOIN announcements a ON a.id=d.announcement_id
      UNION ALL
      SELECT announcement_id, subject,email,NULL AS name,state,created_at,error,'test' AS type FROM announcement_email_tests
      ORDER BY created_at DESC, announcement_id DESC
    `).all();
    res.json(rows);
  });
  app.get('/api/admin/announcements/:id/email', requireAdmin, (req,res) => {
    const a = find(req.params.id);
    if (!a) return res.status(404).json({error:'Anúncio de email não encontrado.'});
    const message = T.announcement({subject:a.email_subject, content:a.body});
    res.json({subject:message.subject, html:message.html, version:version(a), clients:clients(), deliveries:history(a.id), tests:tests(a.id)});
  });
  // Testes exclusivamente para a caixa interna DUIT. Não reservam destinatários
  // nem alteram o histórico de envios aos clientes.
  let testBusy = false;
  let lastTest = 0;
  app.post('/api/admin/announcements/:id/email/test', requireAdmin, async (req,res) => {
    const a = find(req.params.id);
    if (!a) return res.status(404).json({error:'Anúncio de email não encontrado.'});
    const {confirm, preview_version} = req.body || {};
    if (confirm !== true) return res.status(400).json({error:'Confirme o envio de teste.'});
    if (preview_version !== version(a)) return res.status(409).json({error:'O anúncio foi alterado. Atualize a pré-visualização.'});
    if (!process.env.RESEND_API_KEY) return res.status(503).json({error:'Envio de email não configurado.'});
    if (testBusy || Date.now() - lastTest < 10000) return res.status(429).json({error:'Aguarde 10 segundos antes de repetir o teste.'});
    const message = T.announcement({subject:a.email_subject, content:a.body});
    const attempt = crypto.randomUUID();
    const subject = '[TESTE] '+message.subject;
    db.prepare("INSERT INTO announcement_email_tests(id,announcement_id,subject,email,state) VALUES (?,?,?,?,'sending')").run(attempt,a.id,subject,'info@duit.pt');
    testBusy = true;
    lastTest = Date.now();
    const updateTest = db.prepare("UPDATE announcement_email_tests SET state=?,provider_id=?,error=?,updated_at=datetime('now') WHERE id=?");
    try {
      let result;
      try {
        result = await deliver(db,{...message,subject,to:'info@duit.pt',kind:'announcement_test',idempotencyKey:'duit-ann-test-'+attempt});
      } catch (e) { result = {status:'failed',error:e.message}; }
      const state = result.sent ? 'sent' : result.status === 'suppressed' ? 'suppressed' : 'review';
      const error = result.error ? String(result.error).slice(0,500) : null;
      updateTest.run(state,result.id||null,error,attempt);
      if (!result.sent) return res.status(502).json({error:state === 'suppressed' ? 'O endereço interno está suprimido nas preferências de email.' : 'Não foi possível confirmar o teste. Verifique a caixa de email antes de repetir.'});
      res.json({sent:true,to:'info@duit.pt',tests:tests(a.id)});
    } finally { testBusy = false; }
  });
  app.post('/api/admin/announcements/:id/email/send', requireAdmin, async (req,res) => {
    const a = find(req.params.id);
    if (!a) return res.status(404).json({error:'Anúncio de email não encontrado.'});
    const {confirm, recipient_ids, preview_version} = req.body || {};
    if (preview_version !== version(a)) return res.status(409).json({error:'O anúncio foi alterado. Atualize a pré-visualização.'});
    if (confirm !== true || !Array.isArray(recipient_ids) || !recipient_ids.length || recipient_ids.length > 10)
      return res.status(400).json({error:'Confirme a seleção (máximo 10 destinatários por lote).'});
    if (!process.env.RESEND_API_KEY) return res.status(503).json({error:'Envio de email não configurado.'});
    const selected = new Set(recipient_ids.map(String));
    const recipients = clients().filter(u => selected.has(String(u.id)));
    if (recipients.length !== selected.size) return res.status(409).json({error:'Há destinatários que deixaram de estar disponíveis. Atualize a lista.'});
    const message = T.announcement({subject:a.email_subject,content:a.body});
    const reserve = db.prepare("INSERT OR IGNORE INTO announcement_email_deliveries (announcement_id,email,user_id,name,state,attempt) VALUES (?,?,?,?,'sending',?)");
    const update = db.prepare("UPDATE announcement_email_deliveries SET state=?,provider_id=?,error=?,updated_at=datetime('now') WHERE announcement_id=? AND email=?");
    // Reserve the entire batch before awaiting external I/O, so changes and duplicate sends cannot race.
    const queued = db.transaction(() => recipients.flatMap(u => {
      const attempt = crypto.randomUUID();
      return reserve.run(a.id,u.email,u.id,u.name,attempt).changes ? [{...u,attempt}] : [];
    }))();
    for (const u of queued) {
      let result;
      try {
        result = await deliver(db,{...message,to:u.email,user_id:u.id,kind:'announcement',idempotencyKey:'duit-ann-'+u.attempt});
      } catch (e) { result = {status:'failed',error:e.message}; }
      const state = result.sent ? 'sent' : result.status === 'suppressed' ? 'suppressed' : 'review';
      update.run(state,result.id||null,result.error ? String(result.error).slice(0,500) : null,a.id,u.email);
      await new Promise(resolve => setTimeout(resolve, 600));
    }
    res.json({deliveries:history(a.id)});
  });
};
