// DUIT — 2026-12-10. Empresas e emails profissionais verificados em fontes públicas.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs');
const db=require('./db'),{wasDeleted}=require('./prospect-deleted-guard');
const L=[
  {
    "company": "Martos Frota",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Exploração florestal e aluguer de máquinas",
    "location": "Colmeias, Leiria",
    "email": "martos@martos.pt",
    "phone": "244723389",
    "website": "https://www.martos.pt",
    "instagram": "",
    "source": "https://anefa.pt/associados/",
    "observation": "Atividade de exploração florestal e aluguer de máquinas indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de exploração florestal e aluguer de máquinas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://anefa.pt/associados/"
  },
  {
    "company": "T. M. F.",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Serviços técnicos e máquinas",
    "location": "Coruche, Santarém",
    "email": "ecoagro@ecoagro.pt",
    "phone": "243610100",
    "website": "https://www.ecoagro.pt",
    "instagram": "",
    "source": "https://anefa.pt/associados/",
    "observation": "Atividade de serviços técnicos e máquinas indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de serviços técnicos e máquinas.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://anefa.pt/associados/"
  },
  {
    "company": "Trevo",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Exploração florestal",
    "location": "Beja",
    "email": "geral@otrevo.pt",
    "phone": "284325962",
    "website": "https://www.otrevo.pt",
    "instagram": "",
    "source": "https://anefa.pt/associados/",
    "observation": "Atividade de exploração florestal indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de exploração florestal.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://anefa.pt/associados/"
  },
  {
    "company": "Veiga & Silva",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Viveiros",
    "location": "Moita, Anadia, Aveiro",
    "email": "geral@veigaesilva.pt",
    "phone": "231503531",
    "website": "https://www.veigaesilva.pt",
    "instagram": "",
    "source": "https://anefa.pt/associados/",
    "observation": "Atividade de viveiros indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de viveiros.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://anefa.pt/associados/"
  },
  {
    "company": "A Guitarra - Fado & Sabores",
    "email_area": "Restauração",
    "sector": "Restauração",
    "location": "Lagoa, Faro",
    "email": "geral@a-guitarra.pt",
    "phone": "282419284",
    "website": "",
    "instagram": "",
    "source": "https://cmlagoaalgarve.hq3.cityfy.pt/balcao-virtual/diretorio-de-empresas",
    "observation": "Atividade de restauração indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de restauração.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://cmlagoaalgarve.hq3.cityfy.pt/balcao-virtual/diretorio-de-empresas"
  },
  {
    "company": "Capitão Nemo",
    "email_area": "Aventura",
    "sector": "Animação turística",
    "location": "Lagoa, Faro",
    "email": "info@capitaonemo.pt",
    "phone": "918122506",
    "website": "",
    "instagram": "",
    "source": "https://cmlagoaalgarve.hq3.cityfy.pt/balcao-virtual/diretorio-de-empresas",
    "observation": "Atividade de animação turística indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de animação turística.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://cmlagoaalgarve.hq3.cityfy.pt/balcao-virtual/diretorio-de-empresas"
  },
  {
    "company": "Medin",
    "email_area": "Saúde",
    "sector": "Clínica médica",
    "location": "Lagoa, Faro",
    "email": "contact@medin.clinic",
    "phone": "282039033",
    "website": "",
    "instagram": "",
    "source": "https://cmlagoaalgarve.hq3.cityfy.pt/balcao-virtual/diretorio-de-empresas",
    "observation": "Atividade de clínica médica indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de clínica médica.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://cmlagoaalgarve.hq3.cityfy.pt/balcao-virtual/diretorio-de-empresas"
  },
  {
    "company": "3 DTAV",
    "email_area": "Indústria & Produção",
    "sector": "Fabricação de moldes metálicos",
    "location": "Albergaria, Leiria",
    "email": "3dtav@3dtav.pt",
    "phone": "244568197",
    "website": "https://www.3dtav.pt",
    "instagram": "",
    "source": "https://metal2world.pt/novo/index.php",
    "observation": "Atividade de fabricação de moldes metálicos indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de fabricação de moldes metálicos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://metal2world.pt/novo/index.php"
  },
  {
    "company": "A. Brito Mobiliário",
    "email_area": "Indústria & Produção",
    "sector": "Mobiliário",
    "location": "Lordelo, Paredes, Porto",
    "email": "geral@aabrito.com",
    "phone": "224447300",
    "website": "https://www.aabrito.com",
    "instagram": "",
    "source": "https://www.cm-paredes.pt/atividade-municipal/appis-associacao-paredes-pela-inclusao-social/fundadores?faqs_list_27_page=1",
    "observation": "Atividade de mobiliário indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de mobiliário.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.cm-paredes.pt/atividade-municipal/appis-associacao-paredes-pela-inclusao-social/fundadores?faqs_list_27_page=1"
  },
  {
    "company": "ADC Móveis e Estofos",
    "email_area": "Indústria & Produção",
    "sector": "Móveis e estofos",
    "location": "Vandoma, Paredes, Porto",
    "email": "info@adc.pt",
    "phone": "224157950",
    "website": "https://www.adc.pt",
    "instagram": "",
    "source": "https://www.cm-paredes.pt/atividade-municipal/appis-associacao-paredes-pela-inclusao-social/fundadores?faqs_list_27_page=1",
    "observation": "Atividade de móveis e estofos indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de móveis e estofos.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.cm-paredes.pt/atividade-municipal/appis-associacao-paredes-pela-inclusao-social/fundadores?faqs_list_27_page=1"
  },
  {
    "company": "Aleal",
    "email_area": "Indústria & Produção",
    "sector": "Indústria de mobiliário",
    "location": "Vandoma, Paredes, Porto",
    "email": "info@aleal.pt",
    "phone": "224113678",
    "website": "https://www.aleal.pt",
    "instagram": "",
    "source": "https://www.cm-paredes.pt/atividade-municipal/appis-associacao-paredes-pela-inclusao-social/fundadores?faqs_list_27_page=1",
    "observation": "Atividade de indústria de mobiliário indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de indústria de mobiliário.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.cm-paredes.pt/atividade-municipal/appis-associacao-paredes-pela-inclusao-social/fundadores?faqs_list_27_page=1"
  },
  {
    "company": "Américo Silva & Filhos",
    "email_area": "Indústria & Produção",
    "sector": "Mobiliário",
    "location": "Vilela, Paredes, Porto",
    "email": "asf@vianw.pt",
    "phone": "255872933",
    "website": "https://www.asftables.com",
    "instagram": "",
    "source": "https://www.cm-paredes.pt/atividade-municipal/appis-associacao-paredes-pela-inclusao-social/fundadores?faqs_list_27_page=1",
    "observation": "Atividade de mobiliário indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de mobiliário.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://www.cm-paredes.pt/atividade-municipal/appis-associacao-paredes-pela-inclusao-social/fundadores?faqs_list_27_page=1"
  },
  {
    "company": "EPIAP",
    "email_area": "Indústria & Produção",
    "sector": "Indústria metálica",
    "location": "Benedita, Leiria",
    "email": "info@epiap.pt",
    "phone": "262929530",
    "website": "https://epiap.pt",
    "instagram": "",
    "source": "https://benedita.pt/diretorio/",
    "observation": "Atividade de indústria metálica indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de indústria metálica.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://benedita.pt/diretorio/"
  },
  {
    "company": "Fonseca Rações",
    "email_area": "Agricultura & Agroalimentar",
    "sector": "Rações",
    "location": "Benedita, Leiria",
    "email": "geral@racoesfonseca.com",
    "phone": "262929538",
    "website": "https://racoesfonseca.com",
    "instagram": "",
    "source": "https://benedita.pt/diretorio/",
    "observation": "Atividade de rações indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de rações.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://benedita.pt/diretorio/"
  },
  {
    "company": "FVL",
    "email_area": "Indústria & Produção",
    "sector": "Caixilharia",
    "location": "Benedita, Leiria",
    "email": "geral@fvlaluminios.pt",
    "phone": "262929360",
    "website": "https://fvlaluminios.pt",
    "instagram": "",
    "source": "https://benedita.pt/diretorio/",
    "observation": "Atividade de caixilharia indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de caixilharia.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://benedita.pt/diretorio/"
  },
  {
    "company": "GHUTS",
    "email_area": "Indústria & Produção",
    "sector": "Marroquinaria",
    "location": "Benedita, Leiria",
    "email": "geral@ghuts.pt",
    "phone": "262929828",
    "website": "https://ghuts.pt",
    "instagram": "",
    "source": "https://benedita.pt/diretorio/",
    "observation": "Atividade de marroquinaria indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de marroquinaria.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://benedita.pt/diretorio/"
  },
  {
    "company": "3DC Intelligent Nature",
    "email_area": "Indústria & Produção",
    "sector": "Produtos de cortiça para decoração, moda e desporto",
    "location": "Paços de Brandão, Aveiro",
    "email": "info@3dcork.com",
    "phone": "220818002",
    "website": "https://www.3dcork.com",
    "instagram": "",
    "source": "https://apcor.pt/pt/diretorio",
    "observation": "Atividade de produtos de cortiça para decoração, moda e desporto indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de produtos de cortiça para decoração, moda e desporto.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://apcor.pt/pt/diretorio"
  },
  {
    "company": "Teifil",
    "email_area": "Construção & Engenharia",
    "sector": "Construção civil",
    "location": "Algarve, Faro",
    "email": "info@teifil.pt",
    "phone": "289587474",
    "website": "",
    "instagram": "",
    "source": "https://nera.pt/diretorio-de-empresas?sf_paged=22&start=275",
    "observation": "Atividade de construção civil indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de construção civil.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://nera.pt/diretorio-de-empresas?sf_paged=22&start=275"
  },
  {
    "company": "Termocelsius",
    "email_area": "Construção & Engenharia",
    "sector": "Climatização e energias renováveis",
    "location": "Algarve, Faro",
    "email": "geral@termocelsius.com",
    "phone": "289316802",
    "website": "",
    "instagram": "",
    "source": "https://nera.pt/diretorio-de-empresas?sf_paged=22&start=275",
    "observation": "Atividade de climatização e energias renováveis indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de climatização e energias renováveis.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://nera.pt/diretorio-de-empresas?sf_paged=22&start=275"
  },
  {
    "company": "Sulsaúde",
    "email_area": "Saúde",
    "sector": "Produtos de saúde para o lar",
    "location": "Goncinha, Loulé, Faro",
    "email": "info@sulsaude.pt",
    "phone": "289400190",
    "website": "",
    "instagram": "",
    "source": "https://nera.pt/diretorio-de-empresas?sf_paged=22",
    "observation": "Atividade de produtos de saúde para o lar indicada no diretório público.",
    "opportunity": "materiais gráficos de apresentação comercial da atividade de produtos de saúde para o lar.",
    "service": "design",
    "outreach_channel": "email",
    "email_observation": "Email profissional publicado em https://nera.pt/diretorio-de-empresas?sf_paged=22"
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
