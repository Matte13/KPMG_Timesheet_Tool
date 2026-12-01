const paths = {
 user:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2z"/>',
 team:'<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v2M17 3a4 4 0 0 1 0 8m1 3a6 6 0 0 1 4 6v1"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 folder:'<path d="M3 5h7l2 2h9v13H3z"/>',
 chart:'<path d="M4 20v-7h4v7m2 0V4h4v16m2 0V9h4v11z"/>',
 check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
 bell:'<path d="M10 20a2 2 0 0 0 4 0M4 17h16l-2-3V9a6 6 0 0 0-12 0v5zM12 1v2"/>',
 down:'<path d="m6 9 6 6 6-6"/>', left:'<path d="m15 5-7 7 7 7"/>', right:'<path d="m9 5 7 7-7 7"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v5m10-5v5M3 10h18m-13 5h2"/>',
 pencil:'<path d="m4 16-1 5 5-1L21 7l-4-4zM14 6l4 4"/>',
 building:'<path d="M3 21V8h5V4h8v8h5v9zM8 8v13m8-9v9m-5-13h2m-2 4h2m-2 4h2"/>',
 trash:'<path d="M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7"/>',
 send:'<path d="m22 2-7 20-4-9-9-4zM11 13 22 2"/>',
 save:'<path d="M4 3h14l3 3v15H3V3zm3 0v6h10V3M7 21v-8h10v8"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 2v5"/>',
 target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="m12 12 8-8m-4 0h4v4"/>',
 export:'<path d="M12 2v13m-5-5 5 5 5-5M4 15v6h16v-6"/>',
 layers:'<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
 search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v1"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',
 heart:'<path d="M12 21 4 13a5 5 0 0 1 8-6 5 5 0 0 1 8 6z"/>',
 study:'<path d="m2 8 10-5 10 5-10 5zM6 10v7a12 12 0 0 0 12 0v-7m4-2v8"/>',
 code:'<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>'
};
const icon = name => `<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.info}</svg>`;
const roundIcon = (name,tone='') => `<span class="round ${tone}">${icon(name)}</span>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = (value, digits=1) => Number(value).toLocaleString('it-IT',{minimumFractionDigits:digits,maximumFractionDigits:digits});
const euro = value => Number(value).toLocaleString('it-IT',{style:'currency',currency:'EUR'});
const canonical = value => Math.round(value*100)/100;
const projectHours = item => canonical(Object.values(item?.projects || {}).reduce((a,b)=>a+b,0));
const sum = item => canonical(projectHours(item)+(item?.activities || []).reduce((a,b)=>a+b,0));
const ratio = (item, expected) => expected ? projectHours(item)/expected*100 : 0;
const projectLabel = project => `${project.client} – ${project.name}`;
const firstName = () => data.actor.name.split(' ').filter(Boolean).slice(0,2).map(s=>s[0]).join('').toUpperCase();
const blank = () => ({projects:{},activities:data.activities.map(()=>0),note:''});
const rowIcons = ['calendar','clock','heart','folder','study','code','team'];
const lockedActivities=3;
const root = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
const months = ['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'];
let data, catalogue, page, period, rows=[], activity=[], note='', matrix={};
let resourceFilter='', clientFilter='', projectFilter='', search='', statusFilter='', sortKey='client', sortDirection=1;
const calendarDayLabel = new Intl.DateTimeFormat('it-IT',{dateStyle:'long',timeZone:'UTC'});
const calendarWeekdays = ['Lun','Mar','Mer','Gio','Ven','Sab','Dom'];
let calendarMonth=0, calendarDates=new Set();
let catalogueTab='projects', seniorityFilter='', peopleSort='name', peopleDirection=1;
let accountOpen=false, toastTimer, dialogueAction, busy=false;

async function api(path, body) {
 const resp = await fetch(path, body===undefined ? undefined : {method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':data.csrf},body:JSON.stringify(body)});
 const payload = await resp.json().catch(()=>({error:'Risposta del server non disponibile.'}));
 if (!resp.ok) throw Object.assign(new Error(payload.error || 'Operazione non riuscita.'), {status:resp.status,version:payload.version});
 return payload;
}
function message(text) {
 toast.textContent=text;
 clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>{toast.textContent='';},4400);
}
function hydrate() {
 period=data.period;
 calendarDates=new Set(data.config?.dates);
 const item=data.people[0]?.record.submitted || data.people[0]?.record.validated || data.people[0]?.record.draft || blank();
 rows=Object.entries(item.projects).map(([id,hours])=>({id,hours}));
 activity=data.activities.map((_,i)=>item.activities[i]??0);
 note=item.note;
 matrix=Object.fromEntries(data.people.filter(p=>p.record.submitted || p.record.validated || p.self_entry).map(p=>{
  const item=structuredClone(p.record.validated || p.simulation || p.record.submitted || blank());
  item.activities=data.activities.map((_,i)=>!p.record.validated && p.record.submitted && i<lockedActivities
   ?p.record.submitted.activities[i]??0:item.activities[i]??0);
  return [p.id,item];
 }));
}
async function load(requested=period, nextPage=page, keepCalendarDates=false) {
 const draftDates=calendarDates;
 const previousYear=data?.year;
 data=await api('/api/period'+(requested?`?p=${requested}`:''));
 hydrate();
 if(keepCalendarDates) calendarDates=draftDates;
 if(data.year!==previousYear) calendarMonth=Number(period.slice(5,7))-1;
 page=nextPage || (data.actor.role==='manager'?'hours':'timesheet');
 if (page==='catalogue' || data.actor.role==='manager') catalogue=await api('/api/catalogue');
 render();
}
async function save(action, params, success, reset=true) {
 if(busy) return false;
 busy=true;
 try{
  data=await api(`/api/period?p=${period}`,{action,rev:data.rev,...params});
  if(reset) hydrate();
  render();
  if(success) message(success);
  return true;
 }catch(error){message(error.message);return false;}
 finally{busy=false;}
}
function changePeriod(value) { load(value).catch(error=>message(error.message)); }
function periodText(value) {
 const [y,m,h]=value.split('-').map(Number);
 return `${h===1?'1 – 15':`16 – ${new Date(y,m,0).getDate()}`} ${months[m-1]} ${y}`;
}
function shift(value, steps) {
 const [y,m,h]=value.split('-').map(Number);
 const ordinal=y*24+(m-1)*2+h-1+steps;
 return `${Math.floor(ordinal/24)}-${String(Math.floor(ordinal%24/2)+1).padStart(2,'0')}-${ordinal%2+1}`;
}
const btn=(label,action,{style='',i='',extra='',disabled=false}={})=>`<button type="button" class="btn ${style}" data-action="${action}" ${extra} ${disabled?'disabled':''}>${i?icon(i):''}${label}</button>`;
function select(label,name,options,selected,i='layers') {
 return `<label class="filter">${icon(i)}<select aria-label="${label}" data-filter="${name}">${options.map(([value,text])=>`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(text)}</option>`).join('')}</select></label>`;
}
function periodControl() {
 const first=`${data.fiscal-1}-10-1`;
 const options=Array.from({length:24},(_,i)=>shift(first,i));
 const fiscalOptions=[...new Set([...data.fiscal_years,data.fiscal-1,data.fiscal+1])]
  .filter(year=>year>=2001&&year<=2099||year===data.fiscal).sort((a,b)=>a-b);
 return `<div class="period-controls">
 ${select('Anno fiscale','fiscal',fiscalOptions.map(year=>[String(year),`FY ${year}`]),String(data.fiscal),'calendar')}
 <div class="period"><button data-action="prev" aria-label="Quindicina precedente">${icon('left')}</button>${icon('calendar')}
 <select aria-label="Quindicina" data-filter="period">${options.map(p=>`<option value="${p}" ${p===period?'selected':''}>${periodText(p)}</option>`).join('')}</select>
 <button data-action="next" aria-label="Quindicina successiva">${icon('right')}</button></div></div>`;
}
const titles = {
 timesheet:['','Inserisci le ore della quindicina e monitora le ore validate dal tuo manager.'],
 projects:['Progetti','I progetti a cui hai lavorato e il totale delle ore erogate.'],
 hours:['Ore Risorse','Confronta le ore inviate e validate di ogni risorsa per la quindicina selezionata.'],
 matrix:['Simulatore mese','Simula la distribuzione delle ore per progetto e risorsa, controlla il budget e convalida le ore.'],
 catalogue:['Anagrafica','Gestisci risorse, progetti e assegnazioni.'],
 settings:['Calendario lavorativo','Configura le festività annuali e il costo di segreteria per anno fiscale.']
};
function appFooter(version) {
 return `<footer class="sidebar-footer">
  <span>Version ${esc(version)}</span>
  <span>© ${new Date().getFullYear()} KPMG</span>
  <span>Developed with love by Cluster 1 Cyber &amp; Tech Risk</span>
 </footer>`;
}
function render() {
 const manager=data.actor.role==='manager';
 const nav=manager ? [['hours','Ore Risorse','team'],['projects','Progetti','folder'],['matrix','Simulatore mese','chart'],['catalogue','Anagrafica','building'],['settings','Calendario','calendar']]
  : [['timesheet','Le mie ore','clock'],['projects','Progetti','folder']];
 const [title,subtitle]=titles[page];
 const views={timesheet,projects,hours:hoursView,matrix:matrixView,catalogue:catalogueView,settings:settingsView};
 root.innerHTML=`<aside class="sidebar"><div class="sidebar-inner"><div class="brand"><img src="/static/logo.png" alt="KPMG"><strong>KPMG Timesheet Tool</strong></div>
 <nav class="nav" aria-label="Navigazione principale">${nav.map(([key,label,i])=>`<button data-nav="${key}" ${page===key?'class="active" aria-current="page"':''}>${icon(i)}${label}</button>`).join('')}</nav>
 ${appFooter(data.version)}</div></aside>
 <main class="main"><header class="hero"><div class="eyebrow">GESTIONE RISORSE E ORE</div><h1>${esc(title || data.actor.name)}</h1><p>${manager&&page==='projects'?'Budget utilizzato e corrispettivo complessivo per progetto.':subtitle}</p>
 <div class="account"><button data-action="notifications" class="bell" aria-label="Notifiche">${icon('bell')}</button><button data-action="account" aria-expanded="${accountOpen}" aria-label="Profilo"><span class="avatar">${esc(firstName())}</span>${icon('down')}</button>
 ${accountOpen?`<div class="account-menu"><b>${esc(data.actor.name)}</b><button data-action="profile">Modifica credenziali</button><button data-action="logout">Esci</button></div>`:''}</div></header>
 <div class="content">${views[page]()}</div></main>`;
 root.setAttribute('aria-busy','false');
}
function editItem() {
 return {projects:Object.fromEntries(rows.filter(r=>r.id).map(r=>[r.id,r.hours])),activities:activity,note};
}
function statusBadge(text, tone, i) {return `<span class="badge ${tone}">${i?icon(i):''}${text}</span>`;}
function donut(value) {
 return value===null?'—':`<span class="donut" style="--pct:${Math.min(100,Math.max(0,value))}%"><span>${num(value)}%</span></span>`;
}
function hoursStrip(item, expected, label = 'Ore validate') {
 return `<div class="strip validated-strip"><div><strong>${item?`${num(sum(item))} h`:'—'}</strong><small>${label}</small></div>
 <div>${donut(item?ratio(item,expected):null)}</div><div><b>Chargeability ${icon('info')}</b><br><small>Ore su progetti / attese (${num(expected,0)})</small></div></div>`;
}
function summaryRows(item,visibleProjects=data.projects, compact=false) {
 const list=Object.entries(item?.projects || {}).filter(([id])=>visibleProjects.some(p=>p.id===id));
 const renderRow=(i,label,code,value)=>`<div class="read-row"><span class="row-icon">${icon(i)}</span><span>${esc(label)}</span>${code?`<span class="code">${esc(code)}</span>`:'<span></span>'}<span>${value===null?'—':num(value)+' h'}</span></div>`;
 return `<h3 class="section-head">${icon('building')} Progetti (Chargeable)<span>${item?num(list.reduce((value,[,h])=>value+h,0))+' h':''}</span></h3>
 ${list.length?list.map(([id,h])=>{const p=visibleProjects.find(p=>p.id===id);return renderRow('building',projectLabel(p),data.actor.role==='manager'?p.code:p.user_code,h);}).join(''):renderRow('building','—','—',null)+(item?'':renderRow('building','—','—',null))}
 <h3 class="section-head">${icon('user')} Attività non chargeable<span>${item?num(sum(item)-projectHours(item))+' h':''}</span></h3>
 ${data.activities.map((name,i)=>compact && item && !item.activities[i]?'':renderRow(rowIcons[i],name,'',item?(item.activities[i]??0):null)).join('')}`;
}
function entryStats(expected) {
 const item=editItem(), delta=canonical(sum(item)-expected);
 return `<div><small>Totale ore</small><strong>${num(sum(item))}</strong></div>
 <div><small>Chargeability ${icon('info')}</small><strong>${num(ratio(item,expected))}%</strong></div>
 <div><small>Scostamento vs attese (${num(expected,0)})</small><strong class="${delta?'negative':'positive'}">${num(delta)}</strong></div>`;
}
function timesheet() {
 const p=data.people[0];
 if(!p) return '<div class="panel empty">Nessuna scheda associata a questa risorsa.</div>';
 const submitted=p.record.submitted, validated=p.record.validated;
 const readOnly=Boolean(submitted||validated||data.past||data.resource_locked);
 const options=data.projects.filter(project=>!project.closed && !project.archived && project.resources.includes(p.id));
 const unavailable=!readOnly && rows.some(row=>row.id && !options.some(p=>p.id===row.id));
 return `<div class="toolbar timesheet-toolbar">${periodControl()}</div>
 <div class="columns"><section class="panel" id="entry"><div class="panel-head">${roundIcon('pencil')}<div><h2>Inserimento ore</h2><p>Registra le ore per progetto/cliente e le attività non chargeable.</p></div>
 ${submitted?statusBadge('INVIATO','ok','check'):readOnly?statusBadge('Sola lettura','','lock'):statusBadge('DRAFT','draft','save')}</div>
 <h3 class="section-head">${icon('building')} Ore su progetti (Chargeable) <span>${readOnly?'':`<button class="link" data-action="add-row" ${rows.length>=options.length?'disabled':''}>＋ Aggiungi riga</button>`}</span></h3>
 ${unavailable?'<p class="hint">Una commessa della bozza non è più disponibile. Rimuovi la riga o scegli un altro progetto.</p>':''}
 ${rows.map(({id,hours},index)=>{const chosen=data.projects.find(p=>p.id===id);
 const missing=id && !options.some(p=>p.id===id);
 return `<div class="edit-row">
 <span class="row-icon">${icon('building')}</span><select aria-label="Progetto riga ${index+1}" data-row="${index}" ${readOnly?'disabled':''}>
 <option value="">Seleziona progetto</option>${missing?`<option value="${id}" selected disabled>${esc(chosen?projectLabel(chosen):'Commessa')}${readOnly?'':' (non disponibile)'}</option>`:''}${options.filter(p=>p.id===id||!rows.some(r=>r.id===p.id)).map(p=>`<option value="${p.id}" ${p.id===id?'selected':''}>${esc(projectLabel(p))}</option>`).join('')}</select>
 <span class="code">${esc(chosen?.user_code || '—')}</span>
 <input aria-label="Ore progetto riga ${index+1}" data-hours="${index}" type="number" min="0" max="240" step=".01" value="${hours}" ${readOnly?'disabled':''}>
 ${readOnly?'<span></span>':`<button class="ghost" data-action="remove-row" data-id="${index}" aria-label="Rimuovi progetto">${icon('trash')}</button>`}</div>`;}).join('')}
 <h3 class="section-head">${icon('user')} Attività non chargeable</h3>
 ${data.activities.map((name,i)=>`<label class="edit-row activity"><span class="row-icon">${icon(rowIcons[i])}</span><span>${esc(name)}</span><input aria-label="Ore ${esc(name)}" type="number" min="0" max="240" step=".01" data-activity="${i}" value="${activity[i]}" ${readOnly?'disabled':''}><span></span></label>`).join('')}
 <div class="strip" id="entry-stats">${entryStats(p.expected)}</div>
 <p class="timesheet-target">Target chargeability della quindicina <strong>${num(p.target)}%</strong></p>
 <label class="note">Note (opzionale)<textarea id="note" rows="1" maxlength="500" placeholder="Inserisci eventuali note per il tuo manager…" ${readOnly?'disabled':''}>${esc(note)}</textarea></label><span class="note-count" id="note-count">${note.length} / 500</span>
 <div class="actions"><span class="start">${btn('Svuota','clear',{style:'neutral',i:'trash',disabled:readOnly})}</span>${btn('Salva bozza','save',{style:'outline',i:'save',disabled:readOnly||unavailable})}${btn('Invia al manager','submit',{i:'send',disabled:readOnly||unavailable})}</div></section>
 <section class="panel" id="validated"><div class="panel-head">${roundIcon(validated?'check':'clock',validated?'green':'amber')}<div><h2>Ore validate dal manager</h2><p>Ore approvate e consolidate per la quindicina.</p></div>
 ${validated?statusBadge('VALIDATO','ok','check'):statusBadge('Sola lettura','','lock')}</div>
 ${hoursStrip(validated,p.expected)}${summaryRows(validated)}${validated?`<p class="hint">Target ${num(p.target)}% · ${ratio(validated,p.expected)>=p.target?'Raggiunto':'Da verificare'}</p>`:''}</section></div>`;
}
function budgetPercent(project) {
 if(project.value>0) return project.budget_used/project.value*100;
 return project.budget_used>0 ? Infinity : 0;
}
function projectBudget(project) {
 const used=project.budget_used, total=project.value;
 const exceeded=used>total;
 const tone=exceeded?'over':project.closed?'complete':'active';
 const status=exceeded?'Sforato':project.closed?'Concluso':'In corso';
 const percent=budgetPercent(project);
 const amount=`${euro(used)} / ${euro(total)}`;
 return `<div class="project-budget ${tone}">
  <div class="project-budget-label"><strong>${amount}</strong><span>${status}${total>0?` · ${num(percent)}%`:''}</span></div>
  <progress max="100" value="${Math.min(percent,100)}" aria-label="Budget utilizzato di ${esc(project.name)}: ${amount}, ${status}"></progress>
 </div>`;
}
function adminProjects() {
 const usage=new Map(data.projects.map(p=>[p.id,p]));
 return catalogue.projects.map(p=>({...p,budget_used:usage.get(p.id)?.budget_used ?? p.prior ?? 0}));
}
function projectName(p) {
 return `<button type="button" class="link detail-link" data-action="project-detail" data-id="${p.id}">${esc(projectLabel(p))}</button>`;
}
function projects() {
 const manager=data.actor.role==='manager';
 const projects=manager?adminProjects():data.projects;
 const filtered=projects.filter(p=>!p.archived && [p.client,p.name,p.code,p.user_code].join(' ').toLowerCase().includes(search.toLowerCase()) &&
 (!statusFilter || (p.closed?'closed':'open')===statusFilter)).sort((a,b)=>{
  if(sortKey==='budget') {
   const first=budgetPercent(a), second=budgetPercent(b);
   return sortDirection*(first===second?0:first<second?-1:1);
  }
  return sortDirection*(sortKey==='hours'?a.hours-b.hours:sortKey==='closed'?Number(a.closed)-Number(b.closed):String(a[sortKey]||'').localeCompare(String(b[sortKey]||''),'it'));
 });
 const table=`<table class="table"><thead><tr>${[['client','Cliente – Progetto'],[data.actor.role==='manager'?'code':'user_code','Codice'],['closed','Stato'],(manager?['budget','Avanzamento budget']:['hours','Ore totali erogate'])].map(([key,label],i)=>`<th class="${i===3?'numeric':''}" aria-sort="${sortKey===key?(sortDirection===1?'ascending':'descending'):'none'}"><button class="ghost" data-action="sort" data-id="${key}">${label} ${icon('down')}</button></th>`).join('')}</tr></thead>
 <tbody>${filtered.map(p=>`<tr><td>${icon('building')} &nbsp; ${manager?projectName(p):`<strong>${esc(projectLabel(p))}</strong>`}</td><td><span class="code">${esc(data.actor.role==='manager'?p.code:p.user_code)}</span></td><td>${statusBadge(p.closed?'● Concluso':'● Attivo',p.closed?'':'ok')}</td><td class="numeric">${manager?projectBudget(p):`<b>${num(p.hours)} h</b>`}</td></tr>`).join('')}</tbody></table>${filtered.length?'':'<p class="empty">Nessun progetto corrispondente.</p>'}`;
 return `<section class="panel budget"><div class="toolbar"><label class="search">${icon('search')}<input id="search" type="search" aria-label="Cerca progetto" placeholder="Cerca progetto..." value="${esc(search)}"></label>
 <div class="filters">${manager?`<div class="project-status" role="group" aria-label="Stato progetto">
 ${[['','Tutti'],['open','In corso'],['closed','Completati']].map(([value,label])=>`<button type="button" data-action="project-status" data-id="${value}" aria-pressed="${statusFilter===value}">${label}</button>`).join('')}
 </div>${btn('Nuovo progetto','project-form',{i:'building'})}`:select('Stato progetto','status',[['','Tutti i progetti'],['open','Attivi'],['closed','Conclusi']],statusFilter,'layers')}</div></div><div id="project-results" class="table-wrap">${table}</div></section>`;
}
function metric(label, value, i,tone='',detail='') {
 return `<div class="metric">${roundIcon(i,tone)}<div><p>${label}</p><strong class="${tone==='green'?'positive':''}">${value}</strong>${detail?`<small>${detail}</small>`:''}</div></div>`;
}
function clientOptions(){return [['','Tutti i clienti'],...[...new Set(data.projects.map(p=>p.client))].sort().map(c=>[c,c])];}
function hoursView() {
 const available=data.projects.filter(p=>!clientFilter||p.client===clientFilter);
 const people=data.people.filter(p=>(!resourceFilter||resourceFilter===p.id)&&(!clientFilter||available.some(project=>
  [p.record.submitted,p.record.validated].some(item=>item?.projects[project.id]>0))));
 const validated=people.filter(p=>p.record.validated), totalExpected=people.reduce((a,p)=>a+p.expected,0);
 const chargeable=validated.reduce((a,p)=>a+projectHours(p.record.validated),0);
 const denominator=validated.reduce((a,p)=>a+p.expected,0);
 return `<div class="toolbar">${periodControl()}<div class="filters">${select('Risorsa','resource',[['','Tutte le risorse'],...data.people.map(p=>[p.id,p.name])],resourceFilter,'user')}${select('Cliente','client',clientOptions(),clientFilter)}
 ${btn('Esporta','export',{style:'outline',i:'export'})}</div></div>
 <div class="metrics">${metric('Risorse del team',people.length,'team')}${metric('Ore totali (attese)',num(totalExpected,0)+' h','clock','amber')}${metric('Ore validate',num(validated.reduce((a,p)=>a+sum(p.record.validated),0),0)+' h','check','green')}${metric('Chargeability media',denominator?num(chargeable/denominator*100)+'%':'—','target')}</div>
 <div class="resource-list">${people.map(p=>{
  const {submitted,validated}=p.record;
  const targetReached=validated && ratio(validated,p.expected)>=p.target;
  return `<article class="resource" aria-labelledby="resource-${p.id}">
   <div class="resource-heading">${roundIcon('user')}<h2 id="resource-${p.id}">${esc(p.name)}</h2>
   <div class="inline-target"><label>Target <input type="number" data-target="${p.id}" aria-label="Target ${esc(p.name)}" min="0" max="100" step=".01" value="${p.target}" ${validated||data.past||p.archived?'disabled':''}> %</label>
   ${validated?statusBadge(targetReached?'Raggiunto':'Da verificare',targetReached?'ok':'bad'):data.past||p.archived?'':`<button class="link" data-action="target" data-id="${p.id}">Salva</button>`}</div></div>
   <div class="resource-columns ${p.direct&&!submitted?'direct-resource':''}">
    ${p.direct&&!submitted?'':`<section class="panel resource-box">
     <div class="panel-head">${roundIcon('send')}<h3>Ore inviate dalla risorsa</h3>${submitted?statusBadge('INVIATO','ok','check'):statusBadge('IN COMPILAZIONE','','clock')}</div>
     ${submitted?hoursStrip(submitted,p.expected,'Ore inviate')+summaryRows(submitted,available,true):'<p class="empty">Nessun invio per questa quindicina.</p>'}
     ${submitted?.note?`<p class="resource-note"><strong>Nota della risorsa</strong> ${esc(submitted.note)}</p>`:''}
    </section>`}
    <section class="panel resource-box">
     <div class="panel-head">${roundIcon('check',validated?'green':'amber')}<h3>${p.direct&&!submitted?'Ore dell’amministratore':'Ore confermate dall’amministratore'}</h3>${validated?statusBadge('VALIDATO','ok','check'):statusBadge('IN ATTESA','','clock')}</div>
     ${validated?hoursStrip(validated,p.expected)+summaryRows(validated,available,true):'<p class="empty">Nessuna convalida per questa quindicina.</p>'}
    </section>
   </div>
  </article>`;
 }).join('') || '<p class="empty">Nessuna risorsa corrispondente.</p>'}</div>`;
}
function simulatedProjects() {
 return data.projects.filter(p=>(!p.archived||data.people.some(person=>
  Object.hasOwn(person.record.submitted?.projects || {},p.id) ||
  Object.hasOwn(person.record.validated?.projects || {},p.id)))&&(!clientFilter||p.client===clientFilter)&&(!projectFilter||p.id===projectFilter));
}
function canEditPerson(person) {
 return Boolean(matrix[person.id] && !person.record.validated && (person.record.submitted || person.self_entry));
}
function canEdit(person, project) {
 return canEditPerson(person) && ((project.resources.includes(person.id)&&!project.closed) ||
  Object.hasOwn(person.record.submitted?.projects || {},project.id));
}
function editable() {
 return Object.fromEntries(data.people.filter(p=>canEditPerson(p) && (p.record.submitted || p.simulation || sum(matrix[p.id])>0))
  .map(p=>[p.id,matrix[p.id]]));
}
function budgetRows(){
 return simulatedProjects().map(p=>{
  const pending=data.people.filter(person=>!person.record.validated && matrix[person.id]);
  const variable=pending.reduce((acc,person)=>acc+canonical((matrix[person.id].projects[p.id]||0)*(person.rate*p.realization+(data.fee||0))),0);
  const secretarial=pending.reduce((acc,person)=>acc+canonical((matrix[person.id].projects[p.id]||0)*(data.fee||0)),p.period_secretarial);
   const legacyCosts='<span title="La quota di segreteria non è stata registrata nelle convalide storiche.">—</span>';
  const feeLabel=data.fee===null && pending.length?'—':euro(secretarial);
  const current=canonical(p.period_cost+variable), overall=canonical(p.prior+current), residual=canonical(p.value-overall);
  const progress=p.value>0?Math.min(100,overall/p.value*100):overall>0?100:0;
  return `<tr><td><strong>${esc(p.client)}</strong> · ${esc(p.name)}</td><td><span class="code">${esc(p.code)}</span></td>
  <td class="numeric">${euro(p.value)}</td><td class="numeric">${euro(p.value-p.prior)}</td>
  <td class="numeric">${p.legacy_secretarial?legacyCosts:euro(current-secretarial)}</td>
  <td class="numeric">${p.legacy_secretarial?legacyCosts:feeLabel}</td>
  <td class="numeric">${euro(current)}</td>
  <td class="numeric">${euro(overall)}</td><td class="numeric ${residual<0?'negative':'positive'}"><b>${euro(residual)}</b>
  <div class="bar ${residual<0?'bad':''}" aria-hidden="true"><b style="width:${progress}%"></b></div>${residual<0?'<small>Sforamento</small>':''}</td></tr>`;
 }).join('');
}
function matrixSummary(){
 return data.people.map(p=>{
  const entry=matrix[p.id];
  if(!entry) return '<td>—</td>';
  const total=sum(entry), matches=canonical(total-p.expected)===0;
  return `<td class="${matches?'total-match':'total-mismatch'}" title="Attese ${num(p.expected)} h">${num(total)} h ${matches?icon('check'):''}</td>`;
 }).join('');
}
function matrixView() {
 const canSave=Object.keys(editable()).length>0;
 const projects=simulatedProjects();
 const unfiltered=!clientFilter&&!projectFilter;
 return `<div class="toolbar">${periodControl()}<div class="filters">${select('Cliente','client',clientOptions(),clientFilter,'building')}
 ${select('Progetto','project',[['','Tutti i progetti'],...data.projects.filter(p=>!clientFilter||p.client===clientFilter).map(p=>[p.id,p.name])],projectFilter)}</div></div>
 <section class="panel"><div class="table-wrap"><table class="table matrix"><thead><tr><th>Cliente – Progetto</th><th>Contratto</th>
 ${data.people.map(p=>`<th>${icon('user')} ${esc(p.name)}${p.self_entry?' · Le mie ore':''}</th>`).join('')}</tr></thead><tbody>
 ${projects.map(p=>`<tr><td>${icon('building')} <strong>${esc(p.client)}</strong> – ${esc(p.name)}</td><td><span class="code">${esc(p.code)}</span></td>
 ${data.people.map(person=>`<td>${canEdit(person,p)?`<input type="number" aria-label="${esc(person.name+' · '+p.name+' · ore')}" min="0" max="240" step=".01" data-matrix-project="${p.id}" data-person="${person.id}" value="${matrix[person.id].projects[p.id]||0}">`:(matrix[person.id]?.projects[p.id]??'—')}</td>`).join('')}</tr>`).join('')}
 ${unfiltered?data.activities.map((name,i)=>`<tr><td>${icon(rowIcons[i])} ${name}</td><td>—</td>${data.people.map(p=>`<td>${canEditPerson(p)&&(i>=lockedActivities||!p.record.submitted)?`<input type="number" aria-label="${esc(p.name+' '+name)}" min="0" max="240" step=".01" data-matrix-activity="${i}" data-person="${p.id}" value="${matrix[p.id].activities[i]}">`:(matrix[p.id]?.activities[i]??'—')}</td>`).join('')}</tr>`).join(''):''}
 </tbody><tfoot><tr><td colspan="2">Totale ore per risorsa (quindicina)</td>${matrixSummary()}</tr></tfoot></table></div>
 <div class="actions"><span class="start"><small>${icon('info')} Il totale di ogni risorsa deve coincidere con le ore attese. Ferie, permessi e malattia già inviate sono in sola lettura.</small></span>
 ${btn('Salva bozza','simulate',{style:'outline',i:'save',disabled:!canSave})}${btn('Conferma e convalida','validate',{i:'check',disabled:!canSave})}</div></section>
 <section class="panel budget"><h2>Budget per commessa</h2>${!data.config.configured||data.fee===null?'<p class="hint">Configura calendario e costo di segreteria prima della convalida.</p>':''}
 <div class="table-wrap"><table class="table"><thead><tr><th>Cliente – Progetto</th><th>Contratto</th><th class="numeric">Corrispettivo</th><th class="numeric">Spazio pre-quindicina</th><th class="numeric">Personale</th><th class="numeric">Segreteria</th><th class="numeric">Totale caricato</th><th class="numeric">Nuovo totale</th><th class="numeric">Nuovo residuo</th></tr></thead><tbody id="budgets">${budgetRows()}</tbody></table></div></section>`;
}
function catalogueView() {
 const activePeople=catalogue.people.filter(p=>!p.archived);
 const levels=[...new Set(activePeople.map(p=>p.seniority).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'it'));
 const people=activePeople.filter(p=>!seniorityFilter||p.seniority===seniorityFilter).sort((a,b)=>
  peopleDirection*(peopleSort==='rate'?a.rate-b.rate:a.name.localeCompare(b.name,'it')));
 const tools=catalogueTab==='projects'?btn('Nuovo progetto','project-form',{i:'building'}):
  select('Seniority','seniority',[['','Tutte le seniority'],...levels.map(level=>[level,level])],seniorityFilter,'user')+
  btn('Nuova risorsa','person-form',{i:'user'});
 const sortHeader=(key,label)=>`<th aria-sort="${peopleSort===key?(peopleDirection===1?'ascending':'descending'):'none'}"><button class="ghost" data-action="people-sort" data-id="${key}">${label} ${icon('down')}</button></th>`;
 return `<section class="panel budget"><div class="toolbar">
 <div class="project-status" role="group" aria-label="Anagrafica">${[['projects','Progetti'],['people','Risorse']].map(([key,label])=>
  `<button type="button" data-action="catalogue-tab" data-id="${key}" aria-pressed="${catalogueTab===key}">${label}</button>`).join('')}</div>
 <div class="filters">${tools}</div></div>
 <div class="table-wrap">${catalogueTab==='projects'?`<table class="table"><thead><tr><th>Cliente – Progetto</th><th>Contratto</th><th>Corrispettivo</th><th>Stato</th><th></th></tr></thead><tbody>
 ${catalogue.projects.filter(p=>!p.archived).map(p=>`<tr><td>${projectName(p)}</td><td>${esc(p.code)}</td><td>${euro(p.value)}</td>
 <td>${statusBadge(p.closed?'Concluso':'Attivo',p.closed?'':'ok')}</td><td><button class="link" data-action="project-form" data-id="${p.id}">Modifica</button></td></tr>`).join('')}</tbody></table>`:
 `<table class="table"><thead><tr>${sortHeader('name','Nome e cognome')}<th>Seniority</th>${sortHeader('rate','Tariffa oraria')}<th></th></tr></thead><tbody>
 ${people.map(p=>`<tr><td><button class="link detail-link" data-action="person-detail" data-id="${p.id}">${esc(p.name)}</button></td><td>${esc(p.seniority||'—')}</td>
 <td>${euro(p.rate)}</td><td><button class="link" data-action="person-form" data-id="${p.id}">Modifica</button></td></tr>`).join('')}</tbody></table>`}</div></section>`;
}
function showProject(id) {
 const project=adminProjects().find(p=>p.id===id);
 const people=catalogue.people.filter(person=>project.resources.includes(person.id));
 modal(esc(projectLabel(project)),`<dl class="details"><dt>Contratto</dt><dd>${esc(project.code)}</dd>
 <dt>Codice progetto</dt><dd>${esc(project.user_code)}</dd><dt>Descrizione</dt><dd>${esc(project.description||'—')}</dd>
 <dt>Budget</dt><dd>${projectBudget(project)}</dd><dt>Risorse assegnate</dt><dd>${people.length
 ?`<ul>${people.map(p=>`<li><button class="link detail-link" data-action="person-detail" data-id="${p.id}">${esc(p.name)}</button></li>`).join('')}</ul>`:'—'}</dd></dl>`);
}
function showPerson(id) {
 const person=catalogue.people.find(p=>p.id===id);
 const projects=catalogue.projects.filter(project=>!project.archived && project.resources.includes(id));
 modal(esc(person.name),`<dl class="details"><dt>Seniority</dt><dd>${esc(person.seniority||'—')}</dd>
 <dt>Tariffa oraria</dt><dd>${euro(person.rate)}</dd><dt>Progetti assegnati</dt><dd>${projects.length
 ?`<ul>${projects.map(p=>`<li>${projectName(p)}</li>`).join('')}</ul>`:'—'}</dd></dl>`);
}
function calendarPicker() {
 const year=data.year, month=calendarMonth;
 const offset=(new Date(Date.UTC(year,month,1)).getUTCDay()+6)%7;
 const count=new Date(Date.UTC(year,month+1,0)).getUTCDate();
 const prefix=`${year}-${String(month+1).padStart(2,'0')}-`;
 const days=Array.from({length:count},(_,i)=>{
  const day=i+1, date=prefix+String(day).padStart(2,'0');
  return `<button type="button" class="calendar-day" data-action="calendar-day" data-id="${date}"
   aria-label="${calendarDayLabel.format(new Date(date))}" aria-pressed="${calendarDates.has(date)}">${day}</button>`;
 });
 const selected=[...calendarDates].sort();
 return `<div class="calendar-picker">
 <div class="calendar-month">
  <button type="button" class="btn neutral" data-action="calendar-prev" aria-label="Mese precedente" ${month===0?'disabled':''}>${icon('left')}</button>
  <select id="calendar-month" aria-label="Mese" data-filter="calendar-month">${months.map((label,i)=>`<option value="${i}" ${i===month?'selected':''}>${label}</option>`).join('')}</select>
  <button type="button" class="btn neutral" data-action="calendar-next" aria-label="Mese successivo" ${month===11?'disabled':''}>${icon('right')}</button>
 </div>
 <div class="calendar-grid" role="group" aria-label="${months[month]} ${year}">
  ${calendarWeekdays.map(day=>`<span class="calendar-weekday" aria-hidden="true">${day}</span>`).join('')}
  ${'<span aria-hidden="true"></span>'.repeat(offset)}${days.join('')}
 </div>
 </div>
 <section class="calendar-selected" aria-labelledby="selected-holidays">
  <h3 id="selected-holidays">Giorni selezionati <span class="badge" aria-live="polite">${selected.length}</span></h3>
  ${selected.length?`<ul>${selected.map(date=>{
   const label=calendarDayLabel.format(new Date(date));
   return `<li><span>${label}</span><button type="button" class="ghost" data-action="calendar-remove" data-id="${date}" aria-label="Rimuovi ${label}">${icon('close')}</button></li>`;
  }).join('')}</ul>`:'<p class="hint">Nessun giorno selezionato.</p>'}
 </section>`;
}
function refreshCalendar(focus) {
 const editor=document.querySelector('#calendar-editor');
 editor.innerHTML=calendarPicker();
 (editor.querySelector(focus+':not(:disabled)') || editor.querySelector('#calendar-month')).focus();
}
function settingsView() {
 const lo=Math.max(2000,data.year-5), hi=Math.min(2099,data.year+5);
 const years=Array.from({length:hi-lo+1},(_,i)=>[String(lo+i),String(lo+i)]);
 return `<div class="toolbar">${select('Anno del calendario','calendar-year',years,String(data.year),'calendar')}</div>
 <section class="panel"><form id="calendar-form" class="form">
 <h2>Festività ${data.year} ${statusBadge(data.config.configured?'CONFIGURATO':'DA CONFIGURARE',data.config.configured?'ok':'draft')}</h2>
 <p class="calendar-help">Seleziona nel calendario i giorni di festività e le chiusure aziendali.</p>
 <div id="calendar-editor" class="calendar-editor">${calendarPicker()}</div>
 <label class="calendar-fee">Anno fiscale del costo di segreteria<select data-filter="calendar-fee-fiscal">
 <option value="${data.year}" ${data.fiscal===data.year?'selected':''}>FY ${data.year} · gennaio – settembre</option>
 <option value="${data.year+1}" ${data.fiscal===data.year+1?'selected':''}>FY ${data.year+1} · ottobre – dicembre</option>
 </select></label>
 <label class="calendar-fee">Costo di segreteria orario (€)<input name="fee" type="number" min="0" max="10000" step=".01" required value="${data.fee??''}"></label>
 <div class="actions"><button class="btn" type="submit">${icon('save')} Salva configurazione</button></div></form></section>`;
}
function modal(title,body,{i='',tone='',center=false,action=null,label='OK',confirmStyle=''}={}) {
 dialogueAction=action;
 if(dialog.open) dialog.close();
 dialog.innerHTML=`<button type="button" class="ghost close" data-action="close" aria-label="Chiudi">${icon('close')}</button>
 <div class="${center?'dialog-center':''}">${i?roundIcon(i,tone):''}<h2 id="dialog-title">${title}</h2>${body}
 ${center?`<div class="actions">${action?btn('Annulla','close',{style:'neutral'}):''}${btn(label,action?'confirm':'close',{i:i==='send'&&action?'send':'',style:confirmStyle})}</div>`:''}</div>`;
 dialog.setAttribute('aria-labelledby','dialog-title');
 dialog.showModal();
}
async function openProfile() {
 const profile=await api('/api/profile');
 modal('Modifica credenziali',`<form id="profile-form" class="form">
 <label>Nome utente<input name="username" autocomplete="username" required maxlength="120" value="${esc(profile.username)}"></label>
 <label>Password attuale<input name="current_password" type="password" autocomplete="current-password" required maxlength="256"></label>
 <label>Nuova password (facoltativa)<input name="new_password" type="password" autocomplete="new-password" minlength="12" maxlength="256"></label>
 <label>Conferma nuova password<input name="confirmation" type="password" autocomplete="new-password" maxlength="256"></label>
 <div class="actions"><button type="submit" class="btn">${icon('save')} Salva credenziali</button></div></form>`);
}
function projectForm(id) {
 const p=catalogue.projects.find(p=>p.id===id);
 modal(p?'Modifica progetto':'Nuovo progetto',`<form id="project-form" class="form" data-id="${p?.id||''}">
 <div class="form-grid">
 ${[['client','Cliente',p?.client],['name','Nome progetto',p?.name],['code','Contratto',p?.code],['user_code','Codice progetto',p?.user_code],['value','Corrispettivo (€)',p?.value,'number'],['prior','Caricato iniziale (€)',p?.prior??0,'number'],['realization','Realization (%)',p?.realization===undefined?100:canonical(p.realization*100),'number']].map(([name,label,value,type])=>`<label>${label}<input name="${name}" required type="${type||'text'}" value="${esc(value)}" ${type?'min="0" step=".01"':''}></label>`).join('')}
 <label>Stato<select name="status"><option value="open">Attivo</option><option value="closed" ${p?.closed?'selected':''}>Concluso</option></select></label></div>
 <label>Descrizione (facoltativa)<textarea name="description" rows="2" maxlength="1000">${esc(p?.description)}</textarea></label>
 <fieldset><legend>Risorse assegnate</legend><div class="checks">${catalogue.people.filter(person=>!person.archived).map(person=>`<label><input type="checkbox" name="resources" value="${person.id}" ${p?.resources.includes(person.id)?'checked':''}> ${esc(person.name)}</label>`).join('')||'Aggiungi prima una risorsa.'}</div></fieldset>
 <div class="actions">${p?`<span class="start">${btn('Elimina','delete-project',{style:'danger',i:'trash',extra:`data-id="${p.id}"`})}</span>
 ${!p.closed?btn('Concludi','conclude-project',{style:'outline',i:'check',extra:`data-id="${p.id}"`}):''}`:''}<button type="submit" class="btn">${icon('save')} Salva progetto</button></div></form>`);
}
function personForm(id) {
 const p=catalogue.people.find(p=>p.id===id);
 modal(p?'Modifica risorsa':'Nuova risorsa',`<form id="person-form" class="form" data-id="${p?.id||''}">
 <label>Nome e cognome<input name="name" required value="${esc(p?.name)}"></label>
 <div class="form-grid"><label>Nome utente<input name="username" autocomplete="off" required maxlength="120" value="${esc(p?.username)}"></label>
 <label>${p?'Nuova password (facoltativa)':'Password iniziale'}<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="256" ${p?'':'required'}></label></div>
 <div class="form-grid">
 <label>Tariffa oraria (€)<input name="rate" type="number" min="0" step=".01" required value="${p?.rate??''}"></label>
 <label>Ore lavorative giornaliere<input name="daily" type="number" min="0" max="24" step=".01" required value="${p?.daily??8}"></label>
 <label>Seniority<input name="seniority" maxlength="80" placeholder="Es. C2" value="${esc(p?.seniority)}"></label></div>
 <label>Account amministratore collegato (facoltativo)<select name="manager_oid"><option value="">Nessuno</option>
 ${catalogue.manager_accounts.map(account=>`<option value="${account.oid}" ${account.oid===p?.manager_oid?'selected':''}>${esc(account.name)} (${esc(account.username)})</option>`).join('')}</select></label>
 <div class="actions">${p?`<span class="start">${btn('Elimina','delete-person',{style:'danger',i:'trash',extra:`data-id="${p.id}"`})}</span>`:''}<button type="submit" class="btn">${icon('save')} Salva risorsa</button></div></form>`);
}
function confirmCatalogueAction(kind,action,id) {
 const project=kind==='projects', deleting=action==='delete';
 const item=catalogue[kind].find(entry=>entry.id===id);
 const label=project?projectLabel(item):item.name;
 const verb=deleting?'Elimina':'Concludi';
 const detail=project
  ?'La commessa non sarà più selezionabile per nuove ore. Le ore già inviate e validate restano consultabili.'
  :'La risorsa verrà rimossa dalle assegnazioni e perderà l’accesso. Le ore già inviate e validate restano consultabili.';
 modal(verb+(project?' progetto':' risorsa'),`<p><strong>${esc(label)}</strong></p><p>${detail}</p>`,{
  center:true,i:deleting?'trash':'check',label:verb,confirmStyle:deleting?'danger':'',action:async()=>{
   if(busy) return;
   busy=true;
   try{
    await api('/api/catalogue/lifecycle',{kind,action,id,rev:catalogue.rev||0});
    dialog.close();
    await load(period,page);
    message(project?(deleting?'Progetto eliminato.':'Progetto concluso.'):'Risorsa eliminata.');
   }catch(error){message(error.message);}
   finally{busy=false;}
  }
 });
}
function exportCSV() {
 const clients=data.projects.filter(p=>p.client===clientFilter);
 const lines=[['Quindicina','Risorsa','Ore attese','Ore inviate','Ore validate','Chargeability (%)','Target (%)']];
 data.people.filter(p=>(!resourceFilter||resourceFilter===p.id)&&(!clientFilter||clients.some(project=>
  [p.record.submitted,p.record.validated].some(item=>item?.projects[project.id]>0)))).forEach(p=>
  lines.push([periodText(period),p.name,num(p.expected),p.record.submitted?num(sum(p.record.submitted)):'',
   p.record.validated?num(sum(p.record.validated)):'',p.record.validated?num(ratio(p.record.validated,p.expected)):'',num(p.target)]));
 const safe=value=>'"'+String(value).replace(/^[\s]*[=+\-@]/,v=>"'"+v).replaceAll('"','""')+'"';
 const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.map(row=>row.map(safe).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a'); link.href=url; link.download=`timesheet-${period}.csv`; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function go(next) {
 page=next; accountOpen=false; clientFilter=''; resourceFilter=''; projectFilter=''; render();
}
const ops={
 'delete-project':id=>confirmCatalogueAction('projects','delete',id),
 'conclude-project':id=>confirmCatalogueAction('projects','conclude',id),
 'delete-person':id=>confirmCatalogueAction('people','delete',id),
 'calendar-prev':()=>{calendarMonth--;refreshCalendar('[data-action="calendar-prev"]');},
 'calendar-next':()=>{calendarMonth++;refreshCalendar('[data-action="calendar-next"]');},
 'calendar-day':date=>{
  if(!calendarDates.delete(date)) calendarDates.add(date);
  refreshCalendar(`[data-action="calendar-day"][data-id="${date}"]`);
 },
 'calendar-remove':date=>{
  calendarDates.delete(date);
  refreshCalendar('[data-action="calendar-remove"]');
 },
 prev:()=>changePeriod(shift(period,-1)),next:()=>changePeriod(shift(period,1)),
 profile:openProfile,
 account:()=>{accountOpen=!accountOpen;render();},logout:async()=>{await api('/api/logout',{}); location.reload();},
 notifications:()=>modal('Notifiche',`<p class="hint">${data.actor.role==='manager'&&!data.config.configured?
 'Configura le festività dell’anno per abilitare la convalida.':data.actor.role==='resource'&&data.people[0]?.record.validated?
 'Le ore della quindicina selezionata sono state validate.':'Nessuna nuova notifica.'}</p>`),
 'add-row':()=>{rows.push({id:'',hours:0});render();document.querySelector(`[data-row="${rows.length-1}"]`).focus();},
 'remove-row':id=>{rows.splice(Number(id),1);render();},
 clear:()=>modal('Svuotare la scheda?', '<p>Le ore e le note della bozza saranno cancellate.</p>',
  {i:'trash',center:true,label:'Svuota',action:async()=>{if(await save('save',{item:blank()},'Scheda svuotata.'))dialog.close();}}),
 save:()=>{if(rows.some(r=>!r.id)){message('Seleziona il progetto in ogni riga.');return;} return save('save',{item:editItem()},'Bozza salvata.');},
 submit:()=>{
  if(rows.some(r=>!r.id)){message('Seleziona il progetto in ogni riga.');return;}
  const item=editItem(), delta=canonical(sum(item)-data.people[0].expected);
  if(delta!==0) return modal('Impossibile inviare le ore',`<p>Lo scostamento rispetto alle ore attese deve essere pari a 0.</p><div class="error-block"><span>Scostamento attuale</span><b>${num(delta)} h</b></div>`,{i:'close',tone:'red',center:true});
  modal('Sei sicuro di voler inviare<br>le ore al manager?','<p>Dopo l’invio non potrai più modificare i dati.</p>',
   {i:'send',center:true,label:'Conferma invio',action:async()=>{if(await save('submit',{item},'Ore inviate al manager.'))dialog.close();}});
 },
 close:()=>dialog.close(),confirm:()=>dialogueAction?.(),
 export:exportCSV,
 simulate:()=>save('simulate',{entries:editable()},'Bozza della simulazione salvata.'),
 validate:()=>{
  const entries=editable();
  const bad=data.people.filter(p=>entries[p.id] && sum(entries[p.id])!==p.expected);
  if(bad.length) return modal('Ore non in quadratura',`<p>${esc(bad.map(p=>p.name).join(', '))}</p><p>Allinea ogni totale alle ore attese.</p>`,{i:'info',tone:'amber',center:true});
  if(!data.config.configured||data.fee===null) return modal('Configurazione mancante','<p>Configura calendario e costo di segreteria prima della convalida.</p>',{i:'info',tone:'amber',center:true});
  modal('Convalidare le ore della quindicina?','<p>Le modifiche saranno visibili alle risorse. Le ore inviate resteranno disponibili per il confronto.</p>',
   {i:'check',center:true,label:'Conferma convalida',action:async()=>{if(await save('validate',{entries},'Ore convalidate.'))dialog.close();}});
 },
 target:id=>{
  const input=document.querySelector(`[data-target="${id}"]`);
  if(!input.checkValidity()||!input.value){input.reportValidity();return;}
  return save('target',{id,target:Number(input.value)},'Target salvato.');
 },
 'project-status':status=>{
  statusFilter=status;
  render();
  document.querySelector(`[data-action="project-status"][data-id="${status}"]`).focus();
 },
 sort:key=>{sortDirection=key===sortKey?-sortDirection:1;sortKey=key;render();},
 'project-form':projectForm,'person-form':personForm,'project-detail':showProject,'person-detail':showPerson,
 'catalogue-tab':tab=>{catalogueTab=tab;render();},
 'people-sort':key=>{peopleDirection=key===peopleSort?-peopleDirection:1;peopleSort=key;render();}
};
document.addEventListener('click',e=>{
 const element=e.target.closest('button');
 if(!element) return;
 if(element.dataset.nav) go(element.dataset.nav);
 else if(ops[element.dataset.action]) Promise.resolve().then(()=>ops[element.dataset.action](element.dataset.id)).catch(error=>message(error.message));
});
document.addEventListener('change',e=>{
 const el=e.target;
 if(el.dataset.row!==undefined){rows[Number(el.dataset.row)].id=el.value;render();return;}
 switch(el.dataset.filter){
  case 'period':changePeriod(el.value);return;
  case 'fiscal':changePeriod(`${Number(el.value)-1}-10-1`);return;
  case 'seniority':seniorityFilter=el.value;break;
  case 'calendar-year':changePeriod(el.value+period.slice(4));return;
  case 'calendar-fee-fiscal':
   load(`${data.year}-${Number(el.value)===data.year?'01':'10'}-1`,page,true).catch(error=>message(error.message));
   return;
  case 'calendar-month':calendarMonth=Number(el.value);refreshCalendar('#calendar-month');return;
  case 'resource':resourceFilter=el.value;break;
  case 'client':clientFilter=el.value;projectFilter='';break;
  case 'project':projectFilter=el.value;break;
  case 'status':statusFilter=el.value;break;
  default:return;
 }
 render();
});
document.addEventListener('input',e=>{
 const el=e.target, v=Number(el.value)||0;
 if(el.id==='search'){
  search=el.value;
  const temp=document.createElement('template');temp.innerHTML=projects();
  document.querySelector('#project-results').innerHTML=temp.content.querySelector('#project-results').innerHTML;
 }else if(el.id==='note'){
  note=el.value; document.querySelector('#note-count').textContent=`${note.length} / 500`;
 }else if(el.dataset.hours!==undefined||el.dataset.activity!==undefined){
  if(el.dataset.hours!==undefined)rows[Number(el.dataset.hours)].hours=v;
  else activity[Number(el.dataset.activity)]=v;
  document.querySelector('#entry-stats').innerHTML=entryStats(data.people[0].expected);
 }else if(el.dataset.person){
  const item=matrix[el.dataset.person];
  if(el.dataset.matrixProject!==undefined){
   if(v)item.projects[el.dataset.matrixProject]=v;
   else delete item.projects[el.dataset.matrixProject];
  }else item.activities[Number(el.dataset.matrixActivity)]=v;
  document.querySelector('.matrix tfoot tr').innerHTML='<td colspan="2">Totale ore per risorsa (quindicina)</td>'+matrixSummary();
  document.querySelector('#budgets').innerHTML=budgetRows();
 }
});
document.addEventListener('submit',async e=>{
 const form=e.target;
 e.preventDefault();
 const fd=new FormData(form);
 if(form.id==='login-form'){
  if(busy) return;
  busy=true;
  try{
   data=await api('/api/session');
   await api('/api/login',Object.fromEntries(fd));
   await load();
  }catch(error){message(error.message);}
  finally{busy=false;}
  return;
 }
 if(form.id==='profile-form'){
  if(busy) return;
  const {username,current_password,new_password,confirmation}=Object.fromEntries(fd);
  if(new_password!==confirmation){message('Le nuove password non coincidono.');return;}
  busy=true;
  try{
   await api('/api/profile',{username,current_password,new_password});
   dialog.close();
   accountOpen=false;
   render();
   message('Credenziali aggiornate.');
  }catch(error){message(error.message);}
  finally{busy=false;}
  return;
 }
 if(form.id==='calendar-form'){
  await save('calendar',{dates:[...calendarDates].sort(),fee:Number(fd.get('fee'))},'Calendario e costo salvati.');
  return;
 }
 if(busy) return;
 busy=true;
 try{
  const model=Object.fromEntries(fd);
  const kind=form.id==='project-form'?'projects':'people';
  const numeric=kind==='projects'?['value','prior','realization']:['rate','daily'];
  numeric.forEach(field=>model[field]=Number(model[field]));
  if(kind==='projects'){model.resources=fd.getAll('resources');model.closed=model.status==='closed';}
  catalogue=await api('/api/catalogue',{kind,rev:catalogue.rev||0,id:form.dataset.id||null,...model});
  dialog.close();
  if(page==='projects'){
   search='';
   statusFilter='';
  }
  await load(period,page);
  message(kind==='projects'?'Progetto salvato.':'Risorsa salvata.');
 }catch(error){message(error.message);}
 finally{busy=false;}
});
load().catch(error=>{
 if(error.status===401){
  root.innerHTML=`<main class="login"><section class="panel login-panel"><header class="login-brand"><img src="/static/logo-blue.png" width="100" height="40" alt="KPMG"><h1>Timesheet Tool</h1></header>
  <form id="login-form" class="form"><label>Nome utente<input name="username" autocomplete="username" required maxlength="120"></label>
  <label>Password<input name="password" type="password" autocomplete="current-password" required maxlength="256"></label>
  <button type="submit" class="btn">Accedi</button></form></section>${appFooter(error.version)}</main>`;
 }else{
  root.innerHTML=`<main class="login"><h1>KPMG Timesheet Tool</h1><p>${esc(error.message)}</p><button class="btn" id="retry">Riprova</button></main>`;
  document.querySelector('#retry').addEventListener('click',()=>location.reload());
 }
 root.setAttribute('aria-busy','false');
});
