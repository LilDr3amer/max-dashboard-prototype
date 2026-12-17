const $=id=>document.getElementById(id);
const set=(id,value)=>{$(id).textContent=value;};
const MIN_T=60, TARGET_T=75, MIN_S=20, TARGET_S=30;
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const validPercent=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
const fmt=v=>validPercent(v)?v.toLocaleString('ru-RU',{maximumFractionDigits:1})+'%':'Нет данных';
const schoolNumber=name=>Number(name.match(/№\s*(\d+)/u)?.[1]??Infinity);
const byNumber=(a,b)=>(schoolNumber(a)-schoolNumber(b))||a.localeCompare(b,'ru',{numeric:true});
const dateLabel=s=>s.split('-').reverse().join('.');
let DB,selectedSchool,rows=[],charts={};

function status(v,min,target,complete=true){
 if(!validPercent(v))return ['Нет данных','mid'];
 if(!complete)return ['Неполные данные','mid'];
 if(v>=target)return ['Цель достигнута','good'];
 if(v>=min)return ['Минимум выполнен','mid'];
 return ['Ниже минимума','bad'];
}
function average(period,metric){
 const values=Object.values(period[metric]??{}).filter(validPercent);
 const total=new Set([...Object.keys(period.teachers??{}),...Object.keys(period.students??{})]).size;
 return {value:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,count:values.length,total};
}

