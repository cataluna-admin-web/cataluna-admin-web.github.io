// All planning is in memory. No team or membership write RPC is called.
const REVIEW='review', KEEP='keep';
const numeric=t=>{
 const m=String(t.name||'').match(/^(\d{4})\s*-\s*(\d{4})(.*)$/);
 return m?{lo:Math.min(+m[1],+m[2]),hi:Math.max(+m[1],+m[2]),first:+m[1],second:+m[2],suffix:m[3]}:null;
};
const strip=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function defaultGroups(teams){
 const groups=new Map();
 for(const t of teams){
  const n=numeric(t), k=n?'Años de nacimiento':/femenin/.test(strip(t.name))&&!/\+\d/.test(t.name)?'Femenino':'Otras categorías';
  if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t.id);
 }
 const by=new Map(teams.map(t=>[t.id,t]));
 const rank=t=>{const n=numeric(t);if(n)return -n.hi;const d=strip(t.name).match(/(\d+)\s*(?:ma|ta|ra|da)\s+division/);return d?-Number(d[1]):99;};
 return [...groups].map(([name,ids])=>({name,ids:ids.sort((a,b)=>rank(by.get(a))-rank(by.get(b))||String(by.get(a).tira).localeCompare(String(by.get(b).tira))||by.get(a).name.localeCompare(by.get(b).name,'es'))}));
}
export function suggestedDestinations(teams,groups){
 const by=new Map(teams.map(t=>[t.id,t])),out={};
 for(const g of groups)for(const [i,id] of g.ids.entries()){
  const t=by.get(id);out[id]=KEEP;
  if(!t||g.name==='Otras categorías')continue;
  const n=numeric(t);
  if(n){
   const next=g.ids.slice(i+1).map(k=>by.get(k)).filter(x=>{const v=numeric(x);return v&&v.hi<n.lo;});
   if(!next.length){out[id]=REVIEW;continue;}
   const highest=numeric(next[0]).hi;
   const cohort=next.filter(x=>numeric(x).hi===highest);
   const matching=cohort.filter(x=>x.tira===t.tira);
   out[id]=matching.length===1?matching[0].id:REVIEW;
  }else{
   const next=by.get(g.ids[i+1]);
   if(/\d+(?:ma|ta|ra|da)\s+division/.test(strip(t.name))&&next&&/\d+(?:ma|ta|ra|da)\s+division/.test(strip(next.name)))out[id]=next.id;
   else if(/\d+(?:ma|ta|ra|da)\s+division/.test(strip(t.name)))out[id]=REVIEW;
  }
 }
 return out;
}
export function seasonPlan(snapshot,{year,mode,mapping,exceptions,groupOrder}){
 const teams=snapshot.teams||[],members=snapshot.members||[];
 const by=new Map(teams.map(t=>[t.id,t])),targets=new Map();
 const delta=year-Math.max(...teams.map(t=>Number(t.season)||0));
 for(const t of teams){
  const n=numeric(t),shift=mode==='birth'&&n?delta:0;
  targets.set(t.id,{...t,name:n&&shift?String(n.first+shift)+' - '+String(n.second+shift)+n.suffix:t.name,lo:n?n.lo+shift:null,hi:n?n.hi+shift:null});
 }
 const counts=new Map();for(const m of members)counts.set(m.student_id,(counts.get(m.student_id)||0)+1);
 const rows=members.map(m=>{
  const t=by.get(m.team_id),n=t&&numeric(t);
  let choice=KEEP,reason='';
  if(Object.prototype.hasOwnProperty.call(exceptions,m.id)){choice=exceptions[m.id];reason='Excepción individual';}
  else if(mode==='birth'&&n){
   const possible=[...targets.values()].filter(x=>x.lo!==null&&m.birth_year>=x.lo&&m.birth_year<=x.hi&&x.condition===t.condition);
   const same=possible.filter(x=>x.tira===t.tira);
   const candidates=same.length?same:possible.filter(x=>x.tira==='UNICA');
   if(candidates.length===1){choice=candidates[0].id;reason='Año de nacimiento';}else{choice=REVIEW;reason='Sin destino único por edad y tira';}
  }else {choice=mapping[m.team_id]||KEEP;reason=choice===REVIEW?'Destino pendiente':'Asignación por equipo';}
  if(choice===KEEP)choice=m.team_id;
  if(choice!==REVIEW&&!targets.has(choice)){choice=REVIEW;reason='Destino inexistente';}
  const target=targets.get(choice);
  const ageWarning=!!target&&target.lo!==null&&!(m.birth_year>=target.lo&&m.birth_year<=target.hi);
  return {...m,source:t?.name||m.team_id,destination:choice,target:target?.name||'Revisión manual',reason,ageWarning,multiple:counts.get(m.student_id)>1};
 });
 const collisions=new Map();
 for(const r of rows){if(r.destination===REVIEW)continue;const key=r.student_id+'|'+r.destination;collisions.set(key,(collisions.get(key)||0)+1);}
 for(const r of rows)r.collision=r.destination!==REVIEW&&collisions.get(r.student_id+'|'+r.destination)>1;
 const projected=teams.map(t=>{
  const roster=rows.filter(r=>r.destination===t.id);return {id:t.id,name:targets.get(t.id).name,before:members.filter(m=>m.team_id===t.id).length,after:new Set(roster.map(m=>m.student_id)).size,roster,coach:t.coach,league:t.league,season:t.season};
 });
 return {rows,projected,summary:{unique:counts.size,memberships:members.length,changed:rows.filter(r=>r.destination!==REVIEW&&r.destination!==r.team_id).length,review:rows.filter(r=>r.destination===REVIEW).length,ageWarnings:rows.filter(r=>r.ageWarning).length,collisionRows:rows.filter(r=>r.collision).length,multipleStudents:[...counts.values()].filter(n=>n>1).length,projectedUnique:new Set(rows.filter(r=>r.destination!==REVIEW).map(r=>r.student_id)).size,unassigned:snapshot.unassigned_count||0}};
}
export function createSeasonPlannerModule({supabase,content,$,$$,esc,toast,XLSX,openModal,closeModal}){
 let snapshot=null,year=2027,mode='whole',groups=[],mapping={},exceptions={},plan=null,filter='',reviewOnly=false;
 const e=esc;
 function reset(){
  groups=defaultGroups(snapshot.teams);mapping=Object.fromEntries(snapshot.teams.map(t=>[t.id,KEEP]));exceptions={};plan=null;filter='';reviewOnly=false;mode='whole';
  year=Math.max(...snapshot.teams.map(t=>Number(t.season)||0),Number(String(snapshot.server_date).slice(0,4)))+1;
 }
 function invalidate(){plan=null;}
 function options(selected,includeReview=true){
  return (includeReview?'<option value="review" '+(selected===REVIEW?'selected':'')+'>Revisión manual</option>':'')+'<option value="keep" '+(selected===KEEP?'selected':'')+'>Mantener equipo</option>'+snapshot.teams.map(t=>'<option value="'+e(t.id)+'" '+(selected===t.id?'selected':'')+'>'+e(t.name)+(t.season!==year-1?' · '+e(t.season):'')+'</option>').join('');
 }
 function show(){
  const teams=snapshot.teams,by=new Map(teams.map(t=>[t.id,t]));
  const count=id=>snapshot.members.filter(m=>m.team_id===id).length;
  content.innerHTML='<div class="card"><h2>Cambio de temporada</h2><p class="section-note">Simulador seguro. Prepará los movimientos, revisá las listas y descartá o corregí el borrador. No modifica equipos, jugadores, pagos ni historial. La aplicación definitiva aún no está habilitada.</p><div class="form-grid"><label>Temporada nueva<input id="seasonYear" type="number" min="2027" max="2100" value="'+e(year)+'"></label><label>Modalidad<select id="seasonMode"><option value="whole" '+(mode==='whole'?'selected':'')+'>Equipo completo</option><option value="birth" '+(mode==='birth'?'selected':'')+'>Año de nacimiento (rangos actualizados)</option></select></label></div><p class="section-note">En modo por edad se ajustan los rangos numéricos a la temporada elegida. Las categorías sin rango requieren selección manual. Las tiras se conservan si existe un destino inequívoco. Revisá excepciones y equipos de otras temporadas.</p><div class="form-actions"><button class="btn light" id="seasonSuggest">Asignar siguiente categoría</button><button class="btn light" id="seasonReset">Descartar borrador</button><button class="btn light" id="seasonReload">Actualizar equipos actuales</button><button class="btn primary" id="seasonPreview">Simular cambio</button></div></div>'+
  groups.map((g,gi)=>'<div class="card" style="margin-top:14px"><h3>'+e(g.name)+'</h3><p class="section-note">Orden propuesto editable. En los rangos de nacimiento, las sugerencias respetan el grupo de edad y la tira. Revisá los destinos antes de simular.</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Orden</th><th>Equipo actual</th><th>Jugadores</th><th>Destino</th></tr></thead><tbody>'+g.ids.map((id,i)=>{const t=by.get(id);return '<tr><td><button class="btn light small" data-order="'+gi+':'+i+':-1" '+(!i?'disabled':'')+'>↑</button> <button class="btn light small" data-order="'+gi+':'+i+':1" '+(i===g.ids.length-1?'disabled':'')+'>↓</button></td><td>'+e(t.name)+'<small> · '+e(t.season)+' · '+e(t.tira||'')+'</small></td><td>'+count(id)+'</td><td><select data-destination="'+e(id)+'" '+(mode==='birth'&&numeric(t)?'disabled':'')+'>'+options(mapping[id]||KEEP)+'</select></td></tr>';}).join('')+'</tbody></table></div></div>').join('')+
  '<div id="seasonResult"></div>';
  $('#seasonYear').onchange=ev=>{const n=Number(ev.target.value);if(!Number.isInteger(n)||n<2027||n>2100){toast('Temporada inválida','error');ev.target.value=year;return;}year=n;invalidate();drawResult();};
  $('#seasonMode').onchange=ev=>{mode=ev.target.value;invalidate();show();};
  $('#seasonSuggest').onclick=()=>{mapping=suggestedDestinations(teams,groups);invalidate();show();};
  $('#seasonReset').onclick=()=>{if(!confirm('¿Descartar el borrador? No se modificó ningún equipo.'))return;reset();show();toast('Borrador descartado.');};
  $('#seasonReload').onclick=async()=>{if(!confirm('¿Descartar el borrador y volver a consultar los equipos actuales?'))return;snapshot=null;try{await render();}catch(ex){content.innerHTML='<div class="card"><p>'+e(ex.message||'No se pudieron cargar los equipos')+'</p></div>';}};
  $('#seasonPreview').onclick=()=>{plan=seasonPlan(snapshot,{year,mode,mapping,exceptions,groupOrder:groups});drawResult();$('#seasonResult')?.scrollIntoView({behavior:'smooth',block:'start'});};
  $$('[data-destination]',content).forEach(el=>el.onchange=()=>{mapping[el.dataset.destination]=el.value;invalidate();drawResult();});
  $$('[data-order]',content).forEach(el=>el.onclick=()=>{const [g,i,step]=el.dataset.order.split(':').map(Number),ids=groups[g].ids,j=i+step;if(j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];invalidate();show();});
  drawResult();
 }
 function drawResult(){
  const root=$('#seasonResult');if(!root)return;if(!plan){root.innerHTML='<div class="card" style="margin-top:14px"><p class="section-note">Simulá para ver la distribución final. Podés modificar o descartar el borrador cuantas veces quieras.</p></div>';return;}
  const s=plan.summary;
  root.innerHTML='<div class="card" style="margin-top:14px"><h2>Vista previa · '+year+'</h2><div class="metrics">'+[['Jugadores originales',s.unique],['Asignaciones originales',s.memberships],['Movimientos',s.changed],['Por revisar',s.review],['Edad fuera de rango',s.ageWarnings],['Coincidencias de destino',s.collisionRows],['Jugadores con múltiples equipos',s.multipleStudents],['Jugadores con destino previsto',s.projectedUnique],['Sin equipo (sin cambios)',s.unassigned]].map(([k,v])=>'<div class="metric"><div class="label">'+e(k)+'</div><div class="value">'+v+'</div></div>').join('')+'</div><p class="section-note">Las coincidencias no se eliminan automáticamente. Cada asignación original se conserva en el borrador; los conteos finales por equipo muestran jugadores únicos. Las filas pendientes no se trasladan.</p><div class="form-actions"><button class="btn light" id="seasonExport">Descargar Excel</button><button class="btn light" id="seasonBack">Volver a editar</button><button class="btn primary" disabled title="Pendiente de validar archivo histórico y ejecución transaccional">Confirmar cambio (no habilitado)</button></div></div>'+
  '<div class="card" style="margin-top:14px"><h3>Así quedarían los equipos</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>Equipo '+year+'</th><th>Antes</th><th>Después</th><th>Entrenador actual</th><th>Liga actual</th><th></th></tr></thead><tbody>'+plan.projected.map(t=>'<tr><td>'+e(t.name)+'</td><td>'+t.before+'</td><td>'+t.after+'</td><td>'+e(t.coach||'Sin asignar')+'</td><td>'+e(t.league||'Sin asignar')+'</td><td><button class="btn light small" data-roster="'+e(t.id)+'">Ver jugadores</button></td></tr>').join('')+'</tbody></table></div></div>'+
  '<div class="card" style="margin-top:14px"><h3>Revisión individual</h3><div class="form-grid"><label>Buscar jugador o equipo<input id="seasonSearch" value="'+e(filter)+'" placeholder="Apellido, equipo..."></label><label><input id="seasonReviewOnly" type="checkbox" '+(reviewOnly?'checked':'')+'> Solo casos a revisar</label></div><div id="seasonRows"></div></div>';
  $('#seasonExport').onclick=()=>{const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(plan.rows.map(r=>({Jugador:r.name,Nacimiento:r.birth_year,Origen:r.source,Destino:r.target,Motivo:r.reason,Revision:r.destination===REVIEW?'Sí':'No',Edad:r.ageWarning?'Revisar':'',Coincidencia:r.collision?'Revisar':''}))), 'Asignaciones');XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(plan.projected.map(t=>({Equipo:t.name,Antes:t.before,Despues:t.after,Entrenador:t.coach||'',Liga:t.league||''}))), 'Equipos');XLSX.writeFile(wb,'Cataluna_Simulacion_'+year+'.xlsx');};
  $('#seasonBack').onclick=()=>{$('#seasonYear')?.scrollIntoView({behavior:'smooth',block:'center'});};
  $('#seasonSearch').oninput=ev=>{filter=ev.target.value;drawRows();};
  $('#seasonReviewOnly').onchange=ev=>{reviewOnly=ev.target.checked;drawRows();};
  $$('[data-roster]',root).forEach(el=>el.onclick=()=>{const t=plan.projected.find(x=>x.id===el.dataset.roster);if(!t)return;const names=[...new Map(t.roster.map(r=>[r.student_id,r])).values()].sort((a,b)=>a.name.localeCompare(b.name,'es'));openModal(t.name+' · '+year,'<p>'+names.length+' jugadores previstos</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Jugador</th><th>Nacimiento</th><th>Equipo anterior</th></tr></thead><tbody>'+names.map(r=>'<tr><td>'+e(r.name)+'</td><td>'+e(r.birth_year)+'</td><td>'+e(r.source)+'</td></tr>').join('')+'</tbody></table></div>');});
  drawRows();
 }
 function drawRows(){
  const root=$('#seasonRows');if(!root||!plan)return;
  const q=strip(filter);
  const rows=plan.rows.filter(r=>(!reviewOnly||r.destination===REVIEW||r.ageWarning||r.collision)&&(!q||strip(r.name+' '+r.source+' '+r.target).includes(q)));
  root.innerHTML='<p class="section-note">'+rows.length+' asignaciones</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Jugador</th><th>Nacimiento</th><th>Equipo original</th><th>Destino previsto</th><th>Control</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+e(r.name)+(r.multiple?' <span class="pill">Múltiple</span>':'')+'</td><td>'+e(r.birth_year)+'</td><td>'+e(r.source)+'</td><td><select data-exception="'+e(r.id)+'">'+options(r.destination)+'</select></td><td>'+e([r.destination===REVIEW?'Pendiente':'',r.ageWarning?'Edad':'',r.collision?'Coincidencia':'',r.reason].filter(Boolean).join(' · '))+'</td></tr>').join('')+'</tbody></table></div>';
  $$('[data-exception]',root).forEach(el=>el.onchange=()=>{exceptions[el.dataset.exception]=el.value;plan=seasonPlan(snapshot,{year,mode,mapping,exceptions,groupOrder:groups});drawResult();});
 }
 async function render(){
  content.innerHTML='<div class="card"><p>Cargando fotografía actual de equipos...</p></div>';
  if(!snapshot){const {data,error}=await supabase.rpc('admin_season_snapshot');if(error)throw error;if(!Array.isArray(data?.teams)||!Array.isArray(data?.members)||!data.teams.length)throw Error('No hay equipos activos para simular.');snapshot=data;reset();}
  show();
 }
 return {render};
}
