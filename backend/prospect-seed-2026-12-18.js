// DUIT — 2026-12-18. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "Sidor",
    "sector": "Metalomecânica",
    "email_area": "Indústria & Produção",
    "location": "Viseu",
    "email": "comercial@sidor.pt",
    "phone": "232929405",
    "website": "https://www.sidor.pt",
    "instagram": "",
    "source": "https://www.sidor.pt/Contactos/",
    "observation": "Metalomecânica em Viseu, conforme website oficial.",
    "opportunity": "Catálogos de capacidades industriais.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.sidor.pt/Contactos/"
  },
  {
    "company": "NAC Machining Solutions",
    "sector": "Metalomecânica de precisão",
    "email_area": "Indústria & Produção",
    "location": "Abraveses, Viseu",
    "email": "geral@nac-ms.com",
    "phone": "964939332",
    "website": "https://www.nac-ms.com",
    "instagram": "",
    "source": "https://www.nac-ms.com/contacto/",
    "observation": "Metalomecânica de precisão em Abraveses, Viseu, conforme website oficial.",
    "opportunity": "Fichas técnicas de peças complexas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.nac-ms.com/contacto/"
  },
  {
    "company": "Polinox",
    "sector": "Serralharia e estruturas metálicas",
    "email_area": "Indústria & Produção",
    "location": "Viseu",
    "email": "geral@polinox.pt",
    "phone": "232089436",
    "website": "https://polinox.pt",
    "instagram": "",
    "source": "https://polinox.pt/",
    "observation": "Serralharia e estruturas metálicas em Viseu, conforme website oficial.",
    "opportunity": "Portefólio de estruturas e portões.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://polinox.pt/"
  },
  {
    "company": "Intrafisio",
    "sector": "Fisioterapia ortopédica e desportiva",
    "email_area": "Fisioterapia",
    "location": "Coimbra",
    "email": "geral@intrafisio.pt",
    "phone": "239821659",
    "website": "https://intrafisio.pt",
    "instagram": "",
    "source": "https://intrafisio.pt/contactos",
    "observation": "Fisioterapia ortopédica e desportiva em Coimbra, conforme website oficial.",
    "opportunity": "Materiais informativos sobre serviços de fisioterapia.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://intrafisio.pt/contactos"
  },
  {
    "company": "Actifisio",
    "sector": "Fisioterapia e exercício clínico",
    "email_area": "Fisioterapia",
    "location": "Coimbra",
    "email": "geral@actifisio.pt",
    "phone": "919090510",
    "website": "https://www.actifisio.pt",
    "instagram": "",
    "source": "https://www.actifisio.pt/",
    "observation": "Fisioterapia e exercício clínico em Coimbra, conforme website oficial.",
    "opportunity": "Brochuras sobre áreas de intervenção clínica.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.actifisio.pt/"
  },
  {
    "company": "Inovisfer",
    "sector": "Serralharia em ferro e inox",
    "email_area": "Indústria & Produção",
    "location": "Moselos, Viseu",
    "email": "geral@inovisfer.pt",
    "phone": "232450060",
    "website": "https://inovisfer.pt",
    "instagram": "",
    "source": "https://inovisfer.pt/",
    "observation": "Serralharia em ferro e inox em Moselos, Viseu, conforme website oficial.",
    "opportunity": "Catálogos de portões e escadarias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://inovisfer.pt/"
  },
  {
    "company": "Vales do Alentejo",
    "sector": "Turismo rural",
    "email_area": "Turismo & Alojamento",
    "location": "Colos, Odemira, Beja",
    "email": "info@valesdoalentejo.com",
    "phone": "934851205",
    "website": "https://www.valesdoalentejo.com",
    "instagram": "",
    "source": "https://www.valesdoalentejo.com/pt/contactos/",
    "observation": "Turismo rural em Colos, Odemira, Beja, conforme website oficial.",
    "opportunity": "Brochuras de alojamento e divulgação de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.valesdoalentejo.com/pt/contactos/"
  },
  {
    "company": "Auto Sabor",
    "sector": "Comércio e oficina automóvel",
    "email_area": "Automóvel",
    "location": "Bragança",
    "email": "geral@autosabor.pt",
    "phone": "273302723",
    "website": "https://www.autosabor.pt",
    "instagram": "",
    "source": "https://www.autosabor.pt/pagina/contactos/1966",
    "observation": "Comércio e oficina automóvel em Bragança, conforme website oficial.",
    "opportunity": "Materiais de divulgação de serviços de oficina e viaturas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.autosabor.pt/pagina/contactos/1966"
  },
  {
    "company": "Martins & Irmão",
    "sector": "Construção e promoção imobiliária",
    "email_area": "Construção & Engenharia",
    "location": "Castelo Branco",
    "email": "geral@martinsirmao.pt",
    "phone": "272344273",
    "website": "https://www.martinsirmao.pt",
    "instagram": "",
    "source": "https://www.martinsirmao.pt/contactos.php",
    "observation": "Construção e promoção imobiliária em Castelo Branco, conforme website oficial.",
    "opportunity": "Brochuras de empreendimentos e portefólio de obras.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.martinsirmao.pt/contactos.php"
  },
  {
    "company": "Damião & Belo",
    "sector": "Construção e reabilitação",
    "email_area": "Construção & Engenharia",
    "location": "Portalegre",
    "email": "geral@d-b.pt",
    "phone": "245202424",
    "website": "https://damiaoebelo.pt",
    "instagram": "",
    "source": "https://damiaoebelo.pt/contactos",
    "observation": "Construção e reabilitação em Portalegre, conforme website oficial.",
    "opportunity": "Apresentações comerciais de obras e reabilitações.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://damiaoebelo.pt/contactos"
  },
  {
    "company": "Academia Luísa Todi",
    "sector": "Ensino de música e artes",
    "email_area": "Educação & Formação",
    "location": "Setúbal",
    "email": "secretaria@academialuisatodi.pt",
    "phone": "265522563",
    "website": "https://academialuisatodi.pt",
    "instagram": "",
    "source": "https://academialuisatodi.pt/contactos-sede/",
    "observation": "Ensino de música e artes em Setúbal, conforme website oficial.",
    "opportunity": "Materiais de divulgação de inscrições e formação artística.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://academialuisatodi.pt/contactos-sede/"
  },
  {
    "company": "Beirisol",
    "sector": "Isolamento térmico e fachadas",
    "email_area": "Construção & Engenharia",
    "location": "Castelo Branco",
    "email": "info@beirisol.pt",
    "phone": "933450450",
    "website": "https://beirisol.pt",
    "instagram": "",
    "source": "https://beirisol.pt/contactos/",
    "observation": "Isolamento térmico e fachadas em Castelo Branco, conforme website oficial.",
    "opportunity": "Portefólio de recuperação de fachadas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://beirisol.pt/contactos/"
  },
  {
    "company": "Eliseu e Farinha",
    "sector": "Construção civil e obras públicas",
    "email_area": "Construção & Engenharia",
    "location": "Castelo Branco",
    "email": "geral@eliseuefarinha.pt",
    "phone": "272347365",
    "website": "https://efconstrucoes.pt",
    "instagram": "",
    "source": "https://efconstrucoes.pt/",
    "observation": "Construção civil e obras públicas em Castelo Branco, conforme website oficial.",
    "opportunity": "Apresentações de serviços e portefólio de obras.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://efconstrucoes.pt/"
  },
  {
    "company": "Duafar",
    "sector": "Construção civil e metalomecânica",
    "email_area": "Construção & Engenharia",
    "location": "Escalos de Cima, Castelo Branco",
    "email": "comercial@duafar.com",
    "phone": "272425900",
    "website": "https://duafar.com",
    "instagram": "",
    "source": "https://duafar.com/",
    "observation": "Construção civil e metalomecânica em Escalos de Cima, Castelo Branco, conforme website oficial.",
    "opportunity": "Brochuras de serviços de construção e metalomecânica.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://duafar.com/"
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
  addCrm.run(id,x.sector,x.email_area,x.location,x.website||'',x.instagram||'',x.opportunity,x.opportunity,x.source+' — email profissional publicado na fonte indicada (verificado em 2026-12-18).','intermedio',service,200,100,'por_contactar','normal',x.observation+' Fonte: '+x.source+'; serviço sugerido: '+x.service,proposal,'email');added++;
 }})();console.log('[crm] seed 2026-12-18:',added,'adicionados,',skipped,'ignorados');
}catch(e){console.warn('[crm] seed 2026-12-18:',e.message)}
