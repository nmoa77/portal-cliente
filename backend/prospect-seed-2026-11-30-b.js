// DUIT — 2026-11-30. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "Vianamed",
    "sector": "Fisioterapia",
    "email_area": "Fisioterapia",
    "location": "Viana do Castelo",
    "website": "https://vianamed.pt/",
    "email": "geral@vianamed.pt",
    "phone": "912259807",
    "source": "https://vianamed.pt/contactos/",
    "instagram": "",
    "observation": "Disponibiliza sessões de fisioterapia.",
    "opportunity": "materiais informativos de fisioterapia.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://vianamed.pt/contactos/"
  },
  {
    "company": "Clínica Despertar",
    "sector": "Clínica",
    "email_area": "Saúde",
    "location": "Viana do Castelo",
    "website": "https://clinicadespertar.pt/",
    "email": "geral@clinicadespertar.pt",
    "phone": "",
    "source": "https://clinicadespertar.pt/contactos/",
    "instagram": "",
    "observation": "Clínica com instalações em Viana do Castelo.",
    "opportunity": "materiais de apresentação da clínica.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://clinicadespertar.pt/contactos/"
  },
  {
    "company": "Serpa Hotel",
    "sector": "Hotel rural",
    "email_area": "Turismo & Alojamento",
    "location": "Serpa, Beja",
    "website": "https://www.serpahotel.pt/",
    "email": "geral@serpahotel.pt",
    "phone": "284243340",
    "source": "https://rnt.turismodeportugal.pt/RNT/RNET.aspx?nr=10275",
    "instagram": "",
    "observation": "Hotel rural registado no RNET.",
    "opportunity": "brochura de alojamento.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://rnt.turismodeportugal.pt/RNT/RNET.aspx?nr=10275"
  },
  {
    "company": "Valconta",
    "sector": "Contabilidade e fiscalidade",
    "email_area": "Serviços Profissionais",
    "location": "Penafiel, Porto",
    "website": "https://valconta.pt/",
    "email": "geral@valconta.pt",
    "phone": "",
    "source": "https://valconta.pt/contact.html",
    "instagram": "",
    "observation": "Presta serviços de contabilidade e fiscalidade.",
    "opportunity": "apresentação comercial de serviços contabilísticos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://valconta.pt/contact.html"
  },
  {
    "company": "Embalagueda",
    "sector": "Embalagens",
    "email_area": "Indústria & Produção",
    "location": "Aguada de Cima, Águeda, Aveiro",
    "website": "https://www.embalagueda.pt/",
    "email": "geral@embalagueda.pt",
    "phone": "",
    "source": "https://www.embalagueda.pt/pt_pt/contacts",
    "instagram": "",
    "observation": "Publica contacto comercial e logístico em Águeda.",
    "opportunity": "catálogo comercial de embalagens.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.embalagueda.pt/pt_pt/contacts"
  },
  {
    "company": "Clínica Cátia Lopes",
    "sector": "Fisioterapia",
    "email_area": "Fisioterapia",
    "location": "Arcozelo, Ponte de Lima, Viana do Castelo",
    "website": "https://clinicacatialopes.pt/",
    "email": "geral@clinicacatialopes.pt",
    "phone": "258105609",
    "source": "https://clinicacatialopes.pt/especialidades/fisioterapia-de-reabilitacao/",
    "instagram": "",
    "observation": "Dispõe de fisioterapia de reabilitação.",
    "opportunity": "materiais informativos de reabilitação.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://clinicacatialopes.pt/especialidades/fisioterapia-de-reabilitacao/"
  },
  {
    "company": "Aqui n'al-deia",
    "sector": "Turismo rural",
    "email_area": "Turismo & Alojamento",
    "location": "São João dos Caldeireiros, Mértola, Beja",
    "website": "https://www.aquinaldeia.pt/",
    "email": "geral@aquinaldeia.pt",
    "phone": "",
    "source": "https://www.aquinaldeia.pt/contact.php",
    "instagram": "",
    "observation": "Alojamento de turismo rural em Mértola.",
    "opportunity": "brochura de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.aquinaldeia.pt/contact.php"
  },
  {
    "company": "Clinical Studio",
    "sector": "Fisioterapia e Pilates",
    "email_area": "Fisioterapia",
    "location": "Vila Nova de Gaia, Porto",
    "website": "https://clinicalstudio.pt/",
    "email": "geral@clinicalstudio.pt",
    "phone": "",
    "source": "https://clinicalstudio.pt/contactos/",
    "instagram": "",
    "observation": "Disponibiliza fisioterapia e Pilates.",
    "opportunity": "materiais de divulgação de serviços.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://clinicalstudio.pt/contactos/"
  },
  {
    "company": "Transportes Tavares",
    "sector": "Transporte rodoviário",
    "email_area": "Transportes & Logística",
    "location": "Oliveira de Azeméis, Aveiro",
    "website": "https://ttavares.pt/",
    "email": "geral@ttavares.pt",
    "phone": "",
    "source": "https://ttavares.pt/es/servicios/",
    "instagram": "",
    "observation": "Transportadora com serviços em Portugal e Espanha.",
    "opportunity": "apresentação comercial de transporte.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://ttavares.pt/es/servicios/"
  },
  {
    "company": "Serralharia Carvalho",
    "sector": "Serralharia",
    "email_area": "Indústria & Produção",
    "location": "Vilar do Torno e Alentém, Lousada, Porto",
    "website": "https://serralhariacarvalho.com.pt/",
    "email": "geral@serralhariacarvalho.com.pt",
    "phone": "",
    "source": "https://serralhariacarvalho.com.pt/contactos/",
    "instagram": "",
    "observation": "Serralharia com instalações em Lousada.",
    "opportunity": "portefólio de serralharia.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://serralhariacarvalho.com.pt/contactos/"
  },
  {
    "company": "RXM Serralharia",
    "sector": "Serralharia",
    "email_area": "Indústria & Produção",
    "location": "Carvalhal, Barcelos, Braga",
    "website": "https://rxm.com.pt/",
    "email": "geral@rxm.com.pt",
    "phone": "",
    "source": "https://rxm.com.pt/contactos",
    "instagram": "",
    "observation": "Serralharia com instalações em Carvalhal.",
    "opportunity": "apresentação gráfica de trabalhos metálicos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://rxm.com.pt/contactos"
  },
  {
    "company": "Clínica Manso Laranjo",
    "sector": "Medicina dentária",
    "email_area": "Dentistas",
    "location": "Viana do Castelo",
    "website": "https://clinicamansolaranjo.pt/",
    "email": "geral@clinicamansolaranjo.pt",
    "phone": "",
    "source": "https://clinicamansolaranjo.pt/",
    "instagram": "",
    "observation": "Clínica médica e dentária em atividade desde 2001.",
    "opportunity": "materiais informativos de tratamentos dentários.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://clinicamansolaranjo.pt/"
  },
  {
    "company": "Casa Vó Briata",
    "sector": "Alojamento",
    "email_area": "Turismo & Alojamento",
    "location": "Monte dos Corvos, Mértola, Beja",
    "website": "https://casavobriata.pt/",
    "email": "geral@casavobriata.pt",
    "phone": "",
    "source": "https://casavobriata.pt/contacts",
    "instagram": "",
    "observation": "Publica contacto de alojamento em Mértola.",
    "opportunity": "materiais promocionais de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://casavobriata.pt/contacts"
  },
  {
    "company": "Ceulimpo",
    "sector": "Contabilidade",
    "email_area": "Serviços Profissionais",
    "location": "Amarante, Porto",
    "website": "https://ceulimpo.pt/",
    "email": "geral@ceulimpo.pt",
    "phone": "",
    "source": "https://ceulimpo.pt/",
    "instagram": "",
    "observation": "Apresenta serviços de contabilidade.",
    "opportunity": "apresentação comercial dos serviços.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://ceulimpo.pt/"
  },
  {
    "company": "FSAT Solicitadoras",
    "sector": "Solicitadoria",
    "email_area": "Serviços Profissionais",
    "location": "Penafiel, Porto",
    "website": "https://www.fsat-solicitadoras.pt/",
    "email": "geral@fsat-solicitadoras.pt",
    "phone": "",
    "source": "https://www.fsat-solicitadoras.pt/",
    "instagram": "",
    "observation": "Presta serviços de solicitadoria em Gandra e Penafiel.",
    "opportunity": "materiais informativos de serviços jurídicos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.fsat-solicitadoras.pt/"
  },
  {
    "company": "DLB Auto",
    "sector": "Reparação e comércio automóvel",
    "email_area": "Automóvel",
    "location": "Elvas, Portalegre",
    "website": "https://www.dlbauto.pt/",
    "email": "geral@dlbauto.pt",
    "phone": "",
    "source": "https://www.dlbauto.pt/contactos/",
    "instagram": "",
    "observation": "Empresa de reparação e comércio automóvel na zona industrial.",
    "opportunity": "divulgação de serviços de oficina.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.dlbauto.pt/contactos/"
  },
  {
    "company": "King Build",
    "sector": "Construção",
    "email_area": "Construção & Engenharia",
    "location": "Loulé, Faro",
    "website": "https://kingbuild.pt/",
    "email": "geral@kingbuild.pt",
    "phone": "",
    "source": "https://kingbuild.pt/contactos",
    "instagram": "",
    "observation": "Empresa de construção com escritório em Loulé e obras no Algarve.",
    "opportunity": "portefólio de obras.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://kingbuild.pt/contactos"
  },
  {
    "company": "Casa Pronta",
    "sector": "Manutenção de piscinas",
    "email_area": "Serviços Profissionais",
    "location": "Vilamoura, Loulé, Faro",
    "website": "https://www.casapronta.com.pt/",
    "email": "geral@casapronta.com.pt",
    "phone": "",
    "source": "https://www.casapronta.com.pt/servicos",
    "instagram": "",
    "observation": "Disponibiliza manutenção de piscinas.",
    "opportunity": "materiais de apresentação de manutenção.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.casapronta.com.pt/servicos"
  },
  {
    "company": "ML Auto",
    "sector": "Comércio automóvel",
    "email_area": "Automóvel",
    "location": "Mirandela, Bragança",
    "website": "https://mlauto.pt/",
    "email": "geral@mlauto.pt",
    "phone": "",
    "source": "https://mlauto.pt/contactos/",
    "instagram": "",
    "observation": "Empresa de comércio automóvel em Mirandela.",
    "opportunity": "materiais promocionais de viaturas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://mlauto.pt/contactos/"
  },
  {
    "company": "Oleagarden",
    "sector": "Jardinagem e construção",
    "email_area": "Construção & Engenharia",
    "location": "Lagos / Lagoa, Faro",
    "website": "https://oleagarden.pt/",
    "email": "geral@oleagarden.pt",
    "phone": "",
    "source": "https://oleagarden.pt/contatos/",
    "instagram": "",
    "observation": "Empresa de jardins e construção civil com atuação no Algarve.",
    "opportunity": "portefólio de jardins e obras.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://oleagarden.pt/contatos/"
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
  addCrm.run(id,x.sector,x.email_area,x.location,x.website||'',x.instagram||'',x.opportunity,x.opportunity,x.source+' — email profissional publicado na fonte indicada (verificado em 2026-11-30).','intermedio',service,200,100,'por_contactar','normal',x.observation+' Fonte: '+x.source+'; serviço sugerido: '+x.service,proposal,'email');added++;
 }})();console.log('[crm] seed 2026-11-30:',added,'adicionados,',skipped,'ignorados');
}catch(e){console.warn('[crm] seed 2026-11-30:',e.message)}
