const $ = id => document.getElementById(id);
const set = (id,value) => { $(id).textContent=value; };
const formatDate = date => date ? date.split('-').reverse().join('.') : '—';
const number = value => value == null ? '—' : Number(value).toLocaleString('ru-RU');
const percent = (value,total) => total ? (100*value/total).toLocaleString('ru-RU',{maximumFractionDigits:1})+'%' : '—';
const normalize = value => String(value??'').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/№\s*/g,'№ ').trim();
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const ringLabels = [
    ['Согласовано с УО','Не согласовано с УО','Нет данных о согласовании'],
    ['С замечаниями','Без замечаний','Нет данных о корректности']
];
let DB=[], chart, periodRows=[], expanded=new Set(), signature='';

function stats(rows) {
    return {
        total:rows.length,
        approval:[rows.filter(r=>r.approved===true).length,rows.filter(r=>r.approved===false).length,rows.filter(r=>r.approved!==true&&r.approved!==false).length],
        correctness:[rows.filter(r=>r.hasRemarks===true).length,rows.filter(r=>r.hasRemarks===false).length,rows.filter(r=>r.hasRemarks!==true&&r.hasRemarks!==false).length]
    };
}

function makeChart() {
    return new Chart($('posChart'),{
        type:'doughnut',
        data:{labels:['Да','Нет','Нет данных'],datasets:[
            {label:'Согласование с УО',data:[0,0,0],backgroundColor:['#32a852','#e4e9ef','#e8bd63'],borderColor:'#fff',borderWidth:2,hoverOffset:4},
            {label:'Корректность ответа',data:[0,0,0],backgroundColor:['#e05252','#e4e9ef','#e8bd63'],borderColor:'#fff',borderWidth:2,hoverOffset:4}
        ]},
        options:{responsive:true,maintainAspectRatio:false,cutout:'49%',
            animation:motion.matches?false:{duration:650,easing:'easeOutQuart'},
            plugins:{legend:{display:false},tooltip:{callbacks:{
                title:items=>items[0]?.dataset.label??'',
                label:context=>{
                    const total=context.dataset.data.reduce((sum,v)=>sum+v,0);
                    return ringLabels[context.datasetIndex][context.dataIndex]+': '+number(context.raw)+' ('+percent(context.raw,total)+')';
                }
            }}}
        }
    });
}

function updateOverview(rows,invalid) {
    const s=stats(rows);
    set('centerTotal',invalid?'—':number(s.total));
    set('totalValue',invalid?'—':number(s.total));
    set('approvedValue',invalid?'—':number(s.approval[0])+' · '+percent(s.approval[0],s.total));
    set('remarksValue',invalid?'—':number(s.correctness[0])+' · '+percent(s.correctness[0],s.total));
    set('approvedNote',invalid?'':number(s.approval[1])+' не согласовано'+(s.approval[2]?' · '+number(s.approval[2])+' без данных':''));
    set('remarksNote',invalid?'':number(s.correctness[1])+' без замечаний'+(s.correctness[2]?' · '+number(s.correctness[2])+' без данных':''));
    $('posChart').setAttribute('aria-label',invalid?'Некорректный диапазон дат':
        'Всего '+s.total+' обращений. Согласовано с УО '+s.approval[0]+'. С замечаниями '+s.correctness[0]+'.');
    if (!chart) return;
    const next=JSON.stringify([s.approval,s.correctness]);
    if (signature===next) return;
    signature=next;
    chart.data.datasets[0].data=s.approval;
    chart.data.datasets[1].data=s.correctness;
    chart.update();
}

function matchesFilter(record, filter) {
    switch(filter) {
        case 'all': return true;
        case 'approved': return record.approved===true;
        case 'not-approved': return record.approved===false;
        case 'approval-unknown': return record.approved!==true&&record.approved!==false;
        case 'remarks': return record.hasRemarks===true;
        case 'correct': return record.hasRemarks===false;
        case 'correctness-unknown': return record.hasRemarks!==true&&record.hasRemarks!==false;
        default: return filter.startsWith('status:')&&record.status===filter.slice(7);
    }
}

function createField(list,label,value,wide=false) {
    const wrapper=document.createElement('div'), term=document.createElement('dt'), description=document.createElement('dd');
    if(wide) wrapper.className='wide';
    term.textContent=label;description.textContent=value||'—';
    wrapper.append(term,description);list.append(wrapper);
}
function yesNo(value,original) {
    return value===true?'Да':value===false?'Нет':original||'Нет данных';
}

