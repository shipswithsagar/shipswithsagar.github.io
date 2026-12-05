'use strict';

const apSample = [
  ['Apex Bearings', 'AB-012', 100, 100, 100, 400, 400],
  ['Kalinga Steel', 'KS-208', 50, 45, 50, 1950, 1950],
  ['Odisha Coatings', 'OC-018', 30, 30, 30, 1200, 1280],
  ['Deccan Seals', 'DS-304', 80, 80, 80, 350, 350],
  ['Eastern Fasteners', 'EF-122', 40, 40, 40, 250, 250],
  ['Eastern Fasteners', 'EF-122', 40, 40, 40, 250, 250],
  ['Bhubaneswar Packaging', 'BP-077', 100, 100, 75, 160, 160]
];
const misSample = [
  ['Sales revenue', 'Revenue', 2500000, 2420000],
  ['Raw materials', 'Expense', 1320000, 1395000],
  ['Direct labour', 'Expense', 320000, 315000],
  ['Freight', 'Expense', 110000, 135000],
  ['Factory overhead', 'Expense', 175000, 168000],
  ['Other operating costs', 'Expense', 85000, 82000]
];
const cashSample = [
  [130000,160000], [170000,220000], [240000,290000], [180000,120000], [260000,140000],
  [180000,170000], [220000,180000], [180000,160000], [250000,180000], [230000,150000],
  [200000,175000], [230000,190000], [240000,175000]
];
const cashDefaults = [310000,150000,25];
const fieldSpecs = {
  ap: [['Supplier','text'],['Invoice','text'],['PO quantity','integer'],['GRN quantity','integer'],['Billed quantity','integer'],['PO unit rate','money'],['Billed unit rate','money']],
  mis: [['Reporting line','text'],['Type','type'],['Plan','money'],['Actual','money']],
  cash: [['Collections','money'],['Payments','money']]
};
const dates = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const inr = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2});
const money = (paise) => inr.format(paise / 100);
const impact = (paise) => (paise > 0 ? '+' : '') + money(paise);
const weekDate = (index) => new Date(Date.UTC(2026,11,7 + index * 7));
const isoDate = (date) => date.toISOString().slice(0,10);
const $ = (id) => document.getElementById(id);
const sum = (values) => values.reduce((total,value) => total + value,0);

function readNumber(value, limit, whole = false) {
  const text = String(value).trim();
  const pattern = whole ? /^\d+$/ : /^\d+(?:\.\d{1,2})?$/;
  if (!pattern.test(text) || Number(text) > limit) return null;
  if (whole) return Number(text);
  const [rupees, fraction = ''] = text.split('.');
  return Number(rupees) * 100 + Number(fraction.padEnd(2,'0'));
}

function invoiceReport(rows) {
  const prepared = rows.map((row) => {
    const [supplier,reference] = row.map((value) => String(value).trim());
    const [ordered,received,billed] = row.slice(2,5).map((value) => readNumber(value,10000,true));
    const [poRate,billedRate] = row.slice(5).map((value) => readNumber(value,10000000));
    const valid = Boolean(supplier && reference && ordered > 0 && billed > 0 && poRate > 0 && billedRate > 0 && received !== null);
    return { supplier,reference,ordered,received,billed,poRate,billedRate,valid };
  });
  const counts = new Map();
  for (const row of prepared) {
    if (!row.supplier || !row.reference) continue;
    row.key = JSON.stringify([row.supplier.toLowerCase(),row.reference.toLowerCase()]);
    counts.set(row.key,(counts.get(row.key) ?? 0) + 1);
  }
  const lines = prepared.map((row) => {
    const flags = [];
    if (!row.valid) return {...row, flags:['Complete valid inputs'], amount:0};
    if (counts.get(row.key) > 1) flags.push('Possible duplicate');
    if (row.received > row.ordered) flags.push('Receipt exceeds PO');
    if (row.billed > row.ordered) flags.push('Invoice exceeds PO');
    if (row.billed > row.received) flags.push('Invoice exceeds receipt');
    if (row.billedRate !== row.poRate) flags.push('Unit rate mismatch');
    return {...row,flags,amount:row.billed * row.billedRate};
  });
  const review = lines.filter((row) => row.valid && row.flags.length);
  const ready = lines.filter((row) => row.valid && !row.flags.length);
  return {lines,review,ready,reviewValue:sum(review.map((row) => row.amount)),readyValue:sum(ready.map((row) => row.amount)),invalid:lines.filter((row) => !row.valid).length};
}

