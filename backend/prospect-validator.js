'use strict';
const dns = require('node:dns').promises;
const blocked = /^(gmail\.com|hotmail\..+|outlook\..+|yahoo\..+|icloud\.com|sapo\.pt|live\..+|example\..+)$/i;
async function validateEmail(value) {
 const email = String(value || '').trim().toLowerCase();
 if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) return false;
 const [local, domain] = email.split('@');
 if (blocked.test(domain) || /^(no[._-]?reply|example|placeholder|teste?|yourname)$/i.test(local)) return false;
 try { const mx = await dns.resolveMx(domain); return mx.some(x => x.exchange && x.exchange !== '.'); } catch { return false; }
}
module.exports = { validateEmail };
