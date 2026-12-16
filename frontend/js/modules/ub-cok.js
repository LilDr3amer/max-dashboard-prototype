const $ = id => document.getElementById(id);
const fmt = value => value == null ? '—' : Number(value).toLocaleString('ru-RU', {maximumFractionDigits: 0});
const pct = value => value == null ? '—' : Number(value).toLocaleString('ru-RU', {maximumFractionDigits: 2}) + '%';
const dateLabel = date => date.split('-').reverse().join('.');
const shortDate = date => dateLabel(date).slice(0, 5);
const periodLabel = p => shortDate(p.startDate) + '–' + dateLabel(p.endDate);
const schoolNumber = name => Number(name.match(/№\s*(\d+)/u)?.[1] ?? Infinity);
const byNumber = (a, b) => (schoolNumber(a) - schoolNumber(b)) || a.localeCompare(b, 'ru', {numeric:true});
const rateFor = (period, name) => {
    const value = period?.values[name], total = period?.schools[name]?.total;
    return value == null || !total ? null : value / total * 100;
};
const set = (id, value) => { $(id).textContent = value; };

let DB, selectedSchool, schoolChart, cityChart;
let minPercent, targetPercent;
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');

// Numbers above the blue line, as in the agreed layout.
const pointLabels = {
    id:'ubPointLabels',
    afterDatasetsDraw(chart) {
        if (chart.data.labels.length > 16 || chart.width < 330) return;
        const dataset = chart.data.datasets[0], meta = chart.getDatasetMeta(0);
        const {ctx} = chart;
        ctx.save();
        ctx.font = '700 12px Segoe UI, Arial, sans-serif';
        ctx.fillStyle = '#18233c';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        meta.data.forEach((point, i) => {
            const value = dataset.data[i];
            if (value != null && !point.skip) {
                const label = chart.isPercentage ? pct(value) : fmt(value);
                const halfWidth = ctx.measureText(label).width / 2;
                const x = Math.max(halfWidth + 2, Math.min(chart.width - halfWidth - 2, point.x));
                ctx.fillText(label, x, point.y - 9);
            }
        });
        ctx.restore();
    }
};

// Chart.js has no segment to draw when a dataset contains a single point.
const singlePeriodThresholds = {
    id:'ubSinglePeriodThresholds',
    beforeDatasetsDraw(chart) {
        if (chart.data.labels.length !== 1) return;
        const {ctx,chartArea:area,scales:{y}}=chart;
        if (!area || !y) return;
        ctx.save();
        for (const index of [1,2]) {
            const dataset=chart.data.datasets[index], value=dataset.data[0];
            if (value==null || !chart.isDatasetVisible(index)) continue;
            const position=y.getPixelForValue(value);
            if (position<area.top || position>area.bottom) continue;
            ctx.strokeStyle=dataset.borderColor;
            ctx.lineWidth=dataset.borderWidth;
            ctx.setLineDash(dataset.borderDash);
            ctx.beginPath();
            ctx.moveTo(area.left,position);
            ctx.lineTo(area.right,position);
            ctx.stroke();
        }
        ctx.restore();
    }
};

function makeChart(canvas, percentage) {
    const suffix = percentage ? 'Доля, %' : 'Количество, чел.';
    const chart = new Chart($(canvas), {
        type:'line',
        plugins:[singlePeriodThresholds,pointLabels],
        data:{labels:[], datasets:[
            {label:percentage ? 'Динамика' : 'Пользователи', data:[], borderColor:'#2780db', backgroundColor:'rgba(39,128,219,.12)', borderWidth:2.5, pointRadius:3.5, pointHoverRadius:5, fill:true, tension:.25, spanGaps:false},
            {label:'Минимум', data:[], borderColor:'#e05252', borderDash:[6,4], borderWidth:1.6, pointRadius:0, fill:false, tension:0},
            {label:'Цель', data:[], borderColor:'#32a852', borderDash:[6,4], borderWidth:1.6, pointRadius:0, fill:false, tension:0}
        ]},
        options:{
            responsive:true, maintainAspectRatio:false,
            animation:motionPreference.matches ? false : {duration:650,easing:'easeOutQuart'}, layout:{padding:{top:18,right:8}},
            interaction:{mode:'index',intersect:false},
            plugins:{
                legend:{display:false},
                tooltip:{callbacks:{
                    title:items=>items[0]?.chart.reportPeriods?.[items[0].dataIndex] ?? '',
                    label:c=>c.dataset.label+': '+(percentage?pct(c.parsed.y):fmt(c.parsed.y)+' чел.'),
                    footer:items=> percentage && items[0]?.chart.incomplete?.[items[0].dataIndex] ? 'Неполные данные по учреждениям' : ''
                }}
            },
            scales:{
                x:{grid:{display:false},ticks:{autoSkip:true,maxTicksLimit:10,maxRotation:0,color:'#536177',font:{size:12}}},
                y:{beginAtZero:true,suggestedMax:percentage?18:undefined,grace:percentage?0:'15%',grid:{color:'#edf1f6'},ticks:{precision:0,font:{size:12},color:'#536177',callback:v=>percentage?v+'%':v},title:{display:true,text:suffix,color:'#536177',font:{size:12}}}
            }
        }
    });
    chart.isPercentage = percentage;
    return chart;
}

