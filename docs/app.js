import { encodeTrace } from './trace.mjs';

const $ = id => document.getElementById(id);
const pad = x => String(x).padStart(2, '0');
const format = new Intl.NumberFormat('en-US').format;
const sample = 47123899723;
const states = ['Waiting', 'Saw free', 'Saw taken', 'Issued', 'Duplicate', 'Declined'];
let wasm, agents, order, step, fixed, trace, frames, clock, toastTimer;
const count = n => Number(wasm.schedule_count(n));

function stop() {
  clearInterval(clock);
  clock = null;
}

function readFrame(i) {
  const packed = wasm.booking_frame(agents, BigInt(order - 1), i, +fixed);
  const nibble = n => Number(packed >> BigInt(n * 4) & 15n);
  return { states: Array.from({length:agents}, (_, j) => nibble(j)), issued: nibble(agents+1) };
}

function load(n, id, pos = n*2, guarded = false) {
  stop();
  $('error').hidden = true;
  agents = n;
  order = id;
  step = pos;
  fixed = guarded;
  trace = Array.from({length:n*2}, (_, i) => {
    const value = wasm.schedule_event(n, BigInt(id), i + 1);
    return {agent:Math.abs(value), action:value > 0 ? 'check' : 'attempt'};
  });
  frames = Array.from({length:trace.length+1}, (_, i) => readFrame(i));
  $('total').textContent = format(count(n));
  $('bad').textContent = format(wasm.booking_stats(n, 1, +fixed));
  $('order').querySelector('span').textContent = 'Order #' + format(order);
  $('command').textContent = 'node examples/sqlite.mjs ' + order + ' ' + n;
  $('seek').max = trace.length;
  $('stale').setAttribute('aria-pressed', !fixed);
  $('fix').setAttribute('aria-pressed', fixed);
  draw();
}

function describe(i) {
  if (!i) return 'All requests are waiting to check seat 81B.';
  const {agent} = trace[i - 1];
  const state = frames[i].states[agent - 1];
  return 'Request ' + pad(agent) + ' ' + [
    '', 'reads seat 81B as available.', 'sees that seat 81B is taken.',
    'claims seat 81B.', 'issues another pass based on its stale read.',
    'cannot claim seat 81B.'
  ][state];
}

// A row connects the read and attempt for one caller. Each column selects
// an event, including positions on the grid where a different caller ran.
function timeline() {
  const grid = $('grid');
  grid.style.setProperty('--n', trace.length);
  grid.style.setProperty('--agents', agents);
  const fragment = document.createDocumentFragment();
  function add(classes, text, col) {
    const node = document.createElement(col ? 'button' : 'div');
    node.className = classes;
    node.textContent = text;
    if (col) {
      node.dataset.at = col;
      node.classList.toggle('now', col === step);
      node.title = 'Event ' + col + ' · ' + describe(col);
      node.setAttribute('aria-label', node.title);
      if (classes.startsWith('cell')) node.tabIndex = -1;
    }
    fragment.append(node);
    return node;
  }
  add('corner', 'Req.');
  trace.forEach((_, i) => add('tick', String(i+1), i+1));
  add('corner out', 'Result');
  for (let id=1; id<=agents; id++) {
    const start = trace.findIndex(t => t.agent === id) + 1;
    const end = trace.findLastIndex(t => t.agent === id) + 1;
    const state = frames[step].states[id - 1];
    add('lane' + (trace[step-1]?.agent === id ? ' active' : ''), pad(id));
    for (let i=1; i<=trace.length; i++) {
      const cls = ['cell'];
      if (start <= i && i <= end) cls.push('link');
      if (i===start) cls.push('start');
      if (i===end) cls.push('end');
      if (i>step) cls.push('future');
      const cell = add(cls.join(' '), '', i);
      cell.dataset.s = i > step ? 0 : state;
      if (i === start || i === end) cell.append(document.createElement('b'));
    }
    const label = add('lane last', states[state]);
    label.dataset.s = state;
  }
  const focus = grid.contains(document.activeElement) && document.activeElement?.dataset.at;
  grid.replaceChildren(fragment);
  if (focus) grid.querySelector('.tick[data-at="' + focus + '"]')?.focus({preventScroll:true});
}

function draw() {
  const frame = frames[step];
  const done = step === trace.length;
  const over = frame.issued > 1;
  document.body.dataset.good = over ? 'false' : done ? 'true' : 'pending';
  $('issued').textContent = pad(frame.issued);
  $('dupes').textContent = pad(Math.max(0, frame.issued - 1));
  $('status').textContent = over ? 'Overbooked' : done ? 'Booked once' : 'In progress';
  const first = trace.findIndex(t => t.action === 'attempt')+1;
  const winner = trace[first-1].agent;
  $('explain').textContent = step < first ?
    'Each request reads availability before it tries to claim the seat.' :
    fixed ? 'Request ' + pad(winner) + ' claimed the seat at event ' + first + '. The conditional update rejects later attempts.' :
    first === 2 ? 'The first request booked the seat before anyone else checked availability.' :
    (first-1) + ' requests saw a free seat before request ' + pad(winner) + ' claimed it at event ' + first + '.';
  $('action').textContent = describe(step);
  $('position').textContent = pad(step) + ' / ' + pad(trace.length);
  $('seek').value = step;
  $('seek').setAttribute('aria-valuetext', $('position').textContent + '. ' + describe(step));
  $('play').querySelector('use').setAttribute('href', clock ? '#pause' : done ? '#again' : '#playback');
  $('play').querySelector('span').textContent = clock ? 'Pause' : done ? 'Replay' : 'Play';
  $('play').setAttribute('aria-label', $('play').querySelector('span').textContent);
  $('prev').disabled = step === 0;
  $('next').disabled = done;
  timeline();
}

