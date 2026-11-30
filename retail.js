const fmt = new Intl.NumberFormat('it-IT',{maximumFractionDigits:2});
const dateFmt = new Intl.DateTimeFormat('it-IT',{dateStyle:'short',timeStyle:'short'});

export function overlap(a,b) {
  let shared=0;
  for(const id of a) if(b.has(id)) shared++;
  return {onlyA:a.size-shared,shared,onlyB:b.size-shared};
}

export function rentThreshold(a,b,margin,days) {
  if(![a,b,margin,days].every(Number.isFinite) || Math.min(a,b)<0 || margin<=0 ||
     !Number.isInteger(days) || days<1 || days>31) return null;
  // Convert euro inputs to cents before taking a ceiling at exact multiples.
  const delta=Math.round(b*100)-Math.round(a*100), cents=Math.round(margin*100);
  if(!cents) return null;
  return {delta:delta/100, extra:Math.ceil(Math.abs(delta)/(days*cents))};
}

export function setupEconomics() {
  const form=document.getElementById('economics');
  const output=document.getElementById('threshold');
  form.addEventListener('input',()=>{ output.textContent=''; });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const result=rentThreshold(...['rentA','rentB','margin','days'].map(k=>form.elements.namedItem(k).valueAsNumber));
    if(!result){output.textContent='Verifica i quattro importi e i giorni di apertura.';return;}
    output.textContent=result.delta===0 ? 'I due canoni sono uguali.' :
      'La sede '+(result.delta>0?'B':'A')+' costa '+fmt.format(Math.abs(result.delta))+
      ' € in più al mese. Occorrono '+fmt.format(result.extra)+' scontrini aggiuntivi al giorno, arrotondati per eccesso, per coprire la differenza.';
  });
}

export function setupComparison(onReference) {
  const el=id=>document.getElementById(id);
  const use=el('use-reference'), clear=el('clear-reference'), status=el('comparison-status'), result=el('comparison-table');
  let a=null, current=null;
  function render() {
    result.replaceChildren();
    use.disabled=!current;
    use.textContent=a?'Sostituisci sede A':'Usa questo punto come sede A';
    clear.hidden=!a;
    if(!a){status.textContent='Analizza la prima zona e impostala come sede A.';return;}
    const label=s=>s.name+' ('+s.center.map(n=>n.toFixed(4)).join(', ')+')';
    const prefix='Sede A · '+label(a)+' · '+a.categoryLabel+' · '+a.radius/1000+' km. ';
    if(!current || (current.center[0]===a.center[0] && current.center[1]===a.center[1])){
      status.textContent=prefix+'Seleziona un altro punto e premi Analizza per confrontarlo.';return;
    }
    if(current.category!==a.category || current.radius!==a.radius){
      status.textContent=prefix+'Usa la stessa categoria e lo stesso raggio per la sede B.';return;
    }
    status.textContent=prefix+'Sede B · '+label(current)+'.';
    const counts=overlap(a.ids,current.ids);
    const table=document.createElement('table');
    const caption=table.createCaption();caption.textContent='Confronto delle attività censite';
    function row(values,heading=false) {
      const tr=table.insertRow();
      for(const [idx,value] of values.entries()){
        const cell=document.createElement(heading || idx===0?'th':'td');
        if(heading || idx===0) cell.scope=heading?'col':'row';
        cell.textContent=value;tr.append(cell);
      }
    }
    row(['Indicatore','Sede A','Sede B'],true);
    row(['Elementi in archivio entro il raggio',a.ids.size,current.ids.size]);
    row(['Presenti solo in questa zona',counts.onlyA,counts.onlyB]);
    row(['Attività più vicina',a.nearest===null?'—':fmt.format(Math.round(a.nearest))+' m',current.nearest===null?'—':fmt.format(Math.round(current.nearest))+' m']);
    row(['Fonte cartografica',a.source,current.source]);
    row(['Interrogazione',dateFmt.format(a.time),dateFmt.format(current.time)]);
    const summary=document.createElement('p');summary.textContent='Elementi in archivio presenti in entrambe le zone: '+counts.shared+'.';
    result.append(table,summary);
  }
  use.onclick=()=>{if(current){a=current;onReference(a);render();}};
  clear.onclick=()=>{a=null;onReference(null);render();};
  render();
  return value=>{current=value;render();};
}