function varianceReport(rows) {
  const lines = rows.map(([name,type,planValue,actualValue]) => {
    name = String(name).trim();
    const plan = readNumber(planValue,100000000);
    const actual = readNumber(actualValue,100000000);
    const valid = Boolean(name && (type === 'Revenue' || type === 'Expense') && plan !== null && actual !== null);
    const sign = type === 'Revenue' ? 1 : -1;
    return {name,type,plan,actual,sign,valid,delta:valid ? sign * (actual - plan) : 0};
  });
  const valid = lines.filter((line) => line.valid);
  return {lines,planProfit:sum(valid.map((line) => line.plan * line.sign)),actualProfit:sum(valid.map((line) => line.actual * line.sign)),delta:sum(valid.map((line) => line.delta)),invalid:lines.length - valid.length};
}

function cashReport(rows, settings) {
  const opening = readNumber(settings[0],100000000);
  const floor = readNumber(settings[1],100000000);
  const delay = readNumber(settings[2],100,true);
  const values = rows.map(([receipt,payment]) => [readNumber(receipt,100000000),readNumber(payment,100000000)]);
  if ([opening,floor,delay,...values.flat()].includes(null)) return null;
  let base = opening;
  let stress = opening;
  let carry = 0;
  const lines = values.map(([receipt,payment], index) => {
    const delayed = Math.round(receipt * delay / 100);
    const stressReceipt = receipt - delayed + carry;
    base += receipt - payment;
    stress += stressReceipt - payment;
    carry = delayed;
    return {week:index + 1,date:weekDate(index),receipt,payment,stressReceipt,base,stress,below:stress < floor};
  });
  return {lines,floor,delay,carry,first:lines.find((line) => line.below),min:Math.min(...lines.map((line) => line.stress))};
}

function node(tag,text,className) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  if (className) result.className = className;
  return result;
}

function fillMetrics(element,pairs) {
  element.replaceChildren(...pairs.map(([label,value]) => {
    const metric = node('div');
    metric.append(node('dt',label),node('dd',value));
    return metric;
  }));
}

function fillBars(element,entries) {
  const range = Math.max(1,...entries.map((entry) => Math.abs(entry[1])));
  element.replaceChildren(...entries.map(([label,value,display,negative]) => {
    const row = node('li');
    const track = node('span',undefined,'track');
    const bar = node('span',undefined,negative ? 'bad-bar' : '');
    track.setAttribute('aria-hidden','true');
    bar.style.width = `${Math.abs(value) * 100 / range}%`;
    track.append(bar);
    row.append(node('span',label),track,node('strong',display,'bar-amount'));
    return row;
  }));
}

function varianceBars(report) {
  return report.lines.slice().sort((a,b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0,8)
    .map((line) => [line.name,line.delta,impact(line.delta),line.delta < 0]);
}

function plotCash(canvas,report) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const box = canvas.getBoundingClientRect();
  const width = box.width > 100 ? box.width : 730;
  const height = box.height > 80 ? box.height : 210;
  const dpi = Math.min(2,window.devicePixelRatio || 1);
  canvas.width = Math.round(width * dpi);
  canvas.height = Math.round(height * dpi);
  ctx.scale(dpi,dpi);

  const lines = report.lines;
  const values = [0,report.floor,...lines.flatMap((line) => [line.base,line.stress])];
  const bottom = Math.min(...values);
  const top = Math.max(...values);
  const stepRaw = (top - bottom) / 4 || 100_000;
  const magnitude = 10 ** Math.floor(Math.log10(stepRaw));
  const step = ([1,2,2.5,5,10].find((factor) => factor * magnitude >= stepRaw) ?? 10) * magnitude;
  const low = Math.floor(bottom / step) * step;
  const high = Math.max(low + step,Math.ceil(top / step) * step);
  const left = width < 430 ? 51 : 59;
  const right = width - 14;
  const chartTop = 19;
  const chartBottom = height - 28;
  const x = (index) => left + (right - left) * index / (lines.length - 1);
  const y = (value) => chartBottom - (chartBottom - chartTop) * (value - low) / (high - low);
  function guide(value,color,pattern) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash(pattern);
    ctx.moveTo(left,y(value));ctx.lineTo(right,y(value));ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.font = '12px Segoe UI, sans-serif';
  ctx.fillStyle = '#405c4b';
  ctx.textAlign = 'right';
  for (let value = low; value <= high; value += step) {
    guide(value,'#d5e2d7',[]);
    ctx.fillText(`${(value / 10_000_000).toLocaleString('en-IN',{maximumFractionDigits:2})}L`,left - 8,y(value) + 4);
  }
  guide(report.floor,'#586759',[5,4]);
  ctx.textAlign = 'center';
  for (let index = 0; index < lines.length; index += 1) {
    if (width < 500 && index % 2) continue;
    ctx.fillText(`W${index + 1}`,x(index),height - 8);
  }
  for (const [field,color] of [['base','#247567'],['stress','#a9523b']]) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    lines.forEach((line,index) => {
      if (index === 0) ctx.moveTo(x(index),y(line[field]));
      else ctx.lineTo(x(index),y(line[field]));
    });
    ctx.stroke();
  }
  for (const line of lines.filter((line) => line.below)) {
    ctx.beginPath();ctx.fillStyle = '#a9523b';ctx.arc(x(line.week - 1),y(line.stress),4,0,Math.PI * 2);ctx.fill();
  }
}

