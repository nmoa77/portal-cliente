'use strict';
// Extração conservadora: nome, email e localização têm de aparecer na mesma ficha.
const districts=['Aveiro','Beja','Braga','Bragança','Castelo Branco','Coimbra','Évora','Faro','Guarda','Leiria','Lisboa','Portalegre','Porto','Santarém','Setúbal','Viana do Castelo','Vila Real','Viseu'];
const towns=['Benedita','Mafra','Ericeira','Sintra','Torres Vedras','Alenquer','Odivelas','Loures','Oeiras','Cascais','Amadora','Barreiro','Almada','Seixal','Montijo','Moita','Palmela','Sesimbra','Olhão','Loulé','Portimão','Albufeira','Lagos','Tavira','Silves','Chaves','Amarante','Guimarães','Barcelos','Matosinhos','Maia','Trofa','Valongo','Póvoa de Varzim','Santo Tirso','Santa Maria da Feira','Ovar','Águeda','Ílhavo','Estarreja','Pombal','Marinha Grande','Alcobaça','Caldas da Rainha','Peniche','Nazaré','Tomar','Abrantes','Entroncamento','Ourém','Fátima','Rio Maior','Benavente','Cartaxo','Coruche','Montemor-o-Novo','Elvas','Estremoz','Reguengos de Monsaraz','Serpa','Moura','Sines','Santiago do Cacém','Grândola','Alcácer do Sal','Fundão','Covilhã','Belmonte','Seia','Gouveia','Mangualde','Lamego','Tondela','Oliveira do Hospital','Figueira da Foz'];
const islands=/\b(?:madeira|funchal|porto santo|a[çc]ores|ponta delgada|angra do hero[íi]smo|ilha (?:terceira|das? flores|do pico|do faial|de s[ãa]o miguel|de santa maria|de s[ãa]o jorge|graciosa|do corvo))\b/i;
const escRe=s=>s.replace(/[.*+?^$()|[\]{}]/g,'\\$&');
function decode(s){
 return String(s||'').replace(/&(?:amp|nbsp|quot|apos|lt|gt|#39|#(\d+)|#x([0-9a-f]+));/gi,(m,d,h)=>{
  const named={'&amp;':'&','&nbsp;':' ','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>','&#39;':"'"};
  if(named[m.toLowerCase()])return named[m.toLowerCase()];
  const n=d?Number(d):h?parseInt(h,16):0;
  return n>0&&n<=0x10ffff?String.fromCodePoint(n):m;
 });
}
function toText(html){
 return decode(String(html||'').replace(/<(?:script|style|svg)\b[^>]*>[\s\S]*?<\/(?:script|style|svg)>/gi,' ')
  .replace(/<br\s*\/?>|<\/(?:p|li|div|h[1-6]|tr|td)>/gi,'\n').replace(/<[^>]*>/g,' ').replace(/[ \t]+/g,' ').trim());
}
function getMailtos(html){
 const values=[];
 for(const m of String(html||'').matchAll(/href\s*=\s*["']mailto:([^"'?\s<>]+)[^"']*["']/gi)){
  const v=decode(m[1]).toLowerCase().trim();
  if(v&&!values.includes(v))values.push(v);
 }
 // Alguns diretórios imprimem o endereço como texto, sem ligação mailto.
 for(const m of toText(html).matchAll(/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi)){
  const v=m[0].toLowerCase();
  if(!values.includes(v))values.push(v);
 }
 return values;
}
function isProfessionalEmail(email){
 const domain=String(email||'').split('@').pop().toLowerCase();
 return !!domain&&!/^(?:cm-[a-z0-9-]+\.pt|anefa\.pt|apcor\.pt|benedita\.pt|gov\.pt)$/i.test(domain);
}
function mainlandLocation(raw,source){
 const s=toText(raw);
 if(islands.test(s))return '';
 const src=String(source&&source.location||'').trim();
 if(src&&!islands.test(src))return src;
 for(const name of [...districts,...towns].sort((a,b)=>b.length-a.length)){
  if(new RegExp('(^|[^\\p{L}])'+escRe(name)+'(?=$|[^\\p{L}])','iu').test(s))return name;
 }
 // Códigos postais 1000–8999 pertencem a Portugal continental.
 // 9000+ é excluído; nunca inferir apenas a partir de uma listagem nacional.
 const postcode=s.match(/\\b([1-8]\\d{3})[- ](\\d{3})\\b/);
 if(postcode)return 'Portugal continental · '+postcode[1]+'-'+postcode[2];
 return '';
}
function getCompany(block,email){
 let at=block.toLowerCase().indexOf('mailto:');
 if(at<0)at=block.toLowerCase().indexOf(email.toLowerCase());
 if(at<0)return '';
 const before=block.slice(0,at);
 const candidates=[];
 for(const m of before.matchAll(/<(?:h[1-5]|strong|b)\b[^>]*>([\s\S]{1,250}?)<\/(?:h[1-5]|strong|b)>/gi))candidates.push(toText(m[1]));
 for(const m of before.matchAll(/<a\b[^>]*>([^<]{3,160})<\/a>/gi))candidates.push(toText(m[1]));
 const firstCell=before.match(/<td\b[^>]*>([\s\S]{1,300}?)<\/td>/i);
 if(firstCell)candidates.push(toText(firstCell[1]));
 const bad=/^(?:email|e-mail|contacto|contactos|telefone|website|site|p[áa]gina|morada|ver mais|saiba mais|ler mais|diret[óo]rio|associados|produtores|localiza[çc][ãa]o|facebook|instagram|informa[çc][ãa]o|visitar)$/i;
 for(let i=candidates.length-1;i>=0;i--){
  const name=candidates[i].replace(/\s+/g,' ').trim();
  if(name.length>=4&&name.length<=120&&!bad.test(name)&&!name.includes('@')&&!/https?:\/\//i.test(name)
    &&!/\b(?:privacidade|cookies|pol[íi]tica)\b/i.test(name)&&name!==email)return name;
 }
 return '';
}
function getWebsite(block,sourceUrl){
 const src=new URL(sourceUrl);
 for(const m of block.matchAll(/href\s*=\s*["'](https?:\/\/[^"'<> ]+)["']/gi)){
  try{
   const url=new URL(decode(m[1]));
   if(!['http:','https:'].includes(url.protocol))continue;
   if(url.hostname===src.hostname||url.hostname.endsWith('.'+src.hostname))continue;
   if(/(?:facebook|instagram|linkedin|whatsapp|google|youtube)\.com$/i.test(url.hostname))continue;
   return url.origin+'/';
  }catch(_){}
 }
 return '';
}
function identify(html,source){
 const found=[],seen=new Set();
 const page=String(html||'');
 const blocks=[...page.matchAll(/<(article|tr|li)\b[^>]*>[\s\S]{0,6000}?<\/\1>/gi)].map(m=>m[0]);
 // Fichas construídas com divs: título h2-h4 seguido dos dados até ao próximo título.
 const headings=[...page.matchAll(/<h[1-4]\b[^>]*>[\s\S]{1,250}?<\/h[1-4]>/gi)];
 for(let i=0;i<headings.length;i++){
  const start=headings[i].index,end=headings[i+1]?.index||page.length;
  if(end-start<=5000)blocks.push(page.slice(start,end));
 }
 for(const block of blocks){
  const emails=getMailtos(block).filter(isProfessionalEmail);
  if(emails.length!==1)continue;
  const email=emails[0];
  if(seen.has(email))continue;
  const company=getCompany(block,email);
  const location=mainlandLocation(block,source);
  if(!company||!location)continue;
  const raw=toText(block);
  if(islands.test(raw))continue;
  seen.add(email);
  found.push({company,email,location,sector:source.sector||'Serviços',website:getWebsite(block,source.url),instagram:'',
   source:source.url,evidence:raw.slice(0,650),outreach_channel:'email',status:'verified_public_listing'});
 }
 return found;
}
module.exports={identify,mainlandLocation,getMailtos,toText,isProfessionalEmail};