function setStatus(id, actual, min, target, complete=true) {
    let label, cls;
    if (actual == null || min == null || target == null) [label,cls]=['Нет данных','mid'];
    else if (!complete) [label,cls]=['Неполные данные','mid'];
    else if (actual >= target) [label,cls]=['✓ Цель выполнена','good'];
    else if (actual >= min) [label,cls]=['Минимум выполнен','mid'];
    else [label,cls]=['✕ Цель не выполнена','bad'];
    set(id,label);
    $(id).className='status '+cls;
}

function rangeData() {
    const from=$('fromPeriod').value, to=$('toPeriod').value;
    if (!from || !to || from>to) return [];
    return DB.periods.filter(p=>p.startDate<=to && p.endDate>=from);
}

function updateChart(chart, periods, actual, minimum, target) {
    if (!chart) return;
    const signature=JSON.stringify([periods.map(p=>[p.startDate,p.endDate,p.complete]),actual,minimum,target]);
    if (chart.ubSignature===signature) return;
    chart.ubSignature=signature;
    chart.options.animation=motionPreference.matches ? false : {duration:650,easing:'easeOutQuart'};
    chart.reportPeriods=periods.map(periodLabel);
    chart.incomplete=periods.map(p=>!p.complete);
    chart.options.scales.x.offset=periods.length===1;
    chart.data.labels=periods.map(p=>shortDate(p.endDate));
    chart.data.datasets[0].data=actual;
    chart.data.datasets[1].data=minimum;
    chart.data.datasets[2].data=target;
    chart.update();
}

function render({rebuildTable=true}={}) {
    const periods=rangeData(), latest=periods.at(-1);
    const from=$('fromPeriod').value, to=$('toPeriod').value;
    const invalid=!from||!to||from>to;
    $('periodNote').classList.toggle('period-invalid',invalid);
    for (const id of ['fromPeriod','toPeriod']) {
        $(id).setAttribute('aria-invalid',String(invalid));
    }
    $('periodError').hidden=!invalid;
    set('periodError',invalid ? (!from||!to ? 'Укажите дату начала и дату окончания, чтобы отобразить данные.' : 'Дата начала не может быть позже даты окончания. Исправьте отчётный период, чтобы отобразить данные.') : '');
    set('periodNote', invalid ? 'Некорректный диапазон дат.' :
        latest ? 'Отчётов: '+periods.length+' · '+dateLabel(periods[0].startDate)+' — '+dateLabel(latest.endDate)+'.' :
        'Нет отчётов за выбранные даты.');
    const names=Object.keys(latest?.schools ?? {}).sort(byNumber);
    if (latest && !names.includes(selectedSchool)) selectedSchool=names[0];
    const school=latest?.schools[selectedSchool], actual=latest?.values[selectedSchool];
    set('selectedSchoolName', school ? selectedSchool : '—');
    set('schoolTotal',fmt(school?.total)); set('schoolMin',fmt(school?.minimum));
    set('schoolTarget',fmt(school?.target)); set('schoolActual',fmt(actual));
    set('schoolValue',actual == null?'—':fmt(actual)+' чел.');
    setStatus('schoolStatus',actual,school?.minimum,school?.target);
    set('schoolMinLegend', school ? 'Минимум ('+fmt(school.minimum)+' чел.)' : 'Минимум');
    set('schoolTargetLegend', school ? 'Цель ('+fmt(school.target)+' чел.)' : 'Цель');
    updateChart(schoolChart,periods,periods.map(p=>p.values[selectedSchool]??null),
        periods.map(p=>p.schools[selectedSchool]?.minimum??null),periods.map(p=>p.schools[selectedSchool]?.target??null));

    const stats=Object.values(latest?.schools??{});
    const sum=field=>stats.reduce((total,s)=>total+s[field],0);
    set('citySchools',latest?fmt(stats.length):'—');
    set('cityTotal',latest?fmt(sum('total')):'—');
    set('cityBreakdown',latest?fmt(sum('teachers'))+' педагогов · '+fmt(sum('students'))+' обучающихся':'—');
    set('cityTarget',latest?fmt(sum('target'))+' чел.':'—');
    set('cityRate',pct(latest?.rate)); set('cityValue',pct(latest?.rate));
    set('cityActual',latest?fmt(latest.actual)+' пользователей · '+periodLabel(latest)+(latest.complete?'':' · неполные данные'):'—');
    setStatus('cityStatus',latest?.rate,minPercent,targetPercent,latest?.complete);
    updateChart(cityChart,periods,periods.map(p=>p.rate),periods.map(()=>minPercent),periods.map(()=>targetPercent));
    if (rebuildTable) renderTable(periods);
    else syncSelectedRow();
}

