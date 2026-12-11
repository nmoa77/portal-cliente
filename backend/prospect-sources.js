'use strict';
// Public directories: discovery candidates, not verified prospect records.
const defaults = [
  {url:'https://anefa.pt/associados/',sector:'Florestas e ambiente'},
  {url:'https://benedita.pt/diretorio/',sector:'Comércio e serviços',location:'Benedita'},
  {url:'https://apcor.pt/pt/diretorio',sector:'Indústria da cortiça'},
  {url:'https://www.cm-tabuaco.pt/turismo/experimentar/enoturismo/produtores-vitivinicolas',sector:'Vitivinicultura',location:'Tabuaço, Viseu'},
  {url:'https://www.cm-tabuaco.pt/turismo/experimentar/empresas-de-animacao-turistica',sector:'Turismo',location:'Tabuaço, Viseu'},
  {url:'https://www.cm-mafra.pt/pages/839',sector:'Automóvel e turismo',location:'Mafra, Lisboa'},
  {url:'https://www.viniportugal.pt/pt/produtores/conheca-os-produtores-nacionais/',sector:'Vitivinicultura'}
];
function getSources() {
  const extra = process.env.PROSPECT_SOURCES_JSON;
  if (!extra) return defaults.slice();
  const parsed = JSON.parse(extra);
  if (!Array.isArray(parsed)) throw new Error('PROSPECT_SOURCES_JSON must be an array');
  return [...defaults,...parsed].filter(s => s && typeof s.url === 'string' && /^https:\/\//i.test(s.url));
}
module.exports = {getSources};
