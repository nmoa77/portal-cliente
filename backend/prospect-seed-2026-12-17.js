// DUIT — 2026-12-17. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "3 DTAV",
    "sector": "Moldes metálicos",
    "email_area": "Indústria & Produção",
    "location": "Albergaria, Leiria",
    "email": "3dtav@3dtav.pt",
    "phone": "244568197",
    "website": "https://www.3dtav.pt",
    "instagram": "",
    "source": "https://metal2world.pt/novo/",
    "observation": "Moldes metálicos em Albergaria, Leiria, conforme fonte pública.",
    "opportunity": "Catálogos técnicos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://metal2world.pt/novo/"
  },
  {
    "company": "3DMETAL",
    "sector": "Artigos metálicos",
    "email_area": "Indústria & Produção",
    "location": "Segadães, Aveiro",
    "email": "geral@3dmetal.com",
    "phone": "234647092",
    "website": "",
    "instagram": "",
    "source": "https://metal2world.pt/novo/",
    "observation": "Artigos metálicos em Segadães, Aveiro, conforme fonte pública.",
    "opportunity": "Catálogos técnicos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://metal2world.pt/novo/"
  },
  {
    "company": "3DTECH",
    "sector": "Moldes metálicos",
    "email_area": "Indústria & Produção",
    "location": "Marinha Grande, Leiria",
    "email": "3dtech@3dtech.pt",
    "phone": "244575770",
    "website": "https://www.3dtech.pt",
    "instagram": "",
    "source": "https://metal2world.pt/novo/",
    "observation": "Moldes metálicos em Marinha Grande, Leiria, conforme fonte pública.",
    "opportunity": "Catálogos técnicos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://metal2world.pt/novo/"
  },
  {
    "company": "4X4 Multitrabalhos",
    "sector": "Manutenção industrial",
    "email_area": "Indústria & Produção",
    "location": "Setúbal",
    "email": "comercial@4x4mt.pt",
    "phone": "265706549",
    "website": "https://www.4x4mt.pt",
    "instagram": "",
    "source": "https://metal2world.pt/novo/",
    "observation": "Manutenção industrial em Setúbal, conforme fonte pública.",
    "opportunity": "Catálogos técnicos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://metal2world.pt/novo/"
  },
  {
    "company": "A & A Termolacagem",
    "sector": "Revestimento de metais",
    "email_area": "Indústria & Produção",
    "location": "Ribeirão, Braga",
    "email": "geral@aatermolacagem.pt",
    "phone": "252213213",
    "website": "",
    "instagram": "",
    "source": "https://metal2world.pt/novo/",
    "observation": "Revestimento de metais em Ribeirão, Braga, conforme fonte pública.",
    "opportunity": "Catálogos técnicos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://metal2world.pt/novo/"
  },
  {
    "company": "A & M Moldes",
    "sector": "Moldes para plásticos",
    "email_area": "Indústria & Produção",
    "location": "Azagães, Aveiro",
    "email": "geral@ammoldes.com",
    "phone": "256412323",
    "website": "https://www.ammoldes.com",
    "instagram": "",
    "source": "https://metal2world.pt/novo/",
    "observation": "Moldes para plásticos em Azagães, Aveiro, conforme fonte pública.",
    "opportunity": "Catálogos técnicos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://metal2world.pt/novo/"
  },
  {
    "company": "A Progressiva",
    "sector": "Serralharia civil",
    "email_area": "Construção & Engenharia",
    "location": "Travassô, Aveiro",
    "email": "geral@aprogressiva.com",
    "phone": "234645613",
    "website": "https://www.aprogressiva.com",
    "instagram": "",
    "source": "https://metal2world.pt/novo/",
    "observation": "Serralharia civil em Travassô, Aveiro, conforme fonte pública.",
    "opportunity": "Catálogos técnicos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://metal2world.pt/novo/"
  },
  {
    "company": "A SMEFA",
    "sector": "Estruturas metálicas",
    "email_area": "Construção & Engenharia",
    "location": "Abrunheira, Lisboa",
    "email": "geral@asmefa.pt",
    "phone": "219156960",
    "website": "https://www.asmefa.pt",
    "instagram": "",
    "source": "https://metal2world.pt/novo/",
    "observation": "Estruturas metálicas em Abrunheira, Lisboa, conforme fonte pública.",
    "opportunity": "Catálogos técnicos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://metal2world.pt/novo/"
  },
  {
    "company": "Vale de S. Torcato Hotel Rural",
    "sector": "Hotel rural",
    "email_area": "Turismo & Alojamento",
    "location": "Guimarães, Braga",
    "email": "geral@valedestorcato.pt",
    "phone": "253534008",
    "website": "http://valedestorcato.pt",
    "instagram": "",
    "source": "https://www.visitportugal.com/pt-pt/taxonomy/term/586",
    "observation": "Hotel rural em Guimarães, Braga, conforme fonte pública.",
    "opportunity": "Brochuras de alojamento e conteúdos de divulgação de estadias.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.visitportugal.com/pt-pt/taxonomy/term/586"
  },
  {
    "company": "Madrugada Turismo Rural",
    "sector": "Turismo rural",
    "email_area": "Turismo & Alojamento",
    "location": "Évora",
    "email": "info@madrugadaevora.com",
    "phone": "918784221",
    "website": "https://www.madrugadaturismorural.com",
    "instagram": "",
    "source": "https://www.visitportugal.com/pt-pt/taxonomy/term/586",
    "observation": "Turismo rural em Évora, conforme fonte pública.",
    "opportunity": "Brochuras de alojamento e conteúdos de divulgação de estadias.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.visitportugal.com/pt-pt/taxonomy/term/586"
  },
  {
    "company": "Casa de Ceis Retreat",
    "sector": "Turismo rural",
    "email_area": "Turismo & Alojamento",
    "location": "Sabrosa, Vila Real",
    "email": "geral@quintadeceis.com",
    "phone": "226178157",
    "website": "",
    "instagram": "",
    "source": "https://www.visitportugal.com/pt-pt/taxonomy/term/586",
    "observation": "Turismo rural em Sabrosa, Vila Real, conforme fonte pública.",
    "opportunity": "Brochuras de alojamento e conteúdos de divulgação de estadias.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.visitportugal.com/pt-pt/taxonomy/term/586"
  },
  {
    "company": "Planycorpo",
    "sector": "Fisioterapia",
    "email_area": "Fisioterapia",
    "location": "Nelas, Viseu",
    "email": "planycorpo@planycorpo.pt",
    "phone": "232945945",
    "website": "https://planycorpo.pt",
    "instagram": "",
    "source": "https://planycorpo.pt/contactos/",
    "observation": "Fisioterapia em Nelas, Viseu, conforme fonte pública.",
    "opportunity": "Materiais informativos sobre serviços e comunicação visual para pacientes.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://planycorpo.pt/contactos/"
  },
  {
    "company": "Fisio Clínica da Ribeira",
    "sector": "Fisioterapia e reabilitação",
    "email_area": "Fisioterapia",
    "location": "Viseu",
    "email": "geral@fisiocr.pt",
    "phone": "232397312",
    "website": "https://fisiocr.pt",
    "instagram": "",
    "source": "https://fisiocr.pt/",
    "observation": "Fisioterapia e reabilitação em Viseu, conforme fonte pública.",
    "opportunity": "Materiais informativos sobre serviços e comunicação visual para pacientes.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://fisiocr.pt/"
  },
  {
    "company": "MoviMente",
    "sector": "Fisioterapia",
    "email_area": "Fisioterapia",
    "location": "Viseu",
    "email": "contacto@movimente.pt",
    "phone": "232112277",
    "website": "https://movimente.pt",
    "instagram": "https://www.instagram.com/movimenteportugal",
    "source": "https://olaviseu.pt/local/movimente-viseu/",
    "observation": "Fisioterapia em Viseu, conforme fonte pública.",
    "opportunity": "Materiais informativos sobre serviços e comunicação visual para pacientes.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://olaviseu.pt/local/movimente-viseu/"
  },
  {
    "company": "FisioVincere",
    "sector": "Fisioterapia e pilates clínico",
    "email_area": "Fisioterapia",
    "location": "Viseu",
    "email": "geral@fisiovincere.pt",
    "phone": "961978099",
    "website": "https://fisiovincere.pt",
    "instagram": "https://www.instagram.com/fisiovincere",
    "source": "https://olaviseu.pt/local/fisiovincere-fisioterapia-e-pilates-clinico/",
    "observation": "Fisioterapia e pilates clínico em Viseu, conforme fonte pública.",
    "opportunity": "Materiais informativos sobre serviços e comunicação visual para pacientes.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://olaviseu.pt/local/fisiovincere-fisioterapia-e-pilates-clinico/"
  },
  {
    "company": "Beja Parque Hotel",
    "sector": "Hotelaria",
    "email_area": "Turismo & Alojamento",
    "location": "Beja",
    "email": "geral@bejaparquehotel.com",
    "phone": "284310500",
    "website": "http://www.bejaparquehotel.com",
    "instagram": "",
    "source": "https://www.visitportugal.com/pt-pt/search/site?context=490&localidades=46&regioes=35",
    "observation": "Hotelaria em Beja, conforme fonte pública.",
    "opportunity": "Brochuras de alojamento e conteúdos de divulgação de estadias.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.visitportugal.com/pt-pt/search/site?context=490&localidades=46&regioes=35"
  },
  {
    "company": "Herdade da Diabrória",
    "sector": "Turismo rural",
    "email_area": "Turismo & Alojamento",
    "location": "Beja",
    "email": "geral@diabroria.com",
    "phone": "284998177",
    "website": "",
    "instagram": "",
    "source": "https://www.visitportugal.com/pt-pt/search/site?context=490&localidades=46&regioes=35",
    "observation": "Turismo rural em Beja, conforme fonte pública.",
    "opportunity": "Brochuras de alojamento e conteúdos de divulgação de estadias.",
    "service": "ambas",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.visitportugal.com/pt-pt/search/site?context=490&localidades=46&regioes=35"
  }
];
try{
 const cols=db.prepare('PRAGMA table_info(prospect_crm)').all().map(c=>c.name);
 for(const col of ['email_area','email_observation','instagram','outreach_channel'])if(!cols.includes(col))db.exec('ALTER TABLE prospect_crm ADD COLUMN '+col+' TEXT');
 const normSite=s=>{try{return new URL(s).hostname.toLowerCase().replace(/^www\./,'')}catch(_){return ''}};
 const oldEmails=new Set(),oldCompanies=new Set(),oldSites=new Set();
 for(const f of fs.readdirSync(__dirname).filter(n=>/^prospect-seed-.*\.js$/i.test(n)&&n!==path.basename(__filename))){
  const txt=fs.readFileSync(path.join(__dirname,f),'utf8');
  for(const m of txt.matchAll(/["']email["']\s*:\s*["']([^"']+)["']/g))oldEmails.add(m[1].trim().toLowerCase());
  for(const m of txt.matchAll(/["']company["']\s*:\s*["']([^"']+)["']/g))oldCompanies.add(m[1].trim().toLowerCase());
  for(const m of txt.matchAll(/["']website["']\s*:\s*["']([^"']+)["']/g)){const site=normSite(m[1]);if(site)oldSites.add(site)}
 }
 const sites=new Set(db.prepare("SELECT website FROM prospect_crm WHERE website IS NOT NULL AND trim(website)<>''").all().map(x=>normSite(x.website)).filter(Boolean));
 const deletedCompany=db.prepare("SELECT 1 FROM deleted_prospects WHERE lower(trim(company))=? LIMIT 1");
 const hasEmail=db.prepare('SELECT 1 FROM users WHERE lower(trim(email))=? LIMIT 1'),hasCompany=db.prepare('SELECT 1 FROM users WHERE is_prospect=1 AND lower(trim(company))=? LIMIT 1');
 const addUser=db.prepare('INSERT INTO users(name,email,password_hash,role,company,phone,is_prospect,is_active) VALUES(?,?,?,?,?,?,1,0)');
 const addCrm=db.prepare("INSERT INTO prospect_crm(user_id,sector,email_area,location,website,instagram,opportunity,idea,email_observation,recommended_plan,solution_text,monthly_value,offer_value,lead_status,priority,notes,proposal_email,outreach_channel,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))");
 const pwd=bcrypt.hashSync(crypto.randomBytes(24).toString('hex'),10),seenE=new Set(),seenC=new Set(),seenS=new Set();let added=0,skipped=0;
 db.transaction(()=>{for(const x of L){const email=x.email.trim().toLowerCase(),company=x.company.trim().toLowerCase(),domain=email.split('@')[1],site=normSite(x.website);
  if(!domain||/^(gmail\.com|hotmail\.com|outlook\.com|yahoo\.[a-z.]+|icloud\.com|sapo\.pt)$/i.test(domain)||/^no-?reply@/i.test(email)||!x.source||!x.email_area||wasDeleted(email)||deletedCompany.get(company)||oldEmails.has(email)||oldCompanies.has(company)||(site&&oldSites.has(site))||seenE.has(email)||seenC.has(company)||(site&&seenS.has(site))||hasEmail.get(email)||hasCompany.get(company)||(site&&sites.has(site))){skipped++;continue}
  seenE.add(email);seenC.add(company);if(site)seenS.add(site);
  const service=x.service==='design'?'design gráfico e materiais comerciais':x.service==='redes'?'gestão de redes sociais':'design gráfico e comunicação nas redes sociais';
  const proposal='Olá, sou o Nuno, da DUIT. Estive a conhecer a '+x.company+'. Posso ajudar com '+service+', nomeadamente com '+x.opportunity.toLowerCase()+' Se fizer sentido para si, terei gosto em conversar consigo. Cumprimentos, Nuno.';
  const id=Number(addUser.run(x.company,email,pwd,'client',x.company,x.phone||'').lastInsertRowid);
  addCrm.run(id,x.sector,x.email_area,x.location,x.website||'',x.instagram||'',x.opportunity,x.opportunity,x.source+' — email profissional publicado na fonte indicada (verificado em 2026-12-17).','intermedio',service,200,100,'por_contactar','normal',x.observation+' Fonte: '+x.source+'; serviço sugerido: '+x.service,proposal,'email');added++;
 }})();console.log('[crm] seed 2026-12-17:',added,'adicionados,',skipped,'ignorados');
}catch(e){console.warn('[crm] seed 2026-12-17:',e.message)}
