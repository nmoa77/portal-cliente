// DUIT — 2026-11-30. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "Arsado",
    "sector": "Climatização",
    "email_area": "Construção & Engenharia",
    "location": "Setúbal",
    "website": "https://www.arsado.pt/",
    "email": "geral@arsado.pt",
    "phone": "",
    "source": "https://www.arsado.pt/pt/pagina/1/contactos?p=pt%2Fpagina%2F1%2Fcontactos",
    "instagram": "",
    "observation": "Sistemas de climatização.",
    "opportunity": "catálogo de soluções de climatização.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.arsado.pt/pt/pagina/1/contactos?p=pt%2Fpagina%2F1%2Fcontactos"
  },
  {
    "company": "Climatização AVAC",
    "sector": "Climatização",
    "email_area": "Construção & Engenharia",
    "location": "Montijo, Setúbal",
    "website": "https://climatizacaoavac.pt/",
    "email": "geral@climatizacaoavac.pt",
    "phone": "",
    "source": "https://climatizacaoavac.pt/contactos/",
    "instagram": "",
    "observation": "Serviços AVAC e projetos B2B.",
    "opportunity": "apresentação comercial de projetos AVAC.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://climatizacaoavac.pt/contactos/"
  },
  {
    "company": "Socaldeiras",
    "sector": "Serralharia",
    "email_area": "Indústria & Produção",
    "location": "Seiça, Santarém",
    "website": "https://socaldeiras.pt/",
    "email": "geral@socaldeiras.pt",
    "phone": "",
    "source": "https://socaldeiras.pt/",
    "instagram": "",
    "observation": "Fabrico de grades, portões e estruturas em ferro.",
    "opportunity": "portefólio de serralharia.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://socaldeiras.pt/"
  },
  {
    "company": "Construline",
    "sector": "Instalações elétricas",
    "email_area": "Construção & Engenharia",
    "location": "Santarém",
    "website": "https://www.construline.pt/",
    "email": "geral@construline.pt",
    "phone": "",
    "source": "https://www.construline.pt/contactos",
    "instagram": "",
    "observation": "Instalações elétricas em Portugal e na UE.",
    "opportunity": "apresentação de projetos elétricos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.construline.pt/contactos"
  },
  {
    "company": "Monteze e Andrade",
    "sector": "Caixilharia e serralharia",
    "email_area": "Indústria & Produção",
    "location": "Distrito de Santarém",
    "website": "https://montezeandrade.pt/",
    "email": "geral@montezeandrade.pt",
    "phone": "",
    "source": "https://montezeandrade.pt/",
    "instagram": "",
    "observation": "Trabalhos de serralharia e caixilharia.",
    "opportunity": "catálogo de caixilharia.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://montezeandrade.pt/"
  },
  {
    "company": "Arwatt",
    "sector": "Climatização",
    "email_area": "Construção & Engenharia",
    "location": "Setúbal",
    "website": "https://arwatt.pt/",
    "email": "geral@arwatt.pt",
    "phone": "",
    "source": "https://contribuinte.pt/nif/504880756/arwatt-ar-condicionado-e-ventilacao-lda",
    "instagram": "",
    "observation": "Instalação de climatização.",
    "opportunity": "portefólio de soluções de climatização.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://contribuinte.pt/nif/504880756/arwatt-ar-condicionado-e-ventilacao-lda"
  },
  {
    "company": "Topar",
    "sector": "Climatização",
    "email_area": "Construção & Engenharia",
    "location": "Casal do Marco, Seixal, Setúbal",
    "website": "",
    "email": "geral@topar.pt",
    "phone": "",
    "source": "https://contribuinte.pt/nif/513357866/topar-lda",
    "instagram": "",
    "observation": "Instalação de climatização.",
    "opportunity": "apresentação de serviços técnicos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://contribuinte.pt/nif/513357866/topar-lda"
  },
  {
    "company": "SPM",
    "sector": "Construção civil",
    "email_area": "Construção & Engenharia",
    "location": "Distrito de Setúbal",
    "website": "https://spm.com.pt/",
    "email": "geral@spm.com.pt",
    "phone": "",
    "source": "https://spm.com.pt/contactos/",
    "instagram": "",
    "observation": "Obras e remodelações de espaços residenciais e comerciais.",
    "opportunity": "portefólio de remodelações.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://spm.com.pt/contactos/"
  },
  {
    "company": "Scalabis Obras",
    "sector": "Remodelações",
    "email_area": "Construção & Engenharia",
    "location": "Santarém",
    "website": "https://scalabisobras.pt/",
    "email": "geral@scalabisobras.pt",
    "phone": "",
    "source": "https://scalabisobras.pt/contactos/",
    "instagram": "",
    "observation": "Remodelação e manutenção de imóveis.",
    "opportunity": "portefólio de obras.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://scalabisobras.pt/contactos/"
  },
  {
    "company": "Scalconta",
    "sector": "Contabilidade",
    "email_area": "Serviços Profissionais",
    "location": "Santarém",
    "website": "https://www.scalconta.pt/",
    "email": "geral@scalconta.pt",
    "phone": "",
    "source": "https://www.scalconta.pt/contactos",
    "instagram": "",
    "observation": "Serviços a pequenas e médias empresas.",
    "opportunity": "apresentação comercial de serviços contabilísticos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.scalconta.pt/contactos"
  },
  {
    "company": "OSGCar",
    "sector": "Automóvel",
    "email_area": "Automóvel",
    "location": "Portalegre",
    "website": "https://osgcar.pt/",
    "email": "geral@osgcar.pt",
    "phone": "",
    "source": "https://osgcar.pt/contacts/",
    "instagram": "",
    "observation": "Empresa automóvel com contacto na zona industrial.",
    "opportunity": "materiais comerciais automóveis.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://osgcar.pt/contacts/"
  },
  {
    "company": "Autoalegre",
    "sector": "Comércio automóvel",
    "email_area": "Automóvel",
    "location": "Portalegre",
    "website": "https://autoalegre.pt/",
    "email": "geral@autoalegre.pt",
    "phone": "",
    "source": "https://autoalegre.pt/contactos/",
    "instagram": "",
    "observation": "Comércio automóvel em Portalegre.",
    "opportunity": "materiais promocionais de viaturas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://autoalegre.pt/contactos/"
  },
  {
    "company": "Expansão",
    "sector": "Equipamentos agrícolas",
    "email_area": "Agricultura & Agroalimentar",
    "location": "Benavente, Santarém",
    "website": "https://expansaolda.pt/",
    "email": "geral@expansaolda.pt",
    "phone": "",
    "source": "https://expansaolda.pt/contactos/",
    "instagram": "",
    "observation": "Comercialização e assistência de equipamentos agrícolas.",
    "opportunity": "catálogo de equipamentos agrícolas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://expansaolda.pt/contactos/"
  },
  {
    "company": "Herdade Água d'Alte",
    "sector": "Turismo rural",
    "email_area": "Turismo & Alojamento",
    "location": "Redondo, Évora",
    "website": "https://herdadeaguadalte.pt/",
    "email": "geral@herdadeaguadalte.pt",
    "phone": "",
    "source": "https://herdadeaguadalte.pt/",
    "instagram": "",
    "observation": "Turismo rural com aluguer em exclusividade de cinco a oito quartos.",
    "opportunity": "brochura de estadias em grupo.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://herdadeaguadalte.pt/"
  },
  {
    "company": "Casa do Infante",
    "sector": "Casa de campo",
    "email_area": "Turismo & Alojamento",
    "location": "Ferreira do Alentejo, Beja",
    "website": "",
    "email": "geral@casadoinfante.pt",
    "phone": "",
    "source": "https://ferreiradoalentejo.pt/locais/casa-do-infante/",
    "instagram": "",
    "observation": "Casa de campo listada no portal municipal.",
    "opportunity": "brochura de alojamento.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://ferreiradoalentejo.pt/locais/casa-do-infante/"
  },
  {
    "company": "GA Imobiliária",
    "sector": "Imobiliária e construção",
    "email_area": "Imobiliário",
    "location": "Torre da Marinha, Seixal, Setúbal",
    "website": "https://ga-imobiliaria.pt/",
    "email": "geral@ga-imobiliaria.pt",
    "phone": "963197394",
    "source": "https://ga-imobiliaria.pt/politica-de-privacidade/",
    "instagram": "",
    "observation": "Mediação imobiliária e construção civil.",
    "opportunity": "fichas de imóveis e apresentações comerciais.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://ga-imobiliaria.pt/politica-de-privacidade/"
  },
  {
    "company": "Silhueta",
    "sector": "Clínica de estética",
    "email_area": "Beleza & Estética",
    "location": "Aveiro",
    "website": "https://bigfqs.wixsite.com/silhueta",
    "email": "geral@silhueta.pt",
    "phone": "930600738",
    "source": "https://bigfqs.wixsite.com/silhueta",
    "instagram": "",
    "observation": "Clínica de estética em Aveiro.",
    "opportunity": "materiais de divulgação de serviços.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://bigfqs.wixsite.com/silhueta"
  },
  {
    "company": "Borrego Leonor & Irmão",
    "sector": "Fatores de produção agrícola",
    "email_area": "Agricultura & Agroalimentar",
    "location": "Almeirim, Santarém",
    "website": "https://www.borrego-leonor.com/",
    "email": "geral@borregoleonor.com.pt",
    "phone": "243570800",
    "source": "https://www.borrego-leonor.com/contactos",
    "instagram": "",
    "observation": "Comercialização de fatores de produção e aconselhamento agrícola.",
    "opportunity": "catálogo de produtos agrícolas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.borrego-leonor.com/contactos"
  },
  {
    "company": "Ares do Monte",
    "sector": "Turismo rural",
    "email_area": "Turismo & Alojamento",
    "location": "Cercal do Alentejo, Santiago do Cacém, Setúbal",
    "website": "https://www.aresdomonte.com/",
    "email": "geral@aresdomonte.com",
    "phone": "962535413",
    "source": "https://rnt.turismodeportugal.pt/RNT/RNET.aspx?nr=9741",
    "instagram": "",
    "observation": "Casa de campo registada no RNET.",
    "opportunity": "brochura de alojamento.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://rnt.turismodeportugal.pt/RNT/RNET.aspx?nr=9741"
  },
  {
    "company": "Casa Garcia",
    "sector": "Alojamento local",
    "email_area": "Turismo & Alojamento",
    "location": "Amareleja, Moura, Beja",
    "website": "https://casagarcia.pt/",
    "email": "geral@casagarcia.pt",
    "phone": "",
    "source": "https://casagarcia.pt/",
    "instagram": "",
    "observation": "Alojamento local numa casa histórica.",
    "opportunity": "materiais promocionais de estadias.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://casagarcia.pt/"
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
