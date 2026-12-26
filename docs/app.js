const $ = selector => document.querySelector(selector);
const two = n => String(n).padStart(2, '0');
const format = new Intl.NumberFormat('en-US').format;
const icon = (element, name) => element.querySelector('use').setAttribute('href', '#' + name);
const statuses = [
  ['Waiting', 'wait'], ['Saw free', 'eye'], ['Saw taken', 'eye'],
  ['Confirmed', 'check'], ['Confirmed', 'check'], ['Declined', 'cross']
];

const tickets = Array.from({length: 8}, (_, id) => {
  const card = $('#ticket').content.firstElementChild.cloneNode(true);
  card.querySelector('.agent span').textContent = 'Agent ' + two(id + 1);
  // A decorative, non-scannable pattern unique to each ticket.
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 86 32');
  svg.setAttribute('preserveAspectRatio', 'none');
  for (let x = 0; x < 86;) {
    const width = 1 + ((x * 7 + id * 3) % 4);
    const bar = document.createElementNS(svg.namespaceURI, 'rect');
    bar.setAttribute('x', x);
    bar.setAttribute('width', width);
    bar.setAttribute('height', 32);
    svg.append(bar);
    x += width + 1 + ((x + id) % 3);
  }
  card.querySelector('.code').append(svg);
  $('.tickets').append(card);
  return card;
});
const marks = Array.from({length: 16}, () => $('.track').appendChild(document.createElement('i')));

let wasm, totals, rank = 0, step = 16, fixed = false, frames;
let timer, toastTimer;

function toast(message) {
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 2500);
}

// Blood returns ten nibbles per frame. JS only unpacks and presents them.
function loadFrames() {
  frames = Array.from({length: 17}, (_, i) => {
    const word = wasm.seat_frame(BigInt(rank), i, Number(fixed));
    const nibble = n => Number((word >> BigInt(4 * n)) & 15n);
    const states = tickets.map((_, id) => nibble(id));
    const active = nibble(8) - 1;
    const count = nibble(9);
    if (i) marks[i - 1].dataset.state = states[active];
    return {states, active, count};
  });
  const result = totals[+fixed];
  $('#total').textContent = format(result.total);
  $('#bad').textContent = format(result.bad);
  $('#bad').style.color = fixed ? 'var(--green)' : 'var(--red)';
  $('#states').textContent = format(result.states);
  $('#order span').textContent = rank === 0 ? 'Worst case' :
    rank === result.total - 1 ? 'One at a time' : 'Order #' + format(rank + 1);
}

function eventLabel(active, states) {
  if (active < 0) return 'All eight agents are waiting to check seat 81B.';
  const words = [
    '', 'checks 81B. The seat looks free.', 'checks 81B. The seat is taken.',
    fixed ? 'checks and claims 81B in one step.' : 'books 81B using the earlier check.',
    'gets another pass for the same seat.',
    fixed ? 'is declined. Seat 81B is already taken.' : 'saw a taken seat and gets no pass.'
  ];
  return 'Agent ' + two(active + 1) + ' ' + words[states[active]];
}

function draw(animate = false) {
  const {states, active, count} = frames[step];
  const over = count > 1;
  document.body.dataset.fixed = fixed;
  document.body.dataset.mode = over ? 'bad' : fixed || step === 16 ? 'good' : 'pending';
  $('#passes').textContent = count + (count === 1 ? ' pass.' : ' passes.');
  $('#status').textContent = over ? 'Overbooked' : fixed ? 'Atomic booking on' :
    step === 16 ? 'Booked once · fix off' : 'Check then book · fix off';
  $('#subtitle').textContent = fixed ?
    'The last seat is checked and claimed in a single step.' :
    'Eight agents try to book the last seat on the same flight.';
  tickets.forEach((card, i) => {
    const state = states[i];
    card.classList.toggle('fresh', animate && active === i);
    if (Number(card.dataset.state) === state) return;
    card.dataset.state = state;
    card.querySelector('b').textContent = state ? '81B' : '—';
    card.querySelector('.stub span').textContent = statuses[state][0];
    icon(card.querySelector('.stub'), statuses[state][1]);
    card.setAttribute('aria-label', 'Agent ' + (i + 1) + ', ' + statuses[state][0] +
      (state === 4 ? ', duplicate boarding pass' : ''));
  });
  marks.forEach((mark, i) => mark.classList.toggle('past', i < step));
  const label = eventLabel(active, states);
  $('#seek').value = step;
  $('#seek').setAttribute('aria-valuetext', 'Event ' + step + ' of 16. ' + label);
  $('#action').textContent = label;
  $('#step').textContent = two(step) + ' / 16';
  icon($('#play'), timer ? 'pause' : step === 16 ? 'replay' : 'play-icon');
  $('#play span').textContent = timer ? 'Pause' : step === 16 ? 'Replay' : 'Play';
  icon($('#fix'), fixed ? 'unlock' : 'lock');
  $('#fix span').textContent = fixed ? 'Undo atomic fix' : 'Apply atomic fix';
  $('#fix').setAttribute('aria-pressed', String(fixed));
}

