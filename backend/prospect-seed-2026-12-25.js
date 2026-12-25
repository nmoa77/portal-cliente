// DUIT — 2026-12-25. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "Viseuropa",
    "sector": "Impermeabilização",
    "email_area": "Construção & Engenharia",
    "location": "Viseu",
    "email": "viseuropa@viseuropa.com",
    "phone": "232423263",
    "website": "https://viseuropa.com",
    "instagram": "",
    "source": "https://viseuropa.com/contactos",
    "observation": "Aplicação de poliureia",
    "opportunity": "Portefólio de obras.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://viseuropa.com/contactos"
  },
  {
    "company": "Visagricola",
    "sector": "Distribuição agrícola",
    "email_area": "Agricultura & Agroalimentar",
    "location": "Viseu",
    "email": "geral@visagricola.pt",
    "phone": "232410070",
    "website": "https://www.visagricola.pt",
    "instagram": "",
    "source": "https://www.visagricola.pt/contactos/",
    "observation": "Loja e armazéns de distribuição",
    "opportunity": "Catálogos de produtos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.visagricola.pt/contactos/"
  },
  {
    "company": "Habifactus",
    "sector": "Mediação imobiliária",
    "email_area": "Imobiliário",
    "location": "Viseu",
    "email": "comercial@habifactus.com",
    "phone": "232432601",
    "website": "https://www.habifactus.com",
    "instagram": "",
    "source": "https://www.habifactus.com/contactos/pt/",
    "observation": "Lojas de mediação na região",
    "opportunity": "Brochuras de imóveis.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.habifactus.com/contactos/pt/"
  },
  {
    "company": "Lucrifactus",
    "sector": "Contabilidade",
    "email_area": "Serviços Profissionais",
    "location": "Viseu",
    "email": "geral@lucrifactus.pt",
    "phone": "232432605",
    "website": "https://lucrifactus.pt",
    "instagram": "",
    "source": "https://lucrifactus.pt/contactos/",
    "observation": "Contabilidade com atendimento remoto",
    "opportunity": "Apresentações de serviços.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://lucrifactus.pt/contactos/"
  },
  {
    "company": "Visotrónica",
    "sector": "Sistemas de segurança",
    "email_area": "Tecnologia & Digital",
    "location": "Viseu",
    "email": "pt@visotronica.com",
    "phone": "232412298",
    "website": "https://www.visotronica.com",
    "instagram": "",
    "source": "https://www.visotronica.com/",
    "observation": "Instalação de sistemas de segurança",
    "opportunity": "Catálogos de soluções.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.visotronica.com/"
  },
  {
    "company": "Dental Clínica",
    "sector": "Medicina dentária",
    "email_area": "Dentistas",
    "location": "Bragança",
    "email": "geral@dentalclinica.net",
    "phone": "273331546",
    "website": "https://www.dentalclinica.net",
    "instagram": "",
    "source": "https://www.dentalclinica.net/contactos/",
    "observation": "Clínica de saúde oral",
    "opportunity": "Materiais de prevenção oral.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.dentalclinica.net/contactos/"
  },
  {
    "company": "Vaz Saúde",
    "sector": "Medicina dentária",
    "email_area": "Dentistas",
    "location": "Bragança",
    "email": "geral@vazsaude.pt",
    "phone": "273404493",
    "website": "https://vazsaude.pt",
    "instagram": "",
    "source": "https://vazsaude.pt/contactos/",
    "observation": "Medicina dentária e nutrição",
    "opportunity": "Guias de especialidades.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://vazsaude.pt/contactos/"
  },
  {
    "company": "Montes de Saúde",
    "sector": "Medicina dentária",
    "email_area": "Dentistas",
    "location": "Bragança",
    "email": "geral@montes-saude.pt",
    "phone": "961165555",
    "website": "https://montes-saude.pt",
    "instagram": "",
    "source": "https://montes-saude.pt/especialidade/medicina-dentaria/",
    "observation": "Ortodontia e implantologia",
    "opportunity": "Materiais informativos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://montes-saude.pt/especialidade/medicina-dentaria/"
  },
  {
    "company": "Avfast",
    "sector": "Logística",
    "email_area": "Transportes & Logística",
    "location": "Aveiro",
    "email": "orcamentos@avfast.pt",
    "phone": "234343081",
    "website": "https://avfast.pt",
    "instagram": "",
    "source": "https://avfast.pt/pt/contactos",
    "observation": "Transporte de mercadorias",
    "opportunity": "Apresentações comerciais.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://avfast.pt/pt/contactos"
  },
  {
    "company": "Pedro Rios Transportes",
    "sector": "Transporte rodoviário",
    "email_area": "Transportes & Logística",
    "location": "Albergaria-a-Velha, Aveiro",
    "email": "geral@pedroriostransportes.pt",
    "phone": "234543184",
    "website": "https://pedroriostransportes.pt",
    "instagram": "",
    "source": "https://pedroriostransportes.pt/",
    "observation": "Transporte rodoviário e logística",
    "opportunity": "Brochuras de serviços.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://pedroriostransportes.pt/"
  },
  {
    "company": "Transjanardo",
    "sector": "Transportes",
    "email_area": "Transportes & Logística",
    "location": "Vale de Cambra, Aveiro",
    "email": "geral@transjanardo.com",
    "phone": "256418242",
    "website": "https://www.transjanardo.com",
    "instagram": "",
    "source": "https://www.transjanardo.com/pt/contact/",
    "observation": "Rede de distribuição",
    "opportunity": "Apresentações de distribuição.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.transjanardo.com/pt/contact/"
  },
  {
    "company": "Santa Ajuda Transportes",
    "sector": "Transportes",
    "email_area": "Transportes & Logística",
    "location": "Santa Maria da Feira, Aveiro",
    "email": "geral@santaajudatransportes.pt",
    "phone": "935817241",
    "website": "https://santaajudatransportes.com",
    "instagram": "https://www.instagram.com/santa_ajudatransportes/",
    "source": "https://santaajudatransportes.com/contactos/",
    "observation": "Transporte para empresas",
    "opportunity": "Materiais comerciais B2B.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://santaajudatransportes.com/contactos/"
  },
  {
    "company": "Transportes Luso Indico",
    "sector": "Transportes",
    "email_area": "Transportes & Logística",
    "location": "Aveiro",
    "email": "translusoindico@lusoindico.com",
    "phone": "234351415",
    "website": "https://www.lusoindico.com",
    "instagram": "",
    "source": "https://www.lusoindico.com/",
    "observation": "Empresa de transportes",
    "opportunity": "Apresentações comerciais.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.lusoindico.com/"
  },
  {
    "company": "RR Transitários",
    "sector": "Logística",
    "email_area": "Transportes & Logística",
    "location": "Albergaria-a-Velha, Aveiro",
    "email": "info@rrtransitarios.com",
    "phone": "234520230",
    "website": "https://www.rrtransitarios.com",
    "instagram": "",
    "source": "https://www.rrtransitarios.com/",
    "observation": "Armazenagem e distribuição internacional",
    "opportunity": "Brochuras de logística.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.rrtransitarios.com/"
  },
  {
    "company": "Cargobase",
    "sector": "Transitários",
    "email_area": "Transportes & Logística",
    "location": "Matosinhos, Porto",
    "email": "trafego@cargobase-transitarios.pt",
    "phone": "229996044",
    "website": "https://cargobase-transitarios.com",
    "instagram": "",
    "source": "https://cargobase-transitarios.com/pt/go/contactos",
    "observation": "Instalações no Porto e Aveiro",
    "opportunity": "Apresentações comerciais.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://cargobase-transitarios.com/pt/go/contactos"
  },
  {
    "company": "CELL",
    "sector": "Centro de estudos",
    "email_area": "Centro de Estudos",
    "location": "Vila Nova de Gaia, Porto",
    "email": "geral@centrodeestudos.pt",
    "phone": "221178915",
    "website": "https://centrodeestudos.pt",
    "instagram": "",
    "source": "https://centrodeestudos.pt/contatos/",
    "observation": "Centro de estudos em Gaia",
    "opportunity": "Materiais de divulgação de inscrições.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://centrodeestudos.pt/contatos/"
  },
  {
    "company": "Almojanda 3 Olive Tree",
    "sector": "Turismo rural",
    "email_area": "Turismo & Alojamento",
    "location": "Portalegre",
    "email": "geral@almojanda3olivetree.com",
    "phone": "963474524",
    "website": "https://www.almojanda3olivetree.com",
    "instagram": "https://www.instagram.com/almojanda3olivetree/",
    "source": "https://www.almojanda3olivetree.com/",
    "observation": "Três casas de campo com piscina",
    "opportunity": "Materiais promocionais de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.almojanda3olivetree.com/"
  },
  {
    "company": "Herdade da Caniceira",
    "sector": "Alojamento",
    "email_area": "Turismo & Alojamento",
    "location": "Portalegre",
    "email": "reservas@herdadedacaniceira.pt",
    "phone": "911868777",
    "website": "https://www.herdadedacaniceira.pt",
    "instagram": "",
    "source": "https://www.herdadedacaniceira.pt/pt/contato",
    "observation": "Alojamento local registado",
    "opportunity": "Materiais promocionais de reservas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.herdadedacaniceira.pt/pt/contato"
  },
  {
    "company": "Hotel Rural Santo António",
    "sector": "Hotelaria",
    "email_area": "Turismo & Alojamento",
    "location": "Arronches, Portalegre",
    "email": "reservas@santoantoniohotel.com",
    "phone": "245589003",
    "website": "https://www.santoantoniohotel.com",
    "instagram": "",
    "source": "https://www.santoantoniohotel.com/pt/",
    "observation": "Hotel com restaurante e eventos",
    "opportunity": "Brochuras de estadias e eventos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.santoantoniohotel.com/pt/"
  },
  {
    "company": "NaturAlegre",
    "sector": "Alojamento",
    "email_area": "Turismo & Alojamento",
    "location": "Alegrete, Portalegre",
    "email": "geral@naturalegre.pt",
    "phone": "924842926",
    "website": "https://naturalegre.pt",
    "instagram": "",
    "source": "https://naturalegre.pt/",
    "observation": "Alojamento na Serra de São Mamede",
    "opportunity": "Conteúdos de experiências na natureza.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://naturalegre.pt/"
  },
  {
    "company": "Academia Luísa Todi",
    "sector": "Ensino artístico",
    "email_area": "Educação & Formação",
    "location": "Setúbal",
    "email": "secretaria@academialuisatodi.pt",
    "phone": "265522563",
    "website": "https://academialuisatodi.pt",
    "instagram": "",
    "source": "https://academialuisatodi.pt/contactos-sede/",
    "observation": "Academia de música e artes",
    "opportunity": "Materiais de divulgação de cursos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://academialuisatodi.pt/contactos-sede/"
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
  addCrm.run(id,x.sector,x.email_area,x.location,x.website||'',x.instagram||'',x.opportunity,x.opportunity,x.source+' — email profissional publicado na fonte indicada (verificado em 2026-12-25).','intermedio',service,200,100,'por_contactar','normal',x.observation+' Fonte: '+x.source+'; serviço sugerido: '+x.service,proposal,'email');added++;
 }})();console.log('[crm] seed 2026-12-25:',added,'adicionados,',skipped,'ignorados');
}catch(e){console.warn('[crm] seed 2026-12-25:',e.message)}
