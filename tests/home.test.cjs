const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'frontend/js/modules/home.js'),'utf8');
const markup=fs.readFileSync(path.join(root,'frontend/index.html'),'utf8');
const ids=[...markup.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
const fixtures={
    'max.json':{periods:[
        {startDate:'2026-12-02',endDate:'2026-12-09',teachers:{A:100,B:0,C:null},students:{A:60,B:30,C:0}},
        {startDate:'2026-11-25',endDate:'2026-12-02',teachers:{A:10},students:{A:10}}
    ]},
    'ub-cok.json':{minimumPercent:12,targetPercent:15,periods:[
        {startDate:'2026-11-30',endDate:'2026-12-06',schools:{A:{total:100},B:{total:900}},values:{A:0,B:20},actual:20,rate:2,complete:true}
    ]},
    'pos.json':{appeals:[
        {submitted:'2026-12-16',approved:null,hasRemarks:null},
        {submitted:'2026-09-14',approved:true,hasRemarks:false},
        {submitted:'2026-10-01',approved:false,hasRemarks:true}
    ]}
};
async function render(data=fixtures) {
    const elements=Object.fromEntries(ids.map(id=>[id,{textContent:'',style:{},classList:{add(){}}}]));
    const calls=[];
    await vm.runInNewContext(source,{
        document:{getElementById:id=>{assert.ok(elements[id],'Missing HTML ID '+id);return elements[id];}},
        console:{error(){}},
        fetch:async(url,options)=>{
            calls.push(url);
            assert.equal(options.cache,'no-store');
            const file=url.split('/').at(-1);
            return {ok:Object.hasOwn(data,file),status:404,json:async()=>data[file]};
        }
    });
    return {elements,calls};
}
const ru=(n,digits=1)=>n.toLocaleString('ru-RU',{maximumFractionDigits:digits})+'%';
test('latest MAX period, zeros included, missing values excluded',async()=>{
    const {elements:e,calls}=await render();
    assert.equal(e.maxTeachers.textContent,'50%');
    assert.equal(e.maxStudents.textContent,'30%');
    assert.equal(e.maxTeachersCoverage.textContent,'Данные: 2 из 3 учреждений');
    assert.equal(e.maxStudentsCoverage.textContent,'Данные: 3 из 3 учреждений');
    assert.equal(e.maxTeachersBar.style.width,'50%');
    assert.equal(e.maxPeriod.textContent,'02.12.2026 — 09.12.2026');
    assert.deepEqual(calls,['data/max.json','data/ub-cok.json','data/pos.json']);
});
test('UB COK uses reported city rate and counts, not school average',async()=>{
    const {elements:e}=await render();
    assert.equal(e.ubRate.textContent,'2%');
    assert.equal(e.ubActual.textContent,'20 чел.');
    assert.equal(e.ubCoverage.textContent,'Данные: 2 из 2 учреждений');
    assert.equal(e.ubPeriod.textContent,'30.11.2026 — 06.12.2026');
});
test('POS includes incomplete appeals without treating them as negative answers',async()=>{
    const {elements:e}=await render();
    assert.equal(e.posTotal.textContent,'3');
    assert.equal(e.posApproved.textContent,'1');
    assert.equal(e.posRemarks.textContent,'1');
    assert.equal(e.posApprovalNote.textContent,ru(100/3)+' · Без данных: 1');
    assert.equal(e.posRemarksNote.textContent,ru(100/3)+' · Без данных: 1');
    assert.equal(e.posPeriod.textContent,'14.09.2026 — 16.12.2026');
});
test('missing service does not block its neighbors',async()=>{
    const {'max.json':_,...data}=fixtures;
    const {elements:e}=await render(data);
    assert.equal(e.maxPeriod.textContent,'Нет данных');
    assert.match(e.maxSummary.textContent,/import_max\.py/);
    assert.equal(e.ubRate.textContent,'2%');
    assert.equal(e.posTotal.textContent,'3');
});
test('no observations are not rendered as 0%; empty POS is valid',async()=>{
    const data={...fixtures,'max.json':{periods:[{startDate:'2026-12-02',endDate:'2026-12-09',teachers:{A:null},students:{A:0}}]},'pos.json':{appeals:[]}};
    const {elements:e}=await render(data);
    assert.equal(e.maxTeachers.textContent,'—');
    assert.equal(e.maxStudents.textContent,'0%');
    assert.equal(e.posTotal.textContent,'0');
    assert.equal(e.posPeriod.textContent,'Нет обращений');
});