function stop() {
  clearInterval(timer);
  timer = undefined;
}
function togglePlayback() {
  if (timer) {
    stop();
  } else {
    if (step === 16) step = 0;
    timer = setInterval(() => {
      if (++step === 16) stop();
      draw(true);
    }, 420);
  }
  draw();
}

function selectOrder(value) {
  stop();
  rank = value;
  loadFrames();
  $('#choose').close();
  step = 0;
  togglePlayback();
}

function openDialog(dialog) {
  stop();
  if (frames) draw();
  dialog.showModal();
}
$('#info').onclick = () => openDialog($('#explain'));
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  };
}

function readLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  const n = Number(params.get('order'));
  const at = Number(params.get('step') ?? 16);
  rank = Number.isSafeInteger(n) && n >= 1 && n <= totals[0].total ? n - 1 : 0;
  fixed = params.get('fix') === '1';
  step = Number.isInteger(at) && at >= 0 && at <= 16 ? at : 16;
  stop();
  loadFrames();
  draw();
}

$('#play').onclick = togglePlayback;
$('#seek').oninput = event => {
  stop();
  step = event.target.valueAsNumber;
  draw();
};
$('#fix').onclick = () => {
  stop();
  fixed = !fixed;
  loadFrames();
  draw();
};
$('#order').onclick = () => {
  $('#number').value = rank + 1;
  $('#number').setCustomValidity('');
  openDialog($('#choose'));
};
$('#worst').onclick = () => selectOrder(0);
$('#serial').onclick = () => selectOrder(totals[0].total - 1);
$('#shuffle').onclick = () => selectOrder(Math.floor(Math.random() * totals[0].total));
$('#number').oninput = () => $('#number').setCustomValidity('');
$('#pick').onsubmit = event => {
  event.preventDefault();
  const field = $('#number');
  const raw = field.value.replaceAll(',', '').trim();
  const n = Number(raw);
  if (!/^[0-9]+$/.test(raw) || n < 1 || n > totals[0].total) {
    field.setCustomValidity('Choose a number between 1 and ' + format(totals[0].total) + '.');
    field.reportValidity();
    return;
  }
  selectOrder(n - 1);
};
$('#share').onclick = async () => {
  stop();
  draw();
  const url = new URL(location.href);
  url.hash = new URLSearchParams({order: rank + 1, step, fix: +fixed}).toString();
  try {
    await navigator.clipboard.writeText(url.href);
    toast('Replay link copied');
  } catch {
    window.prompt('Copy this replay link', url.href);
  }
};

try {
  const response = await fetch('./seat81b.wasm');
  if (!response.ok) throw new Error('Failed to load seat81b.wasm');
  const {instance} = await WebAssembly.instantiate(await response.arrayBuffer());
  wasm = instance.exports;
  wasm.__wasm_call_ctors?.();
  totals = [0, 1].map(policy => ({
    total: Number(wasm.seat_stats(0, policy)),
    bad: Number(wasm.seat_stats(1, policy)),
    states: Number(wasm.seat_stats(2, policy))
  }));
  readLink();
  addEventListener('hashchange', readLink);
  $('#controls').disabled = false;
} catch (error) {
  console.error(error);
  $('.sim').hidden = $('.ledger').hidden = true;
  $('#status').textContent = 'Simulation unavailable';
  $('#error').hidden = false;
  $('#error').textContent = 'The Blood module could not start. Reload this page over HTTP or HTTPS in a browser with WebAssembly enabled.';
}