const samples = {ap:apSample,mis:misSample,cash:cashSample};
const emptyRow = {ap:['','','','','','',''],mis:['','Expense','','']};
const tables = Object.fromEntries(Object.entries(samples).map(([key,rows]) => [key,rows.map((row) => row.slice())]));
const reports = {};

function createEditor(type,key,rowIndex,columnIndex,label,value) {
  const editor = node(type === 'type' ? 'select' : 'input',undefined,'input-cell');
  if (type === 'type') {
    for (const option of ['Revenue','Expense']) editor.append(node('option',option));
  } else if (type === 'text') {
    editor.type = 'text';
    editor.maxLength = 100;
    editor.classList.add('text');
  } else {
    editor.type = 'number';
    editor.min = '0';
    editor.step = type === 'integer' ? '1' : '.01';
  }
  editor.value = value;
  editor.setAttribute('aria-label',`${label}, ${key === 'cash' ? 'week' : 'row'} ${rowIndex + 1}`);
  editor.addEventListener('input',() => {
    tables[key][rowIndex][columnIndex] = editor.value;
    render(key);
  });
  return editor;
}

function mountRows(key) {
  $(`${key}-rows`).replaceChildren(...tables[key].map((values,rowIndex) => {
    const tr = node('tr');
    if (key === 'cash') tr.append(node('td',dates.format(weekDate(rowIndex))));
    for (const [index,[label,type]] of fieldSpecs[key].entries()) {
      const td = node('td');
      td.append(createEditor(type,key,rowIndex,index,label,values[index]));
      tr.append(td);
    }
    const resultColumns = key === 'cash' ? 3 : 1;
    for (let index = 0; index < resultColumns; index += 1) {
      const td = node('td','–');
      td.id = `${key}-value-${rowIndex}-${index}`;
      tr.append(td);
    }
    if (key !== 'cash') {
      const td = node('td');
      const remove = node('button','Remove','remove');
      remove.type = 'button';
      remove.setAttribute('aria-label',`Remove row ${rowIndex + 1}`);
      remove.addEventListener('click',() => {
        tables[key].splice(rowIndex,1);
        mountRows(key);
        render(key);
        document.querySelector(`[data-add="${key}"]`).focus();
      });
      td.append(remove);
      tr.append(td);
    }
    return tr;
  }));
}

function showState(key,isValid,message = '') {
  $(`${key}-error`).textContent = message;
  $(`${key}-error`).hidden = isValid;
  $(`${key}-output`).hidden = !isValid;
  document.querySelector(`[data-export="${key}"]`).disabled = !isValid;
}

function outcome(key,index,column,text,className = '') {
  const cell = $(`${key}-value-${index}-${column}`);
  cell.textContent = text;
  cell.className = className;
}

