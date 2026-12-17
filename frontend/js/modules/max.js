let DB;
try {
 const response=await fetch('../data/max.json',{cache:'no-store'});
 if(!response.ok)throw new Error('HTTP '+response.status);
 DB=await response.json();
 if(!DB.schools?.length||!DB.periods?.length)throw new Error('Empty data');
 document.getElementById('dataStatus').hidden=true;
} catch(error) {
 document.getElementById('dataStatus').textContent='Нет локальных данных Сферум. Выполните python scripts/import_max.py и обновите страницу.';
 throw error;
}
const MIN_T=60, TARGET_T=75, MIN_S=20, TARGET_S=30;
let selectedSchool=DB.schools[0], teacherChart, studentChart;
const $=id=>document.getElementById(id);
const schoolNumber=name=>Number(name.match(/№\s*(\d+)/u)?.[1]??Infinity);
const byNumber=(a,b)=>(schoolNumber(a)-schoolNumber(b))||a.localeCompare(b,'ru',{numeric:true});
selectedSchool=[...DB.schools].sort(byNumber)[0];
const fmt=v=>v==null?'Нет данных':Number(v).toLocaleString('ru-RU',{maximumFractionDigits:1})+'%';
function status(v,min,target){if(v==null)return ['Нет данных','mid'];if(v>=target)return ['Цель достигнута','good'];if(v>=min)return ['Минимум выполнен','mid'];return ['Ниже минимума','bad'];}
function makeChart(canvasId,kind,min,target){
 const ctx=$(canvasId);
 return new Chart(ctx,{type:'line',data:{labels:[],datasets:[
  {label:'Динамика',data:[],borderColor:'#3978d6',backgroundColor:'rgba(57,120,214,.10)',borderWidth:2.6,pointRadius:2.5,pointHoverRadius:5,tension:.25,spanGaps:false,fill:true},
  {label:'Минимум '+min+'%',data:[],borderColor:'#e05252',borderWidth:1.7,borderDash:[7,5],pointRadius:0,pointHoverRadius:0,tension:0,fill:false},
  {label:'Цель '+target+'%',data:[],borderColor:'#32a852',borderWidth:1.7,borderDash:[7,5],pointRadius:0,pointHoverRadius:0,tension:0,fill:false}
 ]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:false},tooltip:{backgroundColor:'#202938',padding:11,callbacks:{title:items=>items[0]?.chart.reportPeriods?.[items[0].dataIndex]??'',label:c=>c.dataset.label+': '+(c.parsed.y==null?'нет данных':fmt(c.parsed.y))}}},scales:{x:{grid:{display:false},ticks:{maxRotation:0,minRotation:0,maxTicksLimit:8,color:'#748095',font:{size:11}}},y:{min:0,max:100,ticks:{stepSize:20,color:'#748095',callback:v=>v+'%'},grid:{color:'#e9edf3'},title:{display:true,text:'Доля, %',color:'#748095'}}}}});
}
function fillPeriods(){
 const from=$('fromPeriod'),to=$('toPeriod');
 const min=DB.periods.map(p=>p.startDate).sort()[0],max=DB.periods.at(-1).endDate;
 for(const el of [from,to]){el.min=min;el.max=max;}
 from.value=min;to.value=max;
}
function rangeData(){
 const a=$('fromPeriod').value,b=$('toPeriod').value;
 if(!a||!b||a>b)return [];
 return DB.periods.filter(p=>p.startDate<=b&&p.endDate>=a);
}
const dateLabel=s=>s.split('-').reverse().join('.');
function draw(){
 $('selectedSchoolName').textContent=selectedSchool;
 const rows=rangeData(),labels=rows.map(x=>dateLabel(x.endDate));
 const a=$('fromPeriod').value,b=$('toPeriod').value;
 $('periodNote').textContent=!a||!b||a>b?'Укажите корректный диапазон дат.':rows.length?'Отчётов: '+rows.length+' · '+dateLabel(rows[0].startDate)+' — '+dateLabel(rows.at(-1).endDate)+'.':'Нет отчётов за выбранные даты.';
 buildTable(rows);
 const t=rows.map(x=>x.teachers[selectedSchool]??null),s=rows.map(x=>x.students[selectedSchool]??null);
 const lastT=[...t].reverse().find(x=>x!=null),lastS=[...s].reverse().find(x=>x!=null);
 $('teacherValue').textContent=fmt(lastT);$('studentValue').textContent=fmt(lastS);
 $('teacherActual').textContent=fmt(lastT);$('studentActual').textContent=fmt(lastS);
 for(const [id,v,min,target] of [['teacherStatus',lastT,MIN_T,TARGET_T],['studentStatus',lastS,MIN_S,TARGET_S]]){
  const [txt,cls]=status(v,min,target);$(id).textContent=txt;$(id).className='status '+cls;
 }
 function updateChart(chart,data,min,target){
  chart.reportPeriods=rows.map(x=>x.period.trim());chart.data.labels=labels;chart.data.datasets[0].data=data;
  chart.data.datasets[1].data=labels.map(()=>min);chart.data.datasets[2].data=labels.map(()=>target);chart.update();
 }
 updateChart(teacherChart,t,MIN_T,TARGET_T);updateChart(studentChart,s,MIN_S,TARGET_S);
}
function buildTable(rows){
 const body=$('schoolsBody');body.innerHTML='';
 const latest=rows.at(-1);
 const query=$('schoolSearch').value.trim().toLocaleLowerCase('ru');
 const order=$('schoolSort').value;
 const names=DB.schools.filter(n=>n.toLocaleLowerCase('ru').includes(query));
 names.sort((a,b)=>{
  if(order==='number')return byNumber(a,b);
  if(order==='name')return a.localeCompare(b,'ru',{numeric:true});
  return (latest?.[order]?.[b]??-1)-(latest?.[order]?.[a]??-1)||a.localeCompare(b,'ru',{numeric:true});
 });
 $('schoolCount').textContent=names.length+' из '+DB.schools.length;
 names.forEach((name,i)=>{
  const tr=document.createElement('tr');tr.dataset.school=name;
  const td1=document.createElement('td');td1.className='school';td1.textContent=name;
  const td2=document.createElement('td');td2.className='num';td2.textContent=fmt(latest?.teachers[name]);
  const td3=document.createElement('td');td3.className='num';td3.textContent=fmt(latest?.students[name]);
  const td4=document.createElement('td');td4.style.textAlign='right';td4.innerHTML='<span class="pill">Открыть</span>';
  tr.append(td1,td2,td3,td4);tr.addEventListener('click',()=>{selectedSchool=name;[...body.children].forEach(r=>r.classList.toggle('selected',r===tr));draw();$('schoolCard').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});});
  if(name===selectedSchool)tr.classList.add('selected');body.appendChild(tr);
 });
}
$('schoolSearch').addEventListener('input',()=>buildTable(rangeData()));
$('schoolSort').addEventListener('change',()=>buildTable(rangeData()));
fillPeriods();
teacherChart=makeChart('teacherChart','teachers',MIN_T,TARGET_T);
studentChart=makeChart('studentChart','students',MIN_S,TARGET_S);
$('fromPeriod').addEventListener('change',draw);$('toPeriod').addEventListener('change',draw);
draw();
