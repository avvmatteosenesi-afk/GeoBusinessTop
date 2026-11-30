export const categories = new Map([
  ['catalog=all','Tutti gli esercizi mappati'],['amenity=restaurant','Ristoranti'],['amenity=bar','Bar'],
  ['catalog=cafes','Caffè, pub e birrerie'],['catalog=dining','Ristorazione veloce e gelaterie'],
  ['shop=supermarket','Supermercati'],['catalog=food_shops','Alimentari e negozi specializzati'],
  ['amenity=pharmacy','Farmacie'],['catalog=personal','Cura della persona'],
  ['shop=clothes','Abbigliamento'],['catalog=other_shops','Altri negozi'],
  ['leisure=fitness_centre','Palestre'],['tourism=hotel','Alberghi'],['catalog=lodging','Altre strutture ricettive'],
  ['places=auto','Auto, ricambi e officine'],['places=fuel','Distributori di carburante'],
  ['places=laundry','Lavanderie'],['registro=pubblici_firenze','Pubblici esercizi · Comune di Firenze']
]);
export const osmCategories = [...categories.keys()].filter(key=>key!=='catalog=all' && !key.startsWith('registro=') && !key.startsWith('places=')).map(key=>key.split('=')[1]);
const euros = new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR',maximumFractionDigits:0});
function link(label,url){
  const a=document.createElement('a');
  a.textContent=label;
  a.href=url;
  a.target='_blank';
  a.rel='noopener noreferrer';
  return a;
}
export function financialLabel(fact){
  if(!fact)return document.createTextNode('Dato non disponibile');
  const box=document.createElement('div');
  const amount=document.createElement('strong');
  amount.textContent=fact.scope+' · '+euros.format(fact.amount);
  box.append(amount,document.createElement('br'),fact.entity+' · '+fact.period,document.createElement('br'),link(fact.metric+' ↗',fact.url));
  if(fact.vat)box.append(document.createElement('br'),'Partita IVA: '+fact.vat);
  for(const [key,label] of [['netIncome','Utile/perdita'],['equity','Patrimonio netto'],['assets','Totale attivo'],['debt','Debiti']])if(Number.isFinite(fact[key]))box.append(document.createElement('br'),label+': '+euros.format(fact[key]));
  if(Number.isFinite(fact.employees))box.append(document.createElement('br'),'Dipendenti: '+fact.employees);
  if(fact.balanceUrl)box.append(document.createElement('br'),link('Bilancio integrale ↗',fact.balanceUrl));
  return box;
}
export function financialDirectory(data,towns){
  const city=document.getElementById('financial-city'), list=document.getElementById('financial-sites');
  const options=towns.filter(t=>data.sites.some(s=>s.city===t.code));
  city.replaceChildren(new Option('Tutti i comuni con dati',''),...options.sort((a,b)=>a.name.localeCompare(b.name,'it')).map(t=>new Option(t.name,t.code)));
  const scope=document.getElementById('financial-scope');
  function render(){
    const sites=data.sites.filter(s=>(!city.value||s.city===city.value)&&(!scope.value||data.facts[s.fact].scope===scope.value));
    const items=sites.sort((a,b)=>a.city.localeCompare(b.city)||a.name.localeCompare(b.name,'it')).map(s=>{
      const row=document.createElement('li'),name=document.createElement('b');
      name.textContent=s.name;
      row.append(name,' · '+towns.find(t=>t.code===s.city).name,document.createElement('br'),link(s.address,s.source),financialLabel(data.facts[s.fact]));
      return row;
    });
    document.getElementById('financial-count').textContent=sites.length+' sedi con un dato documentato';
    list.replaceChildren(...items);
  }
  city.onchange=scope.onchange=render;
  render();
}