function seek(to) {
  stop();
  step = Math.max(0, Math.min(trace.length, to));
  draw();
}
$('grid').onclick = e => {
  const button = e.target.closest('[data-at]');
  if (button) seek(Number(button.dataset.at));
};
$('seek').oninput = e => seek(e.target.valueAsNumber);
$('prev').onclick = () => seek(step-1);
$('next').onclick = () => seek(step+1);
$('play').onclick = () => {
  if (clock) stop();
  else {
    if (step === trace.length) step = 0;
    clock = setInterval(() => {
      if (++step === trace.length) stop();
      draw();
    }, 465);
  }
  draw();
};
$('stale').onclick = () => load(agents, order, step, false);
$('fix').onclick = () => load(agents, order, step, true);
$('shuffle').onclick = () => load(agents, 1 + Math.floor(Math.random()*count(agents)), agents*2, fixed);

function bounds() {
  $('number').setCustomValidity('');
  $('bounds').textContent = 'Enter a number from 1 to ' + format(count(+$('size').value)) + '.';
}
for (let i=1; i<=10; i++) $('size').add(new Option(i,i));
$('size').onchange = $('number').oninput = bounds;
$('order').onclick = () => {
  seek(step);
  $('size').value = agents;
  $('number').value = order;
  bounds();
  $('choose').showModal();
};
$('pick').onsubmit = e => {
  e.preventDefault();
  const n = +$('size').value;
  const raw = $('number').value.replaceAll(',', '').trim();
  if (!/^[0-9]+$/.test(raw) || +raw < 1 || +raw > count(n)) {
    $('number').setCustomValidity($('bounds').textContent);
    $('number').reportValidity();
    return;
  }
  $('choose').close();
  load(n, +raw, n*2, fixed);
};
$('serial').onclick = () => { $('number').value = count(+$('size').value); bounds(); };
$('worst').onclick = () => { $('number').value = 1; bounds(); };
$('sample').onclick = () => { $('size').value = 8; $('number').value = sample; bounds(); };
$('info').onclick = () => { seek(step); $('guide').showModal(); };
$('demo').onclick = () => { $('guide').close(); load(8, sample); };

function notify(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2500);
}
async function copy(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    notify(label + ' copied');
  } catch {
    window.prompt('Copy ' + label.toLowerCase(), text);
  }
}
$('copy').onclick = () => copy($('command').textContent, 'Command');
$('share').onclick = () => {
  seek(step);
  const url = new URL(location.href);
  url.hash = new URLSearchParams({order, step, fix:+fixed, agents});
  copy(url.href, 'Replay link');
};
$('save').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(trace,null,2)+'\n'], {type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'bloodrush-' + agents + '-' + order + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};
function showError(message) {
  $('error').hidden = false;
  $('error').textContent = message;
}
$('load').onclick = () => { seek(step); $('file').click(); };
$('file').onchange = async () => {
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  try {
    if (file.size > 65536) throw Error('Use a JSON array up to 64 KiB.');
    const events = JSON.parse(await file.text());
    if (!Array.isArray(events)) throw Error('Expected an array of events.');
    const n = events.length / 2;
    const id = encodeTrace(wasm,n,events);
    load(n,id);
    notify('Loaded ' + events.length + ' events');
  } catch (e) {
    showError('Import failed. ' + (e instanceof SyntaxError ? 'Invalid JSON.' : e.message) + ' See Guide for the trace format.');
  }
};

function readLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  const n = Number(params.get('agents') ?? 8);
  const id = Number(params.get('order') ?? sample);
  const pos = Number(params.get('step') ?? n*2);
  if (!Number.isInteger(n) || n<1 || n>10 || !Number.isSafeInteger(id) ||
      id<1 || id>count(n) || !Number.isInteger(pos) || pos<0 || pos>n*2) {
    load(8, sample);
    showError('Invalid replay link. Showing the example instead.');
    return;
  }
  load(n,id,pos,params.get('fix')==='1');
}

try {
  const response = await fetch('./bloodrush.wasm');
  if (!response.ok) throw Error('Failed to fetch module');
  const {instance} = await WebAssembly.instantiate(await response.arrayBuffer());
  wasm = instance.exports;
  wasm.__wasm_call_ctors?.();
  readLink();
  addEventListener('hashchange', readLink);
} catch (error) {
  console.error(error);
  showError('Bloodrush could not load its WebAssembly module. Serve this folder over HTTP or HTTPS.');
  document.querySelectorAll('button,input').forEach(el => { el.disabled = true; });
}
