import { DB } from './max-demo-data.js';
const MIN_T=60, TARGET_T=75, MIN_S=20, TARGET_S=30;
let selectedSchool=DB.schools[0], teacherChart, studentChart;
const $=id=>document.getElementById(id);
const fmt=v=>v==null?'Нет данных':Number(v).toLocaleString('ru-RU',{maximumFractionDigits:1})+'%';
function status(v,min,target){if(v==null)return ['Нет данных','mid'];if(v>=target)return ['Цель достигнута','good'];if(v>=min)return ['Минимум выполнен','mid'];return ['Ниже минимума','bad'];}
function makeChart(canvasId,kind,min,target){
 const ctx=$(canvasId);
 return new Chart(ctx,{type:'line',data:{labels:[],datasets:[
  {label:'Динамика',data:[],borderColor:'#3978d6',backgroundColor:'rgba(57,120,214,.10)',borderWidth:2.6,pointRadius:2.5,pointHoverRadius:5,tension:.25,spanGaps:false,fill:true},
  {label:'Минимум '+min+'%',data:[],borderColor:'#e05252',borderWidth:1.7,borderDash:[7,5],pointRadius:0,pointHoverRadius:0,tension:0,fill:false},
  {label:'Цель '+target+'%',data:[],borderColor:'#32a852',borderWidth:1.7,borderDash:[7,5],pointRadius:0,pointHoverRadius:0,tension:0,fill:false}
 ]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:false},tooltip:{backgroundColor:'#202938',padding:11,callbacks:{label:c=>c.dataset.label+': '+(c.parsed.y==null?'нет данных':fmt(c.parsed.y))}}},scales:{x:{grid:{display:false},ticks:{maxRotation:45,minRotation:35,maxTicksLimit:9,color:'#748095',font:{size:11}}},y:{min:0,max:100,ticks:{stepSize:20,color:'#748095',callback:v=>v+'%'},grid:{color:'#e9edf3'},title:{display:true,text:'Доля, %',color:'#748095'}}}}});
}
function fillPeriods(){
 const from=$('fromPeriod'),to=$('toPeriod');
 DB.periods.forEach((p,i)=>{from.add(new Option(p.period,i));to.add(new Option(p.period,i));});
 from.value='0';to.value=String(DB.periods.length-1);
}
function rangeData(){
 let a=Number($('fromPeriod').value),b=Number($('toPeriod').value);
 if(a>b){[a,b]=[b,a];$('fromPeriod').value=a;$('toPeriod').value=b;}
 return DB.periods.slice(a,b+1);
}
function draw(){
 const rows=rangeData(),labels=rows.map(x=>x.period);
 const t=rows.map(x=>x.teachers[selectedSchool]??null),s=rows.map(x=>x.students[selectedSchool]??null);
 const lastT=[...t].reverse().find(x=>x!=null),lastS=[...s].reverse().find(x=>x!=null);
 $('teacherValue').textContent=fmt(lastT);$('studentValue').textContent=fmt(lastS);
 for(const [id,v,min,target] of [['teacherStatus',lastT,MIN_T,TARGET_T],['studentStatus',lastS,MIN_S,TARGET_S]]){
  const [txt,cls]=status(v,min,target);$(id).textContent=txt;$(id).className='status '+cls;
 }
 function updateChart(chart,data,min,target){
  chart.data.labels=labels;chart.data.datasets[0].data=data;
  chart.data.datasets[1].data=labels.map(()=>min);chart.data.datasets[2].data=labels.map(()=>target);chart.update();
 }
 updateChart(teacherChart,t,MIN_T,TARGET_T);updateChart(studentChart,s,MIN_S,TARGET_S);
}
function buildTable(){
 const body=$('schoolsBody');body.innerHTML='';
 const latest=DB.periods[DB.periods.length-1];
 DB.schools.forEach((name,i)=>{
  const tr=document.createElement('tr');tr.dataset.school=name;
  const td1=document.createElement('td');td1.className='school';td1.textContent=name;
  const td2=document.createElement('td');td2.className='num';td2.textContent=fmt(latest.teachers[name]);
  const td3=document.createElement('td');td3.className='num';td3.textContent=fmt(latest.students[name]);
  const td4=document.createElement('td');td4.style.textAlign='right';td4.innerHTML='<span class="pill">Открыть</span>';
  tr.append(td1,td2,td3,td4);tr.addEventListener('click',()=>{selectedSchool=name;[...body.children].forEach(r=>r.classList.toggle('selected',r===tr));draw();});
  if(i===0)tr.classList.add('selected');body.appendChild(tr);
 });
}
fillPeriods();buildTable();
teacherChart=makeChart('teacherChart','teachers',MIN_T,TARGET_T);
studentChart=makeChart('studentChart','students',MIN_S,TARGET_S);
$('fromPeriod').addEventListener('change',draw);$('toPeriod').addEventListener('change',draw);
draw();
