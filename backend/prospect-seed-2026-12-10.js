// DUIT — 2026-12-10. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "1912 Winemakers",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Produção de vinhos",
    "location": "Porto",
    "email": "geral@1912winemakers.com",
    "phone": "226166080",
    "website": "",
    "instagram": "",
    "source": "https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/",
    "observation": "Produção de vinhos em Porto, conforme diretório indicado.",
    "opportunity": "catálogos de vinhos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/"
  },
  {
    "company": "2.5 Vinhos de Belmonte",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Produção de vinhos",
    "location": "Caria, Castelo Branco",
    "email": "geral@doispontocinco.com",
    "phone": "275417277",
    "website": "",
    "instagram": "",
    "source": "https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/",
    "observation": "Produção de vinhos em Caria, Castelo Branco, conforme diretório indicado.",
    "opportunity": "catálogos de vinhos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/"
  },
  {
    "company": "A.J. Vinhos",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Produção de vinhos",
    "location": "Moita dos Ferreiros, Lisboa",
    "email": "geral@ajvinhos.com",
    "phone": "916810919",
    "website": "",
    "instagram": "",
    "source": "https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/",
    "observation": "Produção de vinhos em Moita dos Ferreiros, Lisboa, conforme diretório indicado.",
    "opportunity": "catálogos de vinhos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/"
  },
  {
    "company": "AB Valley Wines",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Produção de vinhos",
    "location": "Amarante, Porto",
    "email": "geral@abwines.pt",
    "phone": "255090212",
    "website": "",
    "instagram": "",
    "source": "https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/",
    "observation": "Produção de vinhos em Amarante, Porto, conforme diretório indicado.",
    "opportunity": "catálogos de vinhos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/"
  },
  {
    "company": "Abrigueiros",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Produção de vinhos",
    "location": "Arcos de Valdevez, Viana do Castelo",
    "email": "marketing@casadasenra.pt",
    "phone": "964058652",
    "website": "",
    "instagram": "",
    "source": "https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/",
    "observation": "Produção de vinhos em Arcos de Valdevez, Viana do Castelo, conforme diretório indicado.",
    "opportunity": "catálogos de vinhos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/"
  },
  {
    "company": "Absolutarget",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Produção de vinhos",
    "location": "Póvoa de Varzim, Porto",
    "email": "info@absolutarget.com",
    "phone": "252610304",
    "website": "",
    "instagram": "",
    "source": "https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/",
    "observation": "Produção de vinhos em Póvoa de Varzim, Porto, conforme diretório indicado.",
    "opportunity": "catálogos de vinhos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/"
  },
  {
    "company": "Parceiros na Criação",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Produção de vinhos",
    "location": "Barcos, Viseu",
    "email": "info@parceirosnacriacao.pt",
    "phone": "254782093",
    "website": "https://www.parceirosnacriacao.pt/",
    "instagram": "",
    "source": "https://www.cm-tabuaco.pt/turismo/experimentar/enoturismo/produtores-vitivinicolas",
    "observation": "Produção de vinhos em Barcos, Viseu, conforme diretório indicado.",
    "opportunity": "catálogos de vinhos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.cm-tabuaco.pt/turismo/experimentar/enoturismo/produtores-vitivinicolas"
  },
  {
    "company": "Quinta da Carregosa",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Produção de vinhos",
    "location": "Desejosa, Viseu",
    "email": "info@carregosavinhos.com",
    "phone": "254731869",
    "website": "https://www.quintadacarregosa.pt/",
    "instagram": "",
    "source": "https://www.cm-tabuaco.pt/turismo/experimentar/enoturismo/produtores-vitivinicolas",
    "observation": "Produção de vinhos em Desejosa, Viseu, conforme diretório indicado.",
    "opportunity": "catálogos de vinhos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.cm-tabuaco.pt/turismo/experimentar/enoturismo/produtores-vitivinicolas"
  },
  {
    "company": "Quinta do Fornelo",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Produção de vinhos",
    "location": "Adorigo, Viseu",
    "email": "geral@pormenorvinhos.pt",
    "phone": "919679393",
    "website": "",
    "instagram": "",
    "source": "https://www.cm-tabuaco.pt/turismo/experimentar/enoturismo/produtores-vitivinicolas",
    "observation": "Produção de vinhos em Adorigo, Viseu, conforme diretório indicado.",
    "opportunity": "catálogos de vinhos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.cm-tabuaco.pt/turismo/experimentar/enoturismo/produtores-vitivinicolas"
  },
  {
    "company": "Casal da Fonte",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Produção de vinhos",
    "location": "Vale do Paraíso, Lisboa",
    "email": "geral@casaldafonte.pt",
    "phone": "913939273",
    "website": "https://www.casaldafonte.pt/",
    "instagram": "",
    "source": "https://www.cm-azambuja.pt/images/stories/Turismo/Brochuras/4-catalogo_vinhos_2021.pdf#page=44",
    "observation": "Produção de vinhos em Vale do Paraíso, Lisboa, conforme diretório indicado.",
    "opportunity": "catálogos de vinhos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.cm-azambuja.pt/images/stories/Turismo/Brochuras/4-catalogo_vinhos_2021.pdf#page=44"
  },
  {
    "company": "Cova da Caldeira",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Produção de vinhos",
    "location": "Alcoentre, Lisboa",
    "email": "geral@covadacaldeira.pt",
    "phone": "919382112",
    "website": "https://www.covadacaldeira.pt/",
    "instagram": "",
    "source": "https://www.cm-azambuja.pt/images/stories/Turismo/Brochuras/4-catalogo_vinhos_2021.pdf#page=44",
    "observation": "Produção de vinhos em Alcoentre, Lisboa, conforme diretório indicado.",
    "opportunity": "catálogos de vinhos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.cm-azambuja.pt/images/stories/Turismo/Brochuras/4-catalogo_vinhos_2021.pdf#page=44"
  },
  {
    "company": "Quinta da Lapa",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Produção de vinhos",
    "location": "Manique do Intendente, Lisboa",
    "email": "geral@quintadalapa-wines.com",
    "phone": "263486214",
    "website": "https://www.quintadalapa-wines.com/",
    "instagram": "",
    "source": "https://www.cm-azambuja.pt/images/stories/Turismo/Brochuras/4-catalogo_vinhos_2021.pdf#page=44",
    "observation": "Produção de vinhos em Manique do Intendente, Lisboa, conforme diretório indicado.",
    "opportunity": "catálogos de vinhos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.cm-azambuja.pt/images/stories/Turismo/Brochuras/4-catalogo_vinhos_2021.pdf#page=44"
  },
  {
    "company": "SIVAC",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Produção de vinhos",
    "location": "Aveiras de Cima, Lisboa",
    "email": "geral@sivac.pt",
    "phone": "263469317",
    "website": "https://www.sivac.pt/",
    "instagram": "",
    "source": "https://www.cm-azambuja.pt/images/stories/Turismo/Brochuras/4-catalogo_vinhos_2021.pdf#page=44",
    "observation": "Produção de vinhos em Aveiras de Cima, Lisboa, conforme diretório indicado.",
    "opportunity": "catálogos de vinhos e materiais de apresentação comercial.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.cm-azambuja.pt/images/stories/Turismo/Brochuras/4-catalogo_vinhos_2021.pdf#page=44"
  },
  {
    "company": "Transduo",
    "email_area": "Transportes & Logística",
    "sector": "Transporte e logística",
    "location": "Recarei, Porto",
    "email": "geral@transduo.pt",
    "phone": "226197280",
    "website": "",
    "instagram": "",
    "source": "https://www.apat.pt/pt/associados_detalhe/368/",
    "observation": "Transporte e logística em Recarei, Porto, conforme diretório indicado.",
    "opportunity": "materiais de apresentação dos serviços logísticos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.apat.pt/pt/associados_detalhe/368/"
  },
  {
    "company": "Ibero Linhas Porto",
    "email_area": "Transportes & Logística",
    "sector": "Transporte e logística",
    "location": "Perafita, Porto",
    "email": "geral@porto.iberolinhas.pt",
    "phone": "229998550",
    "website": "",
    "instagram": "",
    "source": "https://www.apat.pt/associado/168/find-your-partner",
    "observation": "Transporte e logística em Perafita, Porto, conforme diretório indicado.",
    "opportunity": "materiais de apresentação dos serviços logísticos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.apat.pt/associado/168/find-your-partner"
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
  addCrm.run(id,x.sector,x.email_area,x.location,x.website||'',x.instagram||'',x.opportunity,x.opportunity,x.source+' — email profissional publicado na fonte indicada (verificado em 2026-12-10).','intermedio',service,200,100,'por_contactar','normal',x.observation+' Fonte: '+x.source+'; serviço sugerido: '+x.service,proposal,'email');added++;
 }})();console.log('[crm] seed 2026-12-10:',added,'adicionados,',skipped,'ignorados');
}catch(e){console.warn('[crm] seed 2026-12-10:',e.message)}