function renderRegistry() {
    const query=normalize($('appealSearch').value), filter=$('appealFilter').value;
    const rows=periodRows.filter(r=>matchesFilter(r,filter)&&(!query||
        normalize(r.organization).includes(query)||normalize('№ '+r.id).includes(query)));
    set('resultCount','Найдено: '+rows.length+' из '+periodRows.length);
    const body=$('appealsBody');body.replaceChildren();
    if (!rows.length) {
        const tr=body.insertRow(),td=tr.insertCell();td.colSpan=4;td.className='pos-empty';
        td.textContent=$('periodError').hidden===false?'Исправьте отчётный период.':
            periodRows.length?'Обращения не найдены.':'Нет обращений за выбранный период.';
        return;
    }
    for (const record of rows) {
        const tr=body.insertRow(),label=tr.insertCell(),due=tr.insertCell(),status=tr.insertCell(),action=tr.insertCell();
        const org=document.createElement('span'),id=document.createElement('span');
        org.className='pos-org';org.textContent=record.organization;
        id.className='pos-number';id.textContent='№ '+record.id;label.append(org,id);
        due.textContent=formatDate(record.deadline);
        status.className='pos-status';status.textContent=record.status?.trim()||'Нет данных';
        const button=document.createElement('button');button.type='button';button.className='pos-open';
        button.setAttribute('aria-controls','detail-'+record.id);action.append(button);
        const detailRow=body.insertRow();detailRow.className='pos-detail-row';detailRow.id='detail-'+record.id;
        const cell=detailRow.insertCell();cell.colSpan=4;
        const detail=document.createElement('div'),heading=document.createElement('h3'),fields=document.createElement('dl');
        detail.className='pos-details';heading.textContent='Обращение № '+record.id;fields.className='pos-fields';
        createField(fields,'Дата подачи',formatDate(record.submitted));
        createField(fields,'Срок ответа',formatDate(record.deadline));
        createField(fields,record.categoryLabel||'Категория',record.category);
        createField(fields,'Статус',record.status);
        createField(fields,'Исполнитель проинформирован',yesNo(record.informed,record.informedText));
        createField(fields,'Согласование с УО',yesNo(record.approved,record.approvedText));
        createField(fields,'Корректность ответа',record.correctness||'Нет данных',true);
        createField(fields,'Примечания',record.notes,true);
        detail.append(heading,fields);cell.append(detail);
        function updateOpen() {
            const open=expanded.has(record.id);
            detailRow.hidden=!open;button.textContent=open?'Закрыть':'Открыть';
            button.setAttribute('aria-expanded',String(open));tr.classList.toggle('selected',open);
        }
        button.addEventListener('click',()=>{
            if(expanded.has(record.id))expanded.delete(record.id);
            else expanded.add(record.id);
            updateOpen();
        });
        updateOpen();
    }
}

function renderPeriod() {
    const from=$('fromPeriod').value,to=$('toPeriod').value;
    const invalid=!from||!to||from>to;
    for(const id of ['fromPeriod','toPeriod'])$(id).setAttribute('aria-invalid',String(invalid));
    $('periodNote').classList.toggle('period-invalid',invalid);
    $('periodError').hidden=!invalid;
    set('periodError',invalid?(!from||!to?'Укажите дату начала и дату окончания.':'Дата начала не может быть позже даты окончания. Исправьте отчётный период, чтобы отобразить данные.'):'');
    set('periodNote',invalid?'Некорректный диапазон дат.':'Фильтрация по дате подачи обращения');
    periodRows=invalid?[]:DB.filter(r=>r.submitted>=from&&r.submitted<=to);
    updateOverview(periodRows,invalid);
    renderRegistry();
}

async function init() {
    try {
        const response=await fetch('../data/pos.json',{cache:'no-store'});
        if(!response.ok)throw new Error('HTTP '+response.status);
        const result=await response.json();
        if(!Array.isArray(result.appeals)||!result.appeals.length)throw new Error('Empty appeals');
        DB=[...result.appeals].sort((a,b)=>a.submitted.localeCompare(b.submitted)||a.id.localeCompare(b.id,'ru',{numeric:true}));
        const first=DB[0].submitted,last=DB.at(-1).submitted;
        for(const el of [$('fromPeriod'),$('toPeriod')]) {
            el.min=first;el.max=last;el.disabled=false;el.addEventListener('change',renderPeriod);
        }
        $('fromPeriod').value=first;$('toPeriod').value=last;
        const statuses=[...new Set(DB.map(r=>r.status).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
        for(const status of statuses) {
            const option=document.createElement('option');option.value='status:'+status;option.textContent=status;$('statusOptions').append(option);
        }
        $('appealSearch').addEventListener('input',renderRegistry);
        $('appealFilter').addEventListener('change',renderRegistry);
        $('dashboard').hidden=false;$('registry').hidden=false;$('dataStatus').hidden=true;
        if(typeof Chart!=='undefined') chart=makeChart();
        else {
            $('dataStatus').hidden=false;
            set('dataStatus','Chart.js не загрузился. Проверьте подключение к интернету; статистика и реестр доступны.');
        }
        renderPeriod();
    } catch(error) {
        console.error(error);
        $('dataStatus').hidden=false;
        set('dataStatus','Не удалось загрузить данные ПОС. Выполните python scripts/import_pos.py и обновите страницу.');
    }
}
init();