// A single report has no line segment; keep both threshold lines visible.
const singlePeriodThresholds={
 id:'maxSinglePeriodThresholds',
 beforeDatasetsDraw(chart){
  if(chart.data.labels.length!==1)return;
  const {ctx,chartArea:area,scales:{y}}=chart;
  if(!area||!y)return;
  ctx.save();
  for(const index of [1,2]){
   const dataset=chart.data.datasets[index],value=dataset.data[0];
   if(value==null||!chart.isDatasetVisible(index))continue;
   const py=y.getPixelForValue(value);
   if(py<area.top||py>area.bottom)continue;
   ctx.strokeStyle=dataset.borderColor;ctx.lineWidth=dataset.borderWidth;
   ctx.setLineDash(dataset.borderDash);ctx.beginPath();ctx.moveTo(area.left,py);ctx.lineTo(area.right,py);ctx.stroke();
  }
  ctx.restore();
 }
};
function makeChart(canvasId,min,target){
 return new Chart($(canvasId),{type:'line',plugins:[singlePeriodThresholds],data:{labels:[],datasets:[
  {label:'Динамика',data:[],borderColor:'#3978d6',backgroundColor:'rgba(57,120,214,.10)',borderWidth:2.6,pointRadius:2.5,pointHoverRadius:5,tension:.25,spanGaps:false,fill:true},
  {label:'Минимум '+min+'%',data:[],borderColor:'#e05252',borderWidth:1.7,borderDash:[7,5],pointRadius:0,pointHoverRadius:0,tension:0,fill:false},
  {label:'Цель '+target+'%',data:[],borderColor:'#32a852',borderWidth:1.7,borderDash:[7,5],pointRadius:0,pointHoverRadius:0,tension:0,fill:false}
 ]},options:{
  responsive:true,maintainAspectRatio:false,
  animation:motion.matches?false:{duration:550,easing:'easeOutQuart'},
  interaction:{mode:'index',intersect:false},
  plugins:{legend:{display:false},tooltip:{backgroundColor:'#202938',padding:11,callbacks:{
   title:items=>items[0]?.chart.reportPeriods?.[items[0].dataIndex]??'',
   label:c=>c.dataset.label+': '+fmt(c.parsed.y),
   footer:items=>{const c=items[0],coverage=c?.chart.coverage?.[c.dataIndex];return coverage?'Данные: '+coverage.count+' из '+coverage.total+' учреждений':'';}
  }}},
  scales:{x:{grid:{display:false},ticks:{maxRotation:0,minRotation:0,maxTicksLimit:8,color:'#748095',font:{size:11}}},y:{min:0,max:100,ticks:{stepSize:20,color:'#748095',callback:v=>v+'%'},grid:{color:'#e9edf3'},title:{display:true,text:'Доля, %',color:'#748095'}}}
 }});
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
function updateChart(chart,data,min,target,coverage){
 if(!chart)return;
 const labels=rows.map(p=>dateLabel(p.endDate));
 chart.reportPeriods=rows.map(p=>p.period?.trim()||dateLabel(p.startDate)+' — '+dateLabel(p.endDate));
 chart.coverage=coverage;
 chart.options.scales.x.offset=labels.length===1;
 chart.options.animation=motion.matches?false:{duration:550,easing:'easeOutQuart'};
 chart.data.labels=labels;
 chart.data.datasets[0].data=data;
 chart.data.datasets[1].data=labels.map(()=>min);
 chart.data.datasets[2].data=labels.map(()=>target);
 chart.update();
}
function renderMetric(prefix,data,min,target,coverage){
 // All cards and the table use the same last selected report, not an older non-empty value.
 const value=data.at(-1)??null,latest=coverage?.at(-1);
 set(prefix+'Value',fmt(value));
 const [txt,cls]=status(value,min,target,!latest||latest.count===latest.total);
 set(prefix+'Status',txt);$(prefix+'Status').className='status '+cls;
 if(coverage)set(prefix+'Coverage',latest?'Данные: '+latest.count+' из '+latest.total+' учреждений':'Нет отчётов за выбранный период');
 updateChart(charts[prefix],data,min,target,coverage);
}
function renderSchool(){
 set('selectedSchoolName',selectedSchool);
 renderMetric('teacher',rows.map(p=>p.teachers?.[selectedSchool]??null),MIN_T,TARGET_T);
 renderMetric('student',rows.map(p=>p.students?.[selectedSchool]??null),MIN_S,TARGET_S);
}
function renderCity(){
 const teachers=rows.map(p=>average(p,'teachers')),students=rows.map(p=>average(p,'students'));
 renderMetric('cityTeacher',teachers.map(r=>r.value),MIN_T,TARGET_T,teachers);
 renderMetric('cityStudent',students.map(r=>r.value),MIN_S,TARGET_S,students);
}
function draw(){
 const a=$('fromPeriod').value,b=$('toPeriod').value,invalid=!a||!b||a>b;
 rows=rangeData();
 for(const id of ['fromPeriod','toPeriod'])$(id).setAttribute('aria-invalid',String(invalid));
 $('periodNote').classList.toggle('period-invalid',invalid);
 $('periodError').hidden=!invalid;
 set('periodError',invalid?(!a||!b?'Укажите дату начала и дату окончания.':'Дата начала не может быть позже даты окончания.'):'');
 set('periodNote',invalid?'Некорректный диапазон дат.':rows.length?'Отчётов: '+rows.length+' · '+dateLabel(rows[0].startDate)+' — '+dateLabel(rows.at(-1).endDate)+'.':'Нет отчётов за выбранные даты.');
 renderSchool();renderCity();buildTable();
}
function selectSchool(name){
 if(name!==selectedSchool){
  selectedSchool=name;
  for(const row of $('schoolsBody').children){
   const selected=row.dataset.school===name;
   row.classList.toggle('selected',selected);
   row.querySelector('button')?.setAttribute('aria-pressed',String(selected));
  }
  renderSchool(); // city series is not recalculated or animated when selecting a school
 }
 $('schoolCard').scrollIntoView({behavior:motion.matches?'auto':'smooth',block:'start'});
}
function buildTable(){
 const body=$('schoolsBody');body.replaceChildren();
 const latest=rows.at(-1);
 const query=$('schoolSearch').value.trim().toLocaleLowerCase('ru');
 const order=$('schoolSort').value;
 const names=DB.schools.filter(n=>n.toLocaleLowerCase('ru').includes(query));
 names.sort((a,b)=>{
  if(order==='number')return byNumber(a,b);
  if(order==='name')return a.localeCompare(b,'ru',{numeric:true});
  return (latest?.[order]?.[b]??-1)-(latest?.[order]?.[a]??-1)||a.localeCompare(b,'ru',{numeric:true});
 });
 set('schoolCount',names.length+' из '+DB.schools.length);
 for(const name of names){
  const tr=document.createElement('tr');tr.dataset.school=name;
  const td1=document.createElement('td');td1.className='school';td1.textContent=name;
  const td2=document.createElement('td');td2.className='num';td2.textContent=fmt(latest?.teachers?.[name]);
  const td3=document.createElement('td');td3.className='num';td3.textContent=fmt(latest?.students?.[name]);
  const td4=document.createElement('td');td4.style.textAlign='right';
  const button=document.createElement('button');button.type='button';button.className='pill max-open-school';button.textContent='Открыть';
  button.setAttribute('aria-label','Открыть '+name);button.setAttribute('aria-pressed',String(name===selectedSchool));td4.append(button);
  tr.append(td1,td2,td3,td4);tr.addEventListener('click',()=>selectSchool(name));
  tr.classList.toggle('selected',name===selectedSchool);body.appendChild(tr);
 }
}
async function init(){
 try{
  const response=await fetch('../data/max.json',{cache:'no-store'});
  if(!response.ok)throw new Error('HTTP '+response.status);
  DB=await response.json();
  if(!DB.schools?.length||!DB.periods?.length)throw new Error('Empty data');
  DB.periods.sort((a,b)=>a.endDate.localeCompare(b.endDate)||a.startDate.localeCompare(b.startDate));
  selectedSchool=[...DB.schools].sort(byNumber)[0];
  $('dataStatus').hidden=true;
  fillPeriods();
  if(typeof Chart!=='undefined'){
   for(const [prefix,min,target] of [['teacher',MIN_T,TARGET_T],['student',MIN_S,TARGET_S],['cityTeacher',MIN_T,TARGET_T],['cityStudent',MIN_S,TARGET_S]])
    charts[prefix]=makeChart(prefix+'Chart',min,target);
  }else{
   $('dataStatus').hidden=false;set('dataStatus','Chart.js не загрузился. Проверьте интернет; показатели и таблица доступны.');
  }
  $('schoolSearch').addEventListener('input',buildTable);
  $('schoolSort').addEventListener('change',buildTable);
  $('fromPeriod').addEventListener('change',draw);$('toPeriod').addEventListener('change',draw);
  draw();
 }catch(error){
  console.error(error);$('dataStatus').hidden=false;
  set('dataStatus','Нет локальных данных Сферум. Выполните python scripts/import_max.py и обновите страницу.');
 }
}
init();