function renderAp() {
  const report = invoiceReport(tables.ap);
  reports.ap = report;
  const valid = report.lines.length > 0 && !report.invalid;
  showState('ap',valid,report.lines.length ? `Complete ${report.invalid} incomplete or invalid ${report.invalid === 1 ? 'row' : 'rows'} to see totals.` : 'Add at least one invoice.');
  report.lines.forEach((line,index) => outcome('ap',index,0,line.flags.join(', ') || 'Ready for review',line.flags.length ? 'bad' : 'good'));
  if (!valid) return;
  fillMetrics($('ap-metrics'),[['Ready for payment review',report.ready.length],['Invoices to investigate',report.review.length],['Flagged invoice value',money(report.reviewValue)],['Ready invoice value',money(report.readyValue)]]);
  const good = node('span');
  const bad = node('span',undefined,'bad-bar');
  good.style.width = `${report.ready.length * 100 / report.lines.length}%`;
  bad.style.width = `${report.review.length * 100 / report.lines.length}%`;
  $('ap-split').replaceChildren(good,bad);
}

function renderMis() {
  const report = varianceReport(tables.mis);
  reports.mis = report;
  const valid = report.lines.length > 0 && !report.invalid;
  showState('mis',valid,report.lines.length ? `Complete ${report.invalid} incomplete or invalid ${report.invalid === 1 ? 'line' : 'lines'} to see totals.` : 'Add at least one reporting line.');
  report.lines.forEach((line,index) => outcome('mis',index,0,line.valid ? impact(line.delta) : 'Check inputs',`number ${line.valid && line.delta >= 0 ? 'good' : 'bad'}`));
  if (!valid) return;
  fillMetrics($('mis-metrics'),[['Planned operating profit',money(report.planProfit)],['Actual operating profit',money(report.actualProfit)],['Profit versus Plan',impact(report.delta)]]);
  fillBars($('mis-bars'),varianceBars(report));
}

function renderCash() {
  const settings = ['opening','floor','delay'].map((id) => $(id).value);
  const report = cashReport(tables.cash,settings);
  reports.cash = report;
  showState('cash',Boolean(report),'Enter non-negative amounts and a whole delay percentage from 0 to 100.');
  if (!report) {
    tables.cash.forEach((_,index) => [0,1,2].forEach((column) => outcome('cash',index,column,'–')));
    return;
  }
  report.lines.forEach((line,index) => {
    outcome('cash',index,0,money(line.base),'number');
    outcome('cash',index,1,money(line.stress),'number');
    outcome('cash',index,2,line.below ? 'Below minimum' : 'At or above minimum',line.below ? 'bad' : 'good');
  });
  const last = report.lines.at(-1);
  fillMetrics($('cash-metrics'),[['Week 13 base cash',money(last.base)],['Week 13 delayed cash',money(last.stress)],['First week below minimum',report.first ? `Week ${report.first.week}` : 'None'],['Lowest delayed cash',money(report.min)]]);
  $('cash-spill').textContent = `${money(report.carry)} of Week 13 collections moves outside the forecast horizon. Chart scale in ₹ lakh.`;
  plotCash($('cash-chart'),report);
}

const renderers = {ap:renderAp,mis:renderMis,cash:renderCash};
const render = (key) => renderers[key]();

function setCashDefaults() {
  ['opening','floor','delay'].forEach((id,index) => { $(id).value = cashDefaults[index]; });
}

function csvValue(value) {
  let text = String(value);
  if (typeof value === 'string' && /^\s*[=+\-@]/.test(text)) text = "'" + text;
  return `"${text.replaceAll('"','""')}"`;
}

