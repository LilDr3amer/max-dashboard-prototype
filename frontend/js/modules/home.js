const $ = id => document.getElementById(id);
const set = (id, value) => { $(id).textContent = value; };
const validPercent = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;
const count = v => Number.isFinite(v) ? v.toLocaleString('ru-RU') : '—';
const percent = (v, digits=1) => Number.isFinite(v) ? v.toLocaleString('ru-RU',{maximumFractionDigits:digits})+'%' : '—';
const date = value => value.split('-').reverse().join('.');
const range = (from,to) => from===to ? date(from) : date(from)+' — '+date(to);
const share = (n,total) => total ? percent(100*n/total) : '—';

function latest(periods) {
    if (!Array.isArray(periods) || !periods.length) throw new Error('Нет отчётных периодов');
    return [...periods].sort((a,b)=>a.endDate.localeCompare(b.endDate)||a.startDate.localeCompare(b.startDate)).at(-1);
}

function average(values) {
    const available=Object.values(values).filter(validPercent);
    return {value:available.length ? available.reduce((sum,v)=>sum+v,0)/available.length : null, count:available.length};
}

function bar(id,value) {
    $(id).style.width=validPercent(value) ? value+'%' : '0%';
}

function renderMax(data) {
    const p=latest(data.periods);
    const schools=new Set([...Object.keys(p.teachers),...Object.keys(p.students)]);
    if (!schools.size) throw new Error('Нет учреждений Сферум');
    for (const [metric,prefix] of [['teachers','maxTeachers'],['students','maxStudents']]) {
        const result=average(p[metric]);
        set(prefix,percent(result.value));
        bar(prefix+'Bar',result.value);
        set(prefix+'Coverage','Данные: '+count(result.count)+' из '+count(schools.size)+' учреждений');
    }
    set('maxSummary','Учреждений в отчёте: '+count(schools.size));
    set('maxPeriod',range(p.startDate,p.endDate));
}

function renderUb(data) {
    const p=latest(data.periods);
    const schools=Object.values(p.schools);
    if (!schools.length) throw new Error('Нет учреждений УБ ЦОК');
    const population=schools.reduce((sum,s)=>sum+s.total,0);
    set('ubRate',percent(p.rate,2));
    bar('ubRateBar',p.rate);
    set('ubActual',Number.isFinite(p.actual)?count(p.actual)+' чел.':'—');
    set('ubPopulation','Из '+count(population)+' педагогов и обучающихся');
    const available=Object.values(p.values).filter(v=>Number.isFinite(v)).length;
    set('ubCoverage','Данные: '+count(available)+' из '+count(schools.length)+' учреждений');
    set('ubSummary',p.complete?'Учреждений в отчёте: '+count(schools.length):'Неполные данные по учреждениям');
    if(validPercent(data.minimumPercent)&&validPercent(data.targetPercent)) {
        set('ubThreshold','Минимум — '+percent(data.minimumPercent)+' · Цель — '+percent(data.targetPercent));
        $('ubTargetMarker').style.left=data.targetPercent+'%';
    }
    set('ubPeriod',range(p.startDate,p.endDate));
}

function renderPos(data) {
    if (!Array.isArray(data.appeals)) throw new Error('Нет реестра ПОС');
    const rows=data.appeals,total=rows.length;
    const approved=rows.filter(r=>r.approved===true).length;
    const remarks=rows.filter(r=>r.hasRemarks===true).length;
    const approvalUnknown=rows.filter(r=>r.approved!==true&&r.approved!==false).length;
    const remarksUnknown=rows.filter(r=>r.hasRemarks!==true&&r.hasRemarks!==false).length;
    set('posTotal',count(total));
    set('posApproved',count(approved));
    set('posRemarks',count(remarks));
    set('posApprovalNote',share(approved,total)+(approvalUnknown?' · Без данных: '+count(approvalUnknown):''));
    set('posRemarksNote',share(remarks,total)+(remarksUnknown?' · Без данных: '+count(remarksUnknown):''));
    const dates=rows.map(r=>r.submitted).filter(Boolean).sort();
    set('posPeriod',dates.length?range(dates[0],dates.at(-1)):'Нет обращений');
    set('posSummary',total?'Последнее обращение: '+(dates.length?date(dates.at(-1)):'—'):'Обращений нет');
}

async function load(file, prefix, render, script) {
    try {
        const response=await fetch('data/'+file,{cache:'no-store'});
        if (!response.ok) throw new Error('HTTP '+response.status);
        render(await response.json());
    } catch(error) {
        console.error(file,error);
        set(prefix+'Summary','Нет данных. Выполните python scripts/'+script);
        $(prefix+'Summary').classList.add('home-load-error');
        set(prefix+'Period','Нет данных');
    }
}

Promise.all([
    load('max.json','max',renderMax,'import_max.py'),
    load('ub-cok.json','ub',renderUb,'import_ub_cok.py'),
    load('pos.json','pos',renderPos,'import_pos.py')
]);
