// DUIT — 2026-12-21. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "Clinic4you",
    "sector": "Fisioterapia",
    "email_area": "Fisioterapia",
    "location": "Coimbra",
    "email": "info@clinic4you.pt",
    "phone": "239440184",
    "website": "https://www.clinic4you.pt",
    "instagram": "",
    "source": "https://www.clinic4you.pt/pt/especialidades/fisioterapia",
    "observation": "Fisioterapia pélvica e Pilates clínico",
    "opportunity": "Brochuras de especialidades e Pilates clínico.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.clinic4you.pt/pt/especialidades/fisioterapia"
  },
  {
    "company": "Centro de Reabilitação de Coimbra",
    "sector": "Reabilitação",
    "email_area": "Fisioterapia",
    "location": "Coimbra",
    "email": "geral@crcoimbra.pt",
    "phone": "239483063",
    "website": "https://www.crcoimbra.pt",
    "instagram": "",
    "source": "https://www.crcoimbra.pt/",
    "observation": "Fisioterapia ao domicílio e consultas de psicologia",
    "opportunity": "Materiais informativos de serviços domiciliários.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.crcoimbra.pt/"
  },
  {
    "company": "Almaa da Ria",
    "sector": "Turismo rural",
    "email_area": "Turismo & Alojamento",
    "location": "Ílhavo, Aveiro",
    "email": "ria@almaa.pt",
    "phone": "964439714",
    "website": "http://almaa.pt",
    "instagram": "",
    "source": "https://www.visitportugal.com/pt-pt/taxonomy/term/586",
    "observation": "Alojamento rural na Gafanha da Nazaré",
    "opportunity": "Brochuras de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.visitportugal.com/pt-pt/taxonomy/term/586"
  },
  {
    "company": "Aldeia do Pontido",
    "sector": "Turismo rural",
    "email_area": "Turismo & Alojamento",
    "location": "Fafe, Braga",
    "email": "geral@aldeiadopontido.com",
    "phone": "253508108",
    "website": "http://www.aldeiadopontido.com",
    "instagram": "",
    "source": "https://www.visitportugal.com/pt-pt/taxonomy/term/586",
    "observation": "Turismo rural em Queimadela",
    "opportunity": "Materiais promocionais de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.visitportugal.com/pt-pt/taxonomy/term/586"
  },
  {
    "company": "Quinta dos Ribeiros",
    "sector": "Turismo rural",
    "email_area": "Turismo & Alojamento",
    "location": "Nisa, Portalegre",
    "email": "info@quintadosribeiros.com",
    "phone": "961444039",
    "website": "http://www.quintadosribeiros.com",
    "instagram": "",
    "source": "https://www.visitportugal.com/pt-pt/encontre-tipo?context=35&f%5B0%5D=bm_field_ma_parque_jardim%3Atrue&f%5B1%5D=bm_field_ma_acesso_internet_no_q%3Atrue&f%5B2%5D=bm_field_ma_smokefree%3Atrue&order=1&page=1",
    "observation": "Quinta de turismo rural em Alpalhão",
    "opportunity": "Brochuras de alojamento e envolvente.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.visitportugal.com/pt-pt/encontre-tipo?context=35&f%5B0%5D=bm_field_ma_parque_jardim%3Atrue&f%5B1%5D=bm_field_ma_acesso_internet_no_q%3Atrue&f%5B2%5D=bm_field_ma_smokefree%3Atrue&order=1&page=1"
  },
  {
    "company": "Estalagem Falcão de Mendonça",
    "sector": "Alojamento",
    "email_area": "Turismo & Alojamento",
    "location": "Figueira de Castelo Rodrigo, Guarda",
    "email": "geral@falcaomendonca.com",
    "phone": "271319200",
    "website": "https://www.falcaodemendonca.com",
    "instagram": "",
    "source": "https://valedocoa.pt/alojamento/",
    "observation": "Alojamento listado no portal regional Vale do Côa",
    "opportunity": "Materiais gráficos de apresentação do alojamento e divulgação de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://valedocoa.pt/alojamento/"
  },
  {
    "company": "Encostas do Côa",
    "sector": "Alojamento",
    "email_area": "Turismo & Alojamento",
    "location": "Quinta Nova, Pinhel, Guarda",
    "email": "geral@encostasdocoa.pt",
    "phone": "271411132",
    "website": "https://www.encostasdocoa.pt",
    "instagram": "",
    "source": "https://valedocoa.pt/alojamento/",
    "observation": "Alojamento listado no portal regional Vale do Côa",
    "opportunity": "Materiais gráficos de apresentação do alojamento e divulgação de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://valedocoa.pt/alojamento/"
  },
  {
    "company": "Quinta das Pias",
    "sector": "Alojamento",
    "email_area": "Turismo & Alojamento",
    "location": "Pinhel, Guarda",
    "email": "reservas@quintadaspias.com",
    "phone": "919792315",
    "website": "https://www.quintadaspias.com",
    "instagram": "",
    "source": "https://valedocoa.pt/alojamento/",
    "observation": "Alojamento listado no portal regional Vale do Côa",
    "opportunity": "Materiais gráficos de apresentação do alojamento e divulgação de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://valedocoa.pt/alojamento/"
  },
  {
    "company": "Casas do Juízo",
    "sector": "Alojamento",
    "email_area": "Turismo & Alojamento",
    "location": "Juízo, Pinhel, Guarda",
    "email": "reservas@casasdojuizo.com",
    "phone": "927585758",
    "website": "https://www.casasdojuizo.com",
    "instagram": "",
    "source": "https://valedocoa.pt/alojamento/",
    "observation": "Alojamento listado no portal regional Vale do Côa",
    "opportunity": "Materiais gráficos de apresentação do alojamento e divulgação de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://valedocoa.pt/alojamento/"
  },
  {
    "company": "Cidadelhe Rupestre",
    "sector": "Alojamento",
    "email_area": "Turismo & Alojamento",
    "location": "Cidadelhe, Pinhel, Guarda",
    "email": "info@cidadelherupestre.com",
    "phone": "961083914",
    "website": "https://www.cidadelherupestre.com",
    "instagram": "",
    "source": "https://valedocoa.pt/alojamento/",
    "observation": "Alojamento listado no portal regional Vale do Côa",
    "opportunity": "Materiais gráficos de apresentação do alojamento e divulgação de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://valedocoa.pt/alojamento/"
  },
  {
    "company": "Casa da Praça Guest House",
    "sector": "Alojamento",
    "email_area": "Turismo & Alojamento",
    "location": "Pinhel, Guarda",
    "email": "geral@casadapracapinhel.com",
    "phone": "969465553",
    "website": "https://www.casadapracapinhel.com",
    "instagram": "https://www.instagram.com/casadapraca.guesthouse/",
    "source": "https://valedocoa.pt/alojamento/",
    "observation": "Alojamento listado no portal regional Vale do Côa",
    "opportunity": "Materiais gráficos de apresentação do alojamento e divulgação de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://valedocoa.pt/alojamento/"
  },
  {
    "company": "Quinta da Retorta",
    "sector": "Alojamento",
    "email_area": "Turismo & Alojamento",
    "location": "Pinhel, Guarda",
    "email": "info@quintadaretorta.pt",
    "phone": "917411823",
    "website": "https://www.quintadaretorta.pt",
    "instagram": "",
    "source": "https://valedocoa.pt/alojamento/",
    "observation": "Alojamento listado no portal regional Vale do Côa",
    "opportunity": "Materiais gráficos de apresentação do alojamento e divulgação de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://valedocoa.pt/alojamento/"
  },
  {
    "company": "Casa Torga",
    "sector": "Alojamento",
    "email_area": "Turismo & Alojamento",
    "location": "Aldeia Velha, Guarda",
    "email": "casatorga@casatorga.com.pt",
    "phone": "966481453",
    "website": "https://www.casatorga.com.pt",
    "instagram": "",
    "source": "https://valedocoa.pt/alojamento/",
    "observation": "Alojamento listado no portal regional Vale do Côa",
    "opportunity": "Materiais gráficos de apresentação do alojamento e divulgação de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://valedocoa.pt/alojamento/"
  },
  {
    "company": "Casa Villar Mayor",
    "sector": "Alojamento",
    "email_area": "Turismo & Alojamento",
    "location": "Vilar Maior, Guarda",
    "email": "casavillarmayor@turispedros.pt",
    "phone": "965471679",
    "website": "https://www.turispedros.pt",
    "instagram": "",
    "source": "https://valedocoa.pt/alojamento/",
    "observation": "Alojamento listado no portal regional Vale do Côa",
    "opportunity": "Materiais gráficos de apresentação do alojamento e divulgação de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://valedocoa.pt/alojamento/"
  },
  {
    "company": "Casas da Pedra",
    "sector": "Alojamento",
    "email_area": "Turismo & Alojamento",
    "location": "Aldeia do Bispo, Guarda",
    "email": "geral@casasdapedra.com",
    "phone": "967195475",
    "website": "https://www.casasdapedra.com",
    "instagram": "",
    "source": "https://valedocoa.pt/alojamento/",
    "observation": "Alojamento listado no portal regional Vale do Côa",
    "opportunity": "Materiais gráficos de apresentação do alojamento e divulgação de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://valedocoa.pt/alojamento/"
  },
  {
    "company": "Perfildoor",
    "sector": "Componentes de carpintaria",
    "email_area": "Indústria & Produção",
    "location": "Leiria",
    "email": "geral@perfildoor.pt",
    "phone": "244733453",
    "website": "https://perfildoor.pt",
    "instagram": "",
    "source": "https://perfildoor.pt/",
    "observation": "Perfis e componentes para carpintaria",
    "opportunity": "Catálogos de componentes.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://perfildoor.pt/"
  },
  {
    "company": "Timbercity",
    "sector": "Carpintaria industrial",
    "email_area": "Indústria & Produção",
    "location": "Pinheiros, Leiria",
    "email": "geral@timbercity.pt",
    "phone": "244802316",
    "website": "https://www.timbercity.pt",
    "instagram": "",
    "source": "https://www.timbercity.pt/",
    "observation": "Fabrico de portas e roupeiros para profissionais",
    "opportunity": "Fichas de produtos e acabamentos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.timbercity.pt/"
  },
  {
    "company": "Ent'Artes",
    "sector": "Escola de dança",
    "email_area": "Estúdios de Dança",
    "location": "Braga",
    "email": "geral@entartes.pt",
    "phone": "964693247",
    "website": "https://entartes.pt",
    "instagram": "",
    "source": "https://entartes.pt/Contactos.php",
    "observation": "Escola de dança certificada pela Royal Academy of Dance",
    "opportunity": "Materiais de inscrições e divulgação de aulas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://entartes.pt/Contactos.php"
  },
  {
    "company": "Bracara Team",
    "sector": "Academia de dança",
    "email_area": "Estúdios de Dança",
    "location": "Braga",
    "email": "geral@bracarateam.com",
    "phone": "963891452",
    "website": "https://bracarateam.com",
    "instagram": "",
    "source": "https://bracarateam.com/",
    "observation": "Aulas de dança para crianças e adultos",
    "opportunity": "Campanhas gráficas de inscrições por modalidade.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://bracarateam.com/"
  },
  {
    "company": "Somapil",
    "sector": "Madeiras",
    "email_area": "Comércio & Retalho",
    "location": "Regueira de Pontes, Leiria",
    "email": "info@somapil.com",
    "phone": "244870540",
    "website": "https://www.somapil.com",
    "instagram": "",
    "source": "https://www.somapil.com/pt/go/contactos",
    "observation": "Comercialização de madeiras e produtos associados",
    "opportunity": "Catálogos comerciais de produtos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.somapil.com/pt/go/contactos"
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
  addCrm.run(id,x.sector,x.email_area,x.location,x.website||'',x.instagram||'',x.opportunity,x.opportunity,x.source+' — email profissional publicado na fonte indicada (verificado em 2026-12-21).','intermedio',service,200,100,'por_contactar','normal',x.observation+' Fonte: '+x.source+'; serviço sugerido: '+x.service,proposal,'email');added++;
 }})();console.log('[crm] seed 2026-12-21:',added,'adicionados,',skipped,'ignorados');
}catch(e){console.warn('[crm] seed 2026-12-21:',e.message)}