function exportCsv(name,rows) {
  const attachment = URL.createObjectURL(new Blob(['\uFEFF',rows.map((row) => row.map(csvValue).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const anchor = node('a');
  anchor.href = attachment;
  anchor.download = `${name}.csv`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(attachment),1000);
}

function reportCsv(key,report) {
  if (key === 'ap') return [['Supplier','Invoice','PO qty','GRN qty','Billed qty','PO rate INR','Billed rate INR','Invoice value INR','Disposition','Exceptions'],...report.lines.map((line) => [line.supplier,line.reference,line.ordered,line.received,line.billed,line.poRate / 100,line.billedRate / 100,line.amount / 100,line.flags.length ? 'Review' : 'Ready for payment review',line.flags.join(', ')])];
  if (key === 'mis') return [['Line','Type','Plan INR','Actual INR','Profit impact INR'],...report.lines.map((line) => [line.name,line.type,line.plan / 100,line.actual / 100,line.delta / 100]),['Operating profit','Total',report.planProfit / 100,report.actualProfit / 100,report.delta / 100]];
  return [['Week','Week starting','Base collections INR','Payments INR','Delayed scenario receipts INR','Base closing INR','Delayed closing INR','Minimum cash INR','Below minimum'],...report.lines.map((line) => [line.week,isoDate(line.date),line.receipt / 100,line.payment / 100,line.stressReceipt / 100,line.base / 100,line.stress / 100,report.floor / 100,line.below ? 'Yes' : 'No'])];
}

function start() {
  setCashDefaults();
  for (const key of Object.keys(tables)) { mountRows(key);render(key); }
  for (const id of ['opening','floor','delay']) $(id).addEventListener('input',renderCash);

  for (const button of document.querySelectorAll('[data-add]')) {
    const key = button.dataset.add;
    button.addEventListener('click',() => {
      if (tables[key].length >= 100) return;
      tables[key].push(emptyRow[key].slice());
      mountRows(key);
      render(key);
      $(`${key}-rows`).lastElementChild.querySelector('input').focus();
    });
  }
  for (const button of document.querySelectorAll('[data-reset]')) {
    const key = button.dataset.reset;
    button.addEventListener('click',() => {
      tables[key] = samples[key].map((row) => row.slice());
      if (key === 'cash') setCashDefaults();
      mountRows(key);
      render(key);
    });
  }
  const filenames = {ap:'supplier-invoice-match',mis:'month-end-variance-mis',cash:'13-week-cash-forecast'};
  for (const button of document.querySelectorAll('[data-export]')) {
    const key = button.dataset.export;
    button.addEventListener('click',() => exportCsv(filenames[key],reportCsv(key,reports[key])));
  }

  const demoAp = invoiceReport(apSample);
  fillBars($('deck-ap'),[
    ['Receipt quantity',1,'1 invoice',true],['Unit rate',1,'1 invoice',true],['Possible duplicate',2,'2 invoices',true],['Ready for review',demoAp.ready.length,`${demoAp.ready.length} invoices`,false]
  ]);
  fillBars($('deck-mis'),varianceBars(varianceReport(misSample)));
  const demoCash = cashReport(cashSample,cashDefaults);
  const cashCanvas = $('cash-chart');
  const deckCanvas = $('deck-cash');
  const drawDeckChart = () => plotCash(deckCanvas,demoCash);
  const deck = $('presentation');
  const slides = Array.from(deck.querySelectorAll('.slide'));
  let selected = 0;
  function showSlide(index) {
    selected = Math.max(0,Math.min(index,slides.length - 1));
    slides.forEach((slide,position) => { slide.hidden = position !== selected; });
    $('slide-count').textContent = `Slide ${selected + 1} of ${slides.length}`;
    $('slide-prev').disabled = selected === 0;
    $('slide-next').disabled = selected === slides.length - 1;
    if (slides[selected].contains(deckCanvas)) drawDeckChart();
  }
  $('slide-prev').addEventListener('click',() => showSlide(selected - 1));
  $('slide-next').addEventListener('click',() => showSlide(selected + 1));
  deck.addEventListener('keydown',(event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    showSlide(selected + (event.key === 'ArrowRight' ? 1 : -1));
  });
  $('slide-full').addEventListener('click',async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await deck.requestFullscreen();
      $('presentation-status').textContent = '';
    } catch {
      $('presentation-status').textContent = 'Full screen is unavailable here. Use Previous and Next to continue in the browser.';
    }
  });
  document.addEventListener('fullscreenchange',() => {
    $('slide-full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  });
  async function printSlides() {
    if (document.fullscreenElement) await document.exitFullscreen();
    drawDeckChart();
    window.print();
  }
  $('slide-print').addEventListener('click',printSlides);
  window.addEventListener('beforeprint',drawDeckChart);
  new ResizeObserver(() => { if (reports.cash && cashCanvas.getBoundingClientRect().width > 0) plotCash(cashCanvas,reports.cash); }).observe(cashCanvas);
  new ResizeObserver(() => { if (deckCanvas.getBoundingClientRect().width > 0) drawDeckChart(); }).observe(deckCanvas);
  showSlide(0);
}

if (typeof document !== 'undefined') start();