function syncSelectedRow() {
    for (const row of $('schoolsBody').rows) {
        const active=row.dataset.school===selectedSchool;
        row.classList.toggle('selected',active);
        row.querySelector('button')?.setAttribute('aria-pressed',String(active));
    }
}

function renderTable(periods) {
    const latest=periods.at(-1);
    const all=Object.keys(latest?.schools??{});
    const query=$('schoolSearch').value.toLocaleLowerCase('ru').replace(/№\s*/g,'№ ').trim();
    const order=$('schoolSort').value;
    const numericQuery=query.match(/^(?:№\s*)?(\d+)$/);
    const names=all.filter(n=>numericQuery ? schoolNumber(n)===Number(numericQuery[1]) : n.toLocaleLowerCase('ru').includes(query));
    function sortValue(n) {
        if(order==='actual') return latest.values[n];
        if(order==='rate') return rateFor(latest,n);
        return latest.schools[n][order];
    }
    names.sort((a,b)=>order==='number'?byNumber(a,b):order==='name'?a.localeCompare(b,'ru',{numeric:true}):
        (sortValue(b)??-1)-(sortValue(a)??-1)||byNumber(a,b));
    set('schoolCount',names.length+' из '+all.length);
    set('tableNote',latest?'Значения за '+periodLabel(latest)+'. Нажмите на учреждение для просмотра динамики.':'Нет данных за выбранный период.');
    const body=$('schoolsBody');
    body.replaceChildren();
    if (!names.length) {
        const row=body.insertRow(), cell=row.insertCell();
        cell.colSpan=6;cell.textContent=latest?'Учреждения не найдены.':'Нет данных.';
        return;
    }
    for (const name of names) {
        const school=latest.schools[name], row=body.insertRow(), nameCell=row.insertCell(), button=document.createElement('button');
        row.dataset.school=name;
        button.type='button';button.textContent=name;
        button.setAttribute('aria-pressed',String(name===selectedSchool));
        nameCell.append(button);
        row.classList.toggle('selected',name===selectedSchool);
        const vals=[fmt(school.total),fmt(school.minimum),fmt(school.target),fmt(latest.values[name]),pct(rateFor(latest,name))];
        for (const val of vals) {const td=row.insertCell();td.className='num';td.textContent=val;}
        row.addEventListener('click',()=>{
            if (selectedSchool!==name) {
                selectedSchool=name;
                render({rebuildTable:false});
            }
            $('schoolCard').scrollIntoView({block:'start',behavior:motionPreference.matches?'auto':'smooth'});
        });
    }
}

async function init() {
    try {
        const response=await fetch('../data/ub-cok.json',{cache:'no-store'});
        if (!response.ok) throw new Error('HTTP '+response.status);
        DB=await response.json();
        if (!DB.periods?.length) throw new Error('Empty reports');
        minPercent=DB.minimumPercent;targetPercent=DB.targetPercent;
        selectedSchool=Object.keys(DB.periods.at(-1).schools).sort(byNumber)[0];
        const first=DB.periods[0].startDate,last=DB.periods.at(-1).endDate;
        for (const el of [$('fromPeriod'),$('toPeriod')]) {
            el.min=first;el.max=last;el.disabled=false;el.addEventListener('change',render);
        }
        $('fromPeriod').value=first;$('toPeriod').value=last;
        $('dashboard').hidden=false;$('organizations').hidden=false;
        $('dataStatus').hidden=true;
        if (typeof Chart!=='undefined') {
            schoolChart=makeChart('schoolChart',false);cityChart=makeChart('cityChart',true);
        } else {
            $('dataStatus').hidden=false;
            set('dataStatus','Chart.js не загрузился. Проверьте подключение к интернету; таблица доступна.');
        }
        $('schoolSearch').addEventListener('input',()=>renderTable(rangeData()));
        $('schoolSort').addEventListener('change',()=>renderTable(rangeData()));
        render();
    } catch (error) {
        console.error(error);
        $('dataStatus').hidden=false;
        set('dataStatus','Не удалось загрузить данные УБ ЦОК. Выполните python scripts/import_ub_cok.py и обновите страницу.');
    }
}
init();
