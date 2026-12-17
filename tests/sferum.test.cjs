const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'frontend/js/modules/max.js'),'utf8');
const markup=fs.readFileSync(path.join(root,'frontend/pages/max.html'),'utf8');
const ids=[...markup.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
const data={schools:['Школа № 1','Школа № 3','Школа № 4'],periods:[
 {period:'01.12-07.12.2026',startDate:'2026-12-01',endDate:'2026-12-07',teachers:{'Школа № 1':100,'Школа № 3':0,'Школа № 4':null},students:{'Школа № 1':60,'Школа № 3':30,'Школа № 4':0}},
 {period:'24.11-30.11.2026',startDate:'2026-11-24',endDate:'2026-11-30',teachers:{'Школа № 1':90,'Школа № 3':60,'Школа № 4':30},students:{'Школа № 1':30,'Школа № 3':50,'Школа № 4':10}}
]};
class El{
 constructor(tag=''){this.tag=tag;this.children=[];this.value='';this.style={};this.dataset={};this.attrs={};this.listeners={};this.classes=new Set();this.classList={toggle:(k,v)=>v?this.classes.add(k):this.classes.delete(k)};}
 append(...items){this.children.push(...items)}
 appendChild(el){this.append(el)}
 replaceChildren(){this.children=[]}
 addEventListener(k,f){this.listeners[k]=f}
 setAttribute(k,v){this.attrs[k]=v}
 querySelector(tag){for(const el of this.children){if(el.tag===tag)return el;const found=el.querySelector(tag);if(found)return found;}return null}
 scrollIntoView(){this.scrolled=true}
}
async function render({fixture=data,noChart=false,fail=false}={}){
 const elements=Object.fromEntries(ids.map(id=>[id,new El]));
 const charts={},errors=[];
 class Chart{constructor(el,c){Object.assign(this,c);charts[ids.find(id=>elements[id]===el)]=this;this.updates=0}update(){this.updates++}}
 const get=id=>{assert.ok(elements[id],'Missing HTML ID '+id);return elements[id];};
 get('schoolSort').value='number';
 const context={document:{getElementById:get,createElement:tag=>new El(tag)},matchMedia:()=>({matches:false}),fetch:async url=>({ok:!fail,status:404,json:async()=>structuredClone(fixture)}),console:{error:e=>errors.push(e)}};
 if(!noChart)context.Chart=Chart;
 await vm.runInNewContext(source,context);
 return {get,charts,errors};
}
const arr=(chart,i=0)=>Array.from(chart.data.datasets[i].data);
test('four charts share period and scale; city average includes zero and excludes null',async()=>{
 const {get,charts,errors}=await render();
 assert.equal(errors.length,0);assert.equal(Object.keys(charts).length,4);
 assert.deepEqual(arr(charts.teacherChart),[90,100]);assert.deepEqual(arr(charts.studentChart),[30,60]);
 assert.deepEqual(arr(charts.cityTeacherChart),[60,50]);assert.deepEqual(arr(charts.cityStudentChart),[30,30]);
 assert.deepEqual(arr(charts.cityTeacherChart,1),[60,60]);assert.deepEqual(arr(charts.cityStudentChart,2),[30,30]);
 for(const chart of Object.values(charts)){assert.equal(chart.options.scales.y.min,0);assert.equal(chart.options.scales.y.max,100);assert.deepEqual(Array.from(chart.data.labels),['30.11.2026','07.12.2026']);}
 assert.equal(get('cityTeacherCoverage').textContent,'Данные: 2 из 3 учреждений');
 assert.equal(get('cityTeacherValue').textContent,'50%');assert.equal(get('cityTeacherStatus').textContent,'Неполные данные');
});
test('selecting a school changes only left charts and does not fall back to older value',async()=>{
 const {get,charts}=await render();
 get('schoolsBody').children[2].listeners.click();
 assert.equal(get('selectedSchoolName').textContent,'Школа № 4');
 assert.deepEqual(arr(charts.teacherChart),[30,null]);assert.deepEqual(arr(charts.studentChart),[10,0]);
 assert.equal(get('teacherValue').textContent,'Нет данных');assert.equal(get('studentValue').textContent,'0%');
 assert.equal(charts.cityTeacherChart.updates,1);assert.equal(charts.cityStudentChart.updates,1);
 assert.equal(get('schoolsBody').children[2].querySelector('button').attrs['aria-pressed'],'true');
});
test('period selection updates all four graphs and one-report endpoints',async()=>{
 const {get,charts}=await render();
 get('fromPeriod').value='2026-12-03';get('toPeriod').value='2026-12-03';get('fromPeriod').listeners.change();
 for(const chart of Object.values(charts)){assert.equal(chart.data.labels.length,1);assert.equal(chart.options.scales.x.offset,true);assert.equal(chart.updates,2);}
 assert.deepEqual(arr(charts.cityTeacherChart),[50]);
 assert.equal(get('periodError').hidden,true);
 const lines=[];let y;
 const chart=charts.cityTeacherChart;
 chart.ctx={save(){},restore(){},setLineDash(){},beginPath(){},moveTo(x,py){y=py;},lineTo(x,py){assert.equal(py,y);},stroke(){lines.push(y)}};
 chart.chartArea={top:0,bottom:100,left:0,right:200};chart.scales={y:{getPixelForValue:v=>100-v}};chart.isDatasetVisible=()=>true;
 chart.plugins[0].beforeDatasetsDraw(chart);
 assert.deepEqual(lines,[40,25]);
});
test('invalid and empty periods clear all charts and distinguish errors',async()=>{
 const {get,charts}=await render();
 get('fromPeriod').value='2026-12-07';get('toPeriod').value='2026-11-24';get('toPeriod').listeners.change();
 assert.equal(get('periodError').hidden,false);assert.equal(get('teacherValue').textContent,'Нет данных');
 for(const chart of Object.values(charts))assert.equal(chart.data.datasets[0].data.length,0);
 get('fromPeriod').value='2025-01-01';get('toPeriod').value='2025-01-01';get('fromPeriod').listeners.change();
 assert.equal(get('periodError').hidden,true);assert.match(get('periodNote').textContent,/Нет отчётов/);
});
test('search stays independent; when chart library unavailable the cards and table work',async()=>{
 const {get,errors}=await render({noChart:true});
 assert.equal(errors.length,0);assert.match(get('dataStatus').textContent,/Chart.js не загрузился/);
 assert.equal(get('cityTeacherValue').textContent,'50%');
 get('schoolSearch').value='№ 3';get('schoolSearch').listeners.input();
 assert.equal(get('schoolsBody').children.length,1);
 assert.equal(get('cityTeacherValue').textContent,'50%');
});
test('all missing city values remain missing, not zero',async()=>{
 const fixture=structuredClone(data);fixture.periods[0].teachers=Object.fromEntries(fixture.schools.map(n=>[n,null]));
 const {get,charts}=await render({fixture});
 assert.equal(get('cityTeacherValue').textContent,'Нет данных');assert.deepEqual(arr(charts.cityTeacherChart),[60,null]);
});
