import { Call, PICTURE, later } from './call.js';
import { LANGUAGES, again, lang, setLang, tr, translate } from './lang.js';

const $ = id => document.getElementById(id);
const show = (id, on) => { $(id).hidden = !on; };
const saved = {
  get: k => { try { return localStorage['gc.' + k] || ''; } catch { return ''; } },
  set: (k, v) => { try { localStorage['gc.' + k] = v; } catch {} },
};

translate(document.body);
translate($('guest').content);

// --- Windows drawn in text --------------------------------------------------

function frame(win) {
  const span = (cls, text = '') => Object.assign(document.createElement('span'), { className: cls, textContent: text });
  const [t, b, l, r] = ['t', 'b', 'l', 'r'].map(c => span('edge ' + c));
  const name = Object.assign(document.createElement('b'), { textContent: ` ${win.dataset.title} ` });
  t.append(span('', '╔═'), name, span('fill', '═'.repeat(400)));
  if ('min' in win.dataset || 'close' in win.dataset) {
    const close = 'close' in win.dataset;
    const x = Object.assign(document.createElement('button'), { type: 'button', textContent: close ? '[×]' : '[▄]' });
    x.setAttribute('aria-label', close ? 'Close settings' : 'Shrink or restore your picture');
    x.onclick = () => {
      if (close) return toggleSettings(false);
      x.textContent = win.classList.toggle('min') ? '[■]' : '[▄]';
      keepInside(win);
    };
    t.append(x);
  }
  t.append(span('', '═╗'));
  b.append(span('', '╚'), span('fill', '═'.repeat(400)), span('', '╝'));
  l.textContent = r.textContent = '║\n'.repeat(120);
  for (const e of [b, l, r]) e.ariaHidden = 'true';
  translate(t);
  win.append(t, b, l, r);
  win.titleEl = name;
  if (win.classList.contains('float')) drag(win, t);
}
document.querySelectorAll('.win').forEach(frame);

function place(win, x, y) {
  const box = win.offsetParent;
  if (!box) return;
  win.style.left = Math.max(0, Math.min(x, box.clientWidth - win.offsetWidth)) + 'px';
  win.style.top = Math.max(0, Math.min(y, box.clientHeight - win.offsetHeight)) + 'px';
  win.style.right = win.style.bottom = 'auto';
}
function keepInside(win) { if (win.style.left) place(win, win.offsetLeft, win.offsetTop); }
function drag(win, handle) {
  handle.onpointerdown = e => {
    if (e.target.closest('button') || getComputedStyle(win).position !== 'absolute') return;
    const dx = e.clientX - win.offsetLeft, dy = e.clientY - win.offsetTop;
    handle.setPointerCapture(e.pointerId);
    handle.onpointermove = m => place(win, m.clientX - dx, m.clientY - dy);
    handle.onpointerup = handle.onpointercancel = () => { handle.onpointermove = null; };
  };
}

// --- ASCII art --------------------------------------------------------------

const FACE = `┌───────────┐
│           │
│   ■   ■   │
│     ▄     │
│   ╚═══╝   │
└───┬───┬───┘
   ▀▀   ▀▀`;
$('selfface').textContent = FACE;
let beat = 0;
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
function drawLink() {
  const wire = [...'───────────'];
  if (!calm) { const p = beat++ % 22; wire[p < 11 ? p : 21 - p] = p < 11 ? '►' : '◄'; }
  const art = `┌─────────┐           ┌─────────┐
│ ■     ■ │           │ ■     ■ │
│    ▄    ├${wire.join('')}┤    ▄    │
│  ╚═══╝  │           │  ╚═══╝  │
└──┬───┬──┘           └──┬───┬──┘
  ▀▀   ▀▀               ▀▀   ▀▀`;
  for (const el of document.querySelectorAll('.link')) if (el.offsetParent) el.textContent = art;
}
document.querySelectorAll('.link').forEach(e => { e.textContent = ' '; });
drawLink();
if (!calm) setInterval(drawLink, 130);

const RAMP = ' .·:-=+*oO#%@█';
const small = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const inkFont = 'DepartureLatin, Departure, monospace';

// One 1337 frame: a brightness level per character, small enough to send as
// text. cols and rows follow the camera's shape, about 4000 characters in all.
let before = null;
function sample(video) {
  const { videoWidth: vw, videoHeight: vh } = video;
  if (!vw) return null;
  const cols = Math.min(160, Math.round(Math.sqrt(4000 * vw / vh * 11 / 7))), rows = Math.min(160, Math.round(cols * vh / vw * 7 / 11));
  small.canvas.width = cols; small.canvas.height = rows;
  small.drawImage(video, 0, 0, cols, rows);
  const px = small.getImageData(0, 0, cols, rows).data, n = cols * rows, light = new Float32Array(n), count = new Uint32Array(256);
  for (let i = 0; i < n; i++) count[light[i] = Math.round(px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11)]++;
  // Stretch the contrast between the darkest and the brightest hundredth.
  let lo = 0, hi = 255;
  for (let k = 0; (k += count[lo]) < n / 100;) lo++;
  for (let k = 0; (k += count[hi]) < n / 100;) hi--;
  if (before?.cols !== cols || before.rows !== rows) before = { cols, rows, lo, hi, levels: null };
  lo = before.lo += (lo - before.lo) * .1; hi = before.hi += (hi - before.hi) * .1;
  const levels = new Uint8Array(n), top = RAMP.length - 1, span = Math.max(40, hi - lo);
  for (let i = 0; i < n; i++) {
    const v = Math.max(0, Math.min(top, (light[i] - lo) / span * top)), was = before.levels?.[i];
    // Ignore camera noise: it flickers, and it costs bandwidth.
    levels[i] = was !== undefined && Math.abs(v - was) < .8 ? was : Math.round(v);
  }
  before.levels = levels;
  return { cols, rows, levels };
}

const squeeze = async (data, Stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new Stream('deflate-raw'))).arrayBuffer());
let frameNo = 0;
async function pack({ cols, rows, levels }) {
  let body = new Uint8Array(Math.ceil(levels.length / 2)), zip = 0;
  for (let i = 0; i < levels.length; i++) body[i >> 1] |= levels[i] << (i & 1) * 4;
  if (window.CompressionStream) { body = await squeeze(body, CompressionStream); zip = 1; }
  frameNo = frameNo + 1 & 0xffff;
  const out = new Uint8Array(5 + body.length);
  out.set([zip, cols, rows, frameNo >> 8, frameNo & 255]);
  out.set(body, 5);
  return out;
}
async function unpack(buf) {
  const b = new Uint8Array(buf), [zip, cols, rows] = b, n = cols * rows;
  let body = b.subarray(5);
  if (zip) body = await squeeze(body, DecompressionStream);
  if (!n || body.length !== Math.ceil(n / 2)) return null;
  const levels = new Uint8Array(n);
  for (let i = 0; i < n; i++) levels[i] = Math.min(RAMP.length - 1, body[i >> 1] >> (i & 1) * 4 & 15);
  return { cols, rows, levels, no: b[3] << 8 | b[4] };
}

let shade = {}; // the colors of 1337, set by paint()
function draw(canvas, { cols, rows, levels }, mirror, whole) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const shape = cols * 7 / (rows * 11), box = w / h;
  // Same rule as for video: fill the window unless that crops too much.
  const contain = whole || Math.max(shape / box, box / shape) > 1.6;
  const cw = Math[contain ? 'min' : 'max'](w / cols, h / rows * 7 / 11), ch = cw * 11 / 7;
  const x0 = (w - cw * cols) / 2, y0 = (h - ch * rows) / 2, dpr = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = shade.back; g.fillRect(0, 0, w, h);
  g.fillStyle = shade.glow; g.textBaseline = 'top'; g.font = `${ch}px ${inkFont}`;
  for (let y = 0; y < rows; y++) {
    let line = '';
    for (let x = 0; x < cols; x++) line += RAMP[levels[y * cols + (mirror ? cols - 1 - x : x)]];
    g.fillText(line, x0, y0 + y * ch);
  }
}

const tiles = new Map(); // everyone else in the call
// While 1337 is on, characters are all that leaves this computer: sendMedia()
// withholds the camera, and this sends what your own 1337 window shows.
let leet = true;
// Every visit starts in 1337. Only a refresh in the middle of a video call keeps
// video, or it would switch 1337 back on for everyone.
const videoRoom = {
  get() { try { return sessionStorage['gc.video'] || ''; } catch { return ''; } },
  set(v) { try { sessionStorage['gc.video'] = v; } catch {} },
};
(async function pump() {
  later(80, pump);
  if (!leet || !$('over').hidden) return;
  const lobby = !$('lobby').hidden, video = $(lobby ? 'check' : 'self');
  const frame = video.srcObject && sample(video);
  if (!frame) return;
  draw($(lobby ? 'checkascii' : 'selfascii'), frame, video.classList.contains('mirror'), !!screenTrack);
  if (!lobby && call) { const buf = await pack(frame); if (leet) call?.sendFrame(buf); }
})();

// --- Which call is this? ----------------------------------------------------

const WORDS = 'amber atlas bravo cedar cobra comet delta ember falcon gamma ghost hazel iris jade karma laser lemon lunar mango nova olive orbit panda pixel quartz radar robin saturn tango tiger turbo velvet violet walnut yodel zebra'.split(' ');
const pick = list => list[crypto.getRandomValues(new Uint32Array(1))[0] % list.length];
const newRoom = () => `${pick(WORDS)}-${pick(WORDS)}-${Array.from({ length: 7 }, () => pick('abcdefghjkmnpqrstuvwxyz23456789')).join('')}`;
const roomName = h => {
  try { h = decodeURIComponent(h); } catch {}
  h = h.toLowerCase().trim();
  return /^[a-z0-9-]{4,64}$/.test(h) ? h : '';
};
const readRoom = () => roomName(location.hash.slice(1));
let room, invited;
function aim(r) { room = r; invited = !!r && r !== saved.get('room'); }
aim(readRoom());
// 12 characters at most, so that names fit in the title bars.
function shortName(name) { return [...String(name || '').trim()].slice(0, 12).join('').trim(); }
$('name').value = shortName(saved.get('name'));
function lobbyText() {
  $('go').textContent = tr(invited ? 'Join call' : 'Start call');
  $('invite').textContent = tr(invited ? "You're invited to a video call. Press Join call and you're in."
    : 'P2P video calls for up to four people. H4x0r style.');
  $('hint').textContent = tr(invited ? 'Your browser will ask to use your camera and microphone. Choose Allow.'
    : "You'll get a link to send to the people you want to call.");
  show('byid', !invited);
}
lobbyText();
$('go').disabled = false;
addEventListener('hashchange', () => { if (readRoom() !== room) location.reload(); });

// --- Camera and microphone --------------------------------------------------

const media = { audio: null, video: null };
let micOn = true, camOn = true, screenTrack = null, call = null;
let picture = PICTURE[saved.get('picture')] ? saved.get('picture') : 'fast';
const NAMES = { saver: 'ultralow dial-up', fast: 'normal shit', sharp: 'fibermaxxing' };
for (const [id, p] of Object.entries(PICTURE)) {
  const label = document.createElement('label'), radio = document.createElement('input'), name = document.createElement('span'), facts = document.createElement('small');
  Object.assign(radio, { type: 'radio', name: 'picture', value: id, checked: id === picture });
  name.textContent = NAMES[id];
  facts.textContent = `${p.width}x${p.height}, ${p.fps} fps, ${p.bitrate < 1e6 ? p.bitrate / 1000 + ' kbps' : p.bitrate / 1e6 + ' Mbps'}`;
  if (p.sound) facts.textContent = tr('{facts}, sound {n} kbps', { facts: facts.textContent, n: p.sound / 1000 });
  label.append(radio, name, facts);
  $('picture').append(label);
}

// Three looks, named after the phosphors of old screens: green, amber and white.
// style.css holds their colors.
const COLORS = { '': 'P1', amber: 'P3', dos: 'P4' };
for (const [id, text] of Object.entries(COLORS)) {
  const label = document.createElement('label'), radio = document.createElement('input'), name = document.createElement('span');
  Object.assign(radio, { type: 'radio', name: 'color', value: id, checked: id === (saved.get('color') in COLORS ? saved.get('color') : '') });
  name.textContent = text;
  label.append(radio, name);
  $('color').append(label);
}
function paint(id) {
  document.documentElement.dataset.color = id;
  const css = getComputedStyle(document.documentElement);
  shade = { back: css.getPropertyValue('--deep').trim(), glow: css.getPropertyValue('--glow').trim() };
  document.querySelector('meta[name=theme-color]').content = css.getPropertyValue('--bg').trim();
}
paint(saved.get('color'));
$('color').onchange = e => { saved.set('color', e.target.value); paint(e.target.value); };

const wants = {
  audio: () => ({
    echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1,
    ...(saved.get('mic') && { deviceId: { ideal: saved.get('mic') } }),
  }),
  video: () => {
    const p = PICTURE[picture];
    return {
      width: { ideal: p.width }, height: { ideal: p.height }, frameRate: { ideal: 30, max: 30 },
      ...(saved.get('cam') ? { deviceId: { ideal: saved.get('cam') } } : { facingMode: 'user' }),
    };
  },
};

const live = k => media[k]?.readyState === 'live';

async function grab(kinds) {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'Unsupported' });
  const ask = ks => navigator.mediaDevices.getUserMedia(Object.fromEntries(ks.map(k => [k, wants[k]()])));
  let tracks = [], error = null;
  try { tracks = (await ask(kinds)).getTracks(); } catch (e) {
    error = e;
    // One missing or busy device should not take the other one down with it.
    if (kinds.length > 1) for (const k of kinds) {
      try { tracks.push(...(await ask([k])).getTracks()); } catch (e2) { error = e2; }
    }
  }
  for (const t of tracks) adopt(t);
  if (!tracks.length) throw error;
}

function adopt(track) {
  const k = track.kind;
  if (media[k] && media[k] !== track) media[k].stop();
  media[k] = track;
  if (k === 'video') track.contentHint = 'motion';
  if (k === 'audio') track.enabled = micOn;
  // Unplugged headset, or a phone taking the camera back: pick up again.
  track.onended = () => { if (media[k] === track) { media[k] = null; recover(); } };
  refresh();
  listDevices();
}

let recovering = false;
async function recover() {
  if (!call || recovering || document.hidden) return;
  const need = [...(live('audio') || !had.audio ? [] : ['audio']), ...(live('video') || !camOn || !had.video ? [] : ['video'])];
  if (!need.length) return;
  recovering = true;
  try { await grab(need); } catch (e) { console.warn('recover', e); }
  recovering = false;
  await sendMedia();
}
const had = { audio: false, video: false };
document.addEventListener('visibilitychange', () => { if (!document.hidden) { recover(); stayAwake(); } });
navigator.mediaDevices?.addEventListener?.('devicechange', () => { listDevices(); recover(); });

function why(e) {
  const inApp = /FBAN|FBAV|Instagram|Line\/|; wv\)/.test(navigator.userAgent);
  if (e?.name === 'Unsupported') return tr(!isSecureContext ? 'This page needs a secure address. Check that the link starts with https://'
    : "This browser can't make video calls. Open this link in Chrome, Safari, Edge or Firefox.");
  if (inApp) return tr('This app is blocking the camera. Open this link in Chrome or Safari instead.');
  if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') return tr('Your camera and microphone are blocked. Click the icon next to the web address, allow both, then press the button again.');
  if (e?.name === 'NotFoundError') return tr("We couldn't find a camera or microphone. Plug one in, then press the button again.");
  if (e?.name === 'NotReadableError') return tr('Another app is using your camera or microphone. Close it, then press the button again.');
  return tr("Your camera and microphone didn't start. Press the button to try again.");
}

function refresh() {
  const cam = live('video') ? media.video : null;
  for (const id of ['check', 'self']) {
    const t = id === 'self' && screenTrack ? screenTrack : cam;
    const v = $(id), was = v.srcObject?.getVideoTracks()[0];
    if (was !== (t || undefined)) v.srcObject = t ? new MediaStream([t]) : null;
    v.play?.().catch(() => {});
  }
  const back = cam?.getSettings?.().facingMode === 'environment';
  $('self').classList.toggle('mirror', !screenTrack && !back);
  $('check').classList.toggle('mirror', !back);
  show('self', cam || screenTrack);
  show('selfface', !cam && !screenTrack);
  show('selfascii', leet && !$('self').hidden);
  show('check', cam && !leet);
  show('checkascii', cam && leet);
  $('checkscreen').querySelector('.link').hidden = !!cam;
  show('trycam', !cam);
  $('selfwin').titleEl.textContent = ` ${screenTrack ? tr('your screen') : shortName($('name').value) || tr('you')} `;

  const set = (id, on) => {
    $(id).setAttribute('aria-pressed', on);
    $(id).classList.toggle('off', !on);
  };
  set('bmic', micOn && live('audio'));
  show('nomic', !live('audio'));
  set('bcam', camOn && live('video'));
  $('bscreen').textContent = tr(screenTrack ? 'Stop sharing' : 'Share screen');
  $('bscreen').classList.toggle('lit', !!screenTrack);
  layout();
}

async function sendMedia() {
  refresh();
  had.audio ||= live('audio'); had.video ||= live('video');
  if (!call) return;
  call.screen = !!screenTrack;
  videoRoom.set(leet ? '' : room);
  const c = call;
  await c.setTrack('video', leet ? null : screenTrack || (live('video') ? media.video : null));
  await c.setTrack('audio', live('audio') ? media.audio : null);
  c.setInfo({ leet, name: shortName($('name').value), mic: micOn && live('audio'), cam: !!screenTrack || live('video'), screen: !!screenTrack });
}

async function listDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const all = await navigator.mediaDevices.enumerateDevices();
  for (const [id, kind, word] of [['cam', 'videoinput', 'Camera'], ['mic', 'audioinput', 'Microphone'], ['out', 'audiooutput', 'Speaker']]) {
    const list = all.filter(d => d.kind === kind && d.deviceId);
    $(id).replaceChildren(...list.map((d, i) => new Option(d.label || `${tr(word)} ${i + 1}`, d.deviceId)));
    const now = id === 'cam' ? media.video?.getSettings().deviceId : id === 'mic' ? media.audio?.getSettings().deviceId : saved.get('out');
    if (list.some(d => d.deviceId === now)) $(id).value = now;
    $(id).disabled = !list.length;
  }
  const canPick = 'setSinkId' in HTMLMediaElement.prototype && $('out').options.length > 0;
  show('out', canPick); show('outlabel', canPick);
}

async function swap(kind) {
  media[kind]?.stop();
  media[kind] = null;
  try { await grab([kind]); } catch (e) { say(why(e), 6000); }
  await sendMedia();
}
$('cam').onchange = () => { saved.set('cam', $('cam').value); camOn = true; swap('video'); };
$('mic').onchange = () => { saved.set('mic', $('mic').value); swap('audio'); };
$('out').onchange = () => { saved.set('out', $('out').value); useSpeaker(); };
// The language menu is on the welcome page and in the settings.
const menus = document.querySelectorAll('.lang');
for (const m of menus) {
  m.append(...Object.entries(LANGUAGES).map(([code, name]) => new Option(name, code)));
  m.value = lang;
  m.onchange = () => {
    const code = m.value;
    saved.set('lang', code);
    // A language in the address would win again after a refresh.
    history.replaceState(null, '', location.pathname + location.search.replace(/([?&])lang=[^&]*&?/, '$1').replace(/[?&]$/, '') + location.hash);
    setLang(code);
    for (const x of menus) x.value = code;
    for (const t of tiles.values()) { t.trouble = again(t.trouble); t.said = '?'; }
    me.said = '?';
    translate(document.body);
    translate($('guest').content);
    lobbyText();
    refresh();
    listDevices();
    if (call) update();
    layout();
  };
}
$('picture').onchange = e => {
  picture = e.target.value;
  saved.set('picture', picture);
  call?.setPicture(PICTURE[picture]);
  if (live('video')) swap('video');
};
function useSpeaker() {
  const id = saved.get('out');
  if (id) for (const { audio } of tiles.values()) audio.setSinkId?.(id).catch(() => saved.set('out', ''));
}

// Sound meters: one in the lobby, then one under each picture in the call.
let sound = null;
// Some phones pause this after a while, and the meters would lie flat.
addEventListener('pointerdown', () => { if (sound && sound.state !== 'running') sound.resume(); });

// Loudest moment of the last 85 ms, from 0 (-60 dB, a quiet room) to 1 (as loud as it goes).
function listen(track) {
  const an = sound.createAnalyser(), src = sound.createMediaStreamSource(new MediaStream([track]));
  an.fftSize = 4096;
  src.connect(an);
  const buf = new Float32Array(an.fftSize);
  let shown = 0;
  return {
    track,
    level() {
      an.getFloatTimeDomainData(buf);
      let peak = 0;
      for (const x of buf) peak = Math.max(peak, Math.abs(x));
      // Up at once, down slowly, so short sounds can be seen.
      return shown = Math.max(shown - .04, Math.min(1, 1 + Math.log10(peak + 1e-9) / 3), 0);
    },
    stop() { src.disconnect(); },
  };
}
// A solid bar of the lightest shade, filled from the left by denser ones: ▒▒▒▓▓█░░░░░░
const bars = (level, n) => {
  const on = Math.round(level * n);
  return Array.from({ length: n }, (_, i) => i >= on ? '░' : i < on * .5 ? '▒' : i < on * .8 ? '▓' : '█').join('');
};

function meter() {
  if (!live('audio')) return;
  sound ||= new AudioContext();
  sound.resume();
  const ear = listen(media.audio);
  show('meter', true);
  (function tick() {
    if ($('lobby').hidden) return ear.stop();
    $('bars').textContent = bars(ear.level(), 20);
    setTimeout(tick, 70);
  })();
}

const me = { vu: $('selfvu') };
function showSound(who, track, off) {
  if (who.ear?.track !== track) { who.ear?.stop(); who.ear = track && sound ? listen(track) : null; }
  const level = who.ear && !off ? who.ear.level() : 0;
  // 20 characters at most: the same scale for everyone, and clear of the small window.
  const n = Math.min(20, Math.floor(who.vu.clientWidth / 7)), text = off === 'mic off' ? 'X'.repeat(n) : off ? tr(off) : bars(level, n);
  if (who.vu.textContent !== text) who.vu.textContent = text;
  // Screen readers get words, not a row of characters.
  if (who.said !== off) { who.said = off; who.vu.setAttribute('role', 'img'); who.vu.ariaLabel = tr(off || 'Sound meter'); }
  who.vu.classList.toggle('off', !!off);
  // Yellow within 3 dB of the top. Red when it clips, kept for a second so it can be seen.
  if (level > .995) who.clipped = performance.now();
  who.vu.classList.toggle('hot', level > .95);
  who.vu.classList.toggle('clip', !off && performance.now() - who.clipped < 1000);
}
setInterval(() => {
  if (!call || document.hidden) return;
  showSound(me, live('audio') ? media.audio : null, !live('audio') ? 'no mic' : !micOn && 'mic off');
  for (const t of tiles.values()) showSound(t, t.audio.srcObject?.getAudioTracks()[0], t.live && t.info.mic === false && 'mic off');
}, 70);

function chime(up) {
  if (!sound) return;
  [0, 1].forEach(i => {
    const o = sound.createOscillator(), g = sound.createGain(), at = sound.currentTime + i * .13;
    o.type = 'square';
    o.frequency.value = up === !!i ? 880 : 587;
    g.gain.setValueAtTime(.05, at);
    g.gain.exponentialRampToValueAtTime(.0001, at + .12);
    o.connect(g).connect(sound.destination);
    o.start(at); o.stop(at + .13);
  });
}

// --- Lobby ------------------------------------------------------------------

function problem(e) {
  $('problemtext').textContent = why(e);
  show('anyway', e?.name !== 'Unsupported');
  show('problem', true);
}
$('trycam').onclick = async () => {
  $('trycam').disabled = true;
  try { await grab(['audio', 'video']); show('problem', false); meter(); } catch (e) { problem(e); }
  $('trycam').disabled = false;
};
$('checkview').onclick = () => {
  setLeet(!leet);
};
async function start(button) {
  button.disabled = true;
  try {
    // Try again for whatever is missing, but one of the two is enough to join.
    const need = ['audio', 'video'].filter(k => !live(k));
    if (need.length) await grab(need).catch(e => { if (need.length > 1) throw e; });
    enter();
  } catch (err) { problem(err); }
  button.disabled = false;
}
$('join').onsubmit = e => { e.preventDefault(); aim(readRoom()); start($('go')); };
// Takes a call ID, spaces instead of dashes too, or a whole pasted link.
$('byid').onsubmit = e => {
  e.preventDefault();
  const text = $('callid').value.trim(), at = text.indexOf('#');
  const id = roomName(at < 0 ? text.replace(/\s+/g, '-') : text.slice(at + 1));
  $('badid').textContent = id ? '' : tr("That doesn't look like a call ID or link.");
  if (!id) return $('callid').focus();
  const ask = at < 0 ? '' : text.slice(0, at);
  if (/[?&](normie|1337)\b/.test(ask)) setLeet(/[?&]1337\b/.test(ask));
  aim(id);
  start($('joinid'));
};
$('callid').oninput = () => { $('badid').textContent = ''; };
$('anyway').onclick = () => enter();

// --- The call ---------------------------------------------------------------

let startedAt = 0, sayTimer, lastLeft = '';

function say(text, ms) {
  clearTimeout(sayTimer);
  $('overlay').textContent = text;
  show('overlay', !!text);
  if (ms) sayTimer = setTimeout(() => show('overlay', false), ms);
}

function enter() {
  saved.set('name', shortName($('name').value));
  sound ||= new AudioContext();
  sound.resume();
  room ||= newRoom();
  if (!invited) saved.set('room', room);
  history.replaceState(null, '', location.pathname + location.search + '#' + room);
  showLink();
  show('lobby', false); show('call', true);
  listDevices();
  stayAwake();
  camOn = live('video');
  dial();
}

function dial() {
  call = new Call({ url: new URL('signal.php', location.href).href, room, forceRelay: new URLSearchParams(location.search).has('relay') });
  call.picture = PICTURE[picture];
  const c = call, on = (type, fn) => c.addEventListener(type, e => { if (call === c) fn(e.detail); });
  on('change', update);
  on('link', addTile);
  on('unlink', dropTile);
  on('joined', r => { show('fresh', !r.locked); layout(); });
  on('server', ok => say(ok || startedAt ? '' : tr('Trying to reach the call server. Check your internet connection.')));
  on('ended', r => {
    if (r === 'replaced') return finish(tr('This call is now open in another tab.'));
    if (saved.get('room') === room) saved.set('room', '');
    history.replaceState(null, '', location.pathname + location.search);
    finish(tr('This Gunthercall is private. Open the full link you were sent.'));
    $('again').textContent = tr('Back');
  });
  sendMedia();
  update();
  c.start();
}

const nameOf = t => t.name || tr('Guest');

function addTile(link) {
  const win = $('guest').content.firstElementChild.cloneNode(true), q = x => win.querySelector(x);
  frame(win);
  const t = { link, win, name: '', info: {}, live: false, mood: q('.mood'), video: q('video'), audio: q('audio'), canvas: q('canvas'), face: q('.face'), vu: q('.vu'), note: q('.note') };
  t.face.textContent = FACE;
  // In the title bar: a plain wire when direct, a box in the middle when relayed.
  t.route = document.createElement('b');
  win.titleEl.after(t.route);
  tiles.set(link.sid, t);
  $('selfwin').before(win);
  useSpeaker();
  const on = (type, fn) => link.addEventListener(type, e => { if (tiles.get(link.sid) === t) fn(e.detail); });
  on('state', state => {
    if (state === 'connected') {
      if (!t.live) chime(true);
      if (!t.live) dropAsks();
      t.live = true;
      t.trouble = '';
    }
    update();
  });
  on('track', track => {
    const el = track.kind === 'video' ? t.video : t.audio;
    el.srcObject = new MediaStream([track]);
    el.play().catch(e => { if (e.name === 'NotAllowedError') show('unblock', true); });
  });
  on('info', i => { if (i.leet) leetOn(i.name); t.info = i; t.name = shortName(i.name); update(); });
  on('message', m => leetMessage(t, m));
  on('frame', async buf => {
    const f = await unpack(buf).catch(() => null);
    // Frames can overtake each other. Newest wins, and the counter wraps.
    if (!f || (t.frame && (f.no - t.frame.no & 0xffff) > 0x8000)) return;
    t.frame = f;
    t.frames = (t.frames || 0) + 1;
    if (leet && !t.canvas.hidden) draw(t.canvas, f, false, !!t.info.screen);
  });
  on('stats', x => { t.stats = x; stats(t); });
  on('trouble', relay => {
    t.trouble = tr(relay === 'ok' ? 'Still trying to connect. A VPN or a strict network may be in the way.'
      : "Your networks won't connect directly. Turn off any VPN, or try mobile data instead of Wi-Fi.");
    update();
  });
  t.video.onresize = fit;
  update();
}

function dropTile(link) {
  const t = tiles.get(link.sid);
  if (!t) return;
  tiles.delete(link.sid);
  t.video.srcObject = t.audio.srcObject = null;
  t.ear?.stop();
  t.win.remove();
  if (t.live) {
    chime(false);
    lastLeft = nameOf(t);
    if ([...tiles.values()].some(x => x.live)) {
      say(tr('{name} left the call.', { name: lastLeft }), 4000);
      countVotes();
    } else { closeAsks(); say(''); }
  }
  update();
}
function clearTiles() {
  for (const t of tiles.values()) { t.ear?.stop(); t.win.remove(); }
  tiles.clear();
}

// One place decides what is on screen, from who is here and how they are doing.
function update() {
  const all = [...tiles.values()], live = all.filter(t => t.live), inCall = live.length > 0;
  if (inCall && !startedAt) { startedAt = Date.now(); say(''); }
  if (!inCall) { startedAt = 0; show('unblock', false); $('health').textContent = $('health').className = $('clock').textContent = $('details').textContent = ''; }

  const trouble = all.find(t => t.trouble)?.trouble;
  const state = call?.full ? 'full' : all.length ? 'connecting' : 'waiting';
  $('stage').titleEl.textContent = ` ${tr(state === 'full' ? 'line busy' : state)} `;
  $('lonelytext').textContent = state === 'full' ? tr("This call already has four people. You'll join as soon as someone leaves.")
    : state === 'connecting' ? trouble || tr("They're here. Connecting you now...")
    : lastLeft ? tr("{name} left the call. If they open the link again, you'll reconnect.", { name: lastLeft })
    : tr(invited ? "You're in. Waiting for the others." : "You're in. Send this link to the people you want to call:");
  show('linkbox', state === 'waiting' && !invited);
  $('thisid').textContent = tr('Call ID: {id}', { id: room });
  show('stage', !inCall);

  for (const t of all) {
    const seen = t.live && t.info.cam !== false;
    t.win.hidden = !inCall;
    t.win.titleEl.textContent = ` ${nameOf(t)} `;
    show2(t.video, seen && !leet); show2(t.canvas, seen && leet); show2(t.face, !seen); t.face.classList.toggle('off', t.info.cam === false);
    t.note.textContent = t.link.state === 'reconnecting' ? tr('Connection dropped. Reconnecting...') : t.link.state === 'connecting' ? t.trouble || tr('Connecting...') : '';
    show2(t.note, !!t.note.textContent);
    showRoute(t);
  }
  const names = live.map(nameOf).join(', ');
  $('who').textContent = inCall ? names : 'Gunthercall';
  document.title = inCall ? tr('In call: {names}', { names }) : 'Gunthercall';
  moods();
  layout();
}
const show2 = (el, on) => { el.hidden = !on; };

// Split gives everyone the same size, you included. Otherwise you sit in the
// small window on top.
let split = saved.get('view') === 'split';
function layout() {
  const area = $('area'), W = area.clientWidth, H = area.clientHeight;
  area.classList.toggle('split', split);
  $('bview').textContent = split ? tr('Split') : 'PiP'; // the one you have now
  if (!W || !H) return;
  const wins = [...area.children].filter(w => w.classList.contains('win') && !w.hidden && (split || w !== $('selfwin')));
  // Pick the number of columns that leaves the biggest 4:3 picture in each.
  let cols = 1, best = 0;
  for (let c = 1; c <= wins.length; c++) {
    const w = W / c - 29, h = H / Math.ceil(wins.length / c) - 71, size = Math.min(w, h * 4 / 3);
    if (size > best) { best = size; cols = c; }
  }
  // Two tracks per window, so that a shorter last row can sit in the middle.
  area.style.gridTemplateColumns = `repeat(${cols * 2}, minmax(0, 1fr))`;
  const rest = wins.length % cols;
  wins.forEach((w, i) => { w.style.gridColumn = rest && i === wins.length - rest ? `${cols - rest + 1} / span 2` : 'span 2'; });
  // The small window takes the shape of your camera, so a phone held upright
  // shows an upright picture.
  const me = $('self'), win = $('selfwin');
  if (me.videoWidth) {
    const shape = Math.max(.5, Math.min(2, me.videoWidth / me.videoHeight));
    win.style.setProperty('--shape', shape);
    win.classList.toggle('tall', shape < 1);
  }
  if (!split) keepInside(win);
  // While you wait, keep the text clear of that window: beside it if there is
  // room, otherwise above it. If that is too much, the drawing goes and then
  // the window shrinks.
  win.classList.remove('small');
  const text = $('lonely'), side = W - 2 * (win.offsetWidth + 40), clear = !split && !$('stage').hidden, under = clear && side < 440;
  text.classList.toggle('under', under);
  text.classList.remove('tight');
  text.style.maxWidth = clear && !under ? `${Math.min(660, side)}px` : '';
  const tooLong = () => {
    text.style.maxHeight = under ? `${Math.max(150, H - win.offsetHeight - 50)}px` : '';
    return under && text.scrollHeight > text.clientHeight + 1;
  };
  text.classList.toggle('tight', tooLong());
  win.classList.toggle('small', tooLong());
  tooLong();
  for (const t of tiles.values()) showRoute(t);
  fit();
}
$('bview').onclick = () => {
  split = !split;
  saved.set('view', split ? 'split' : 'small');
  layout();
};
new ResizeObserver(layout).observe($('area'));

function fit() {
  const list = [...tiles.values()].map(t => [t.video, t.info.screen]);
  for (const [v, screen] of [...list, [$('self'), screenTrack]]) {
    const box = v.parentElement;
    if (!v.videoWidth || !box.clientHeight) { v.classList.toggle('fit', !!screen); continue; }
    const a = v.videoWidth / v.videoHeight, b = box.clientWidth / box.clientHeight;
    // Fill the window unless that would crop away much of the person.
    v.classList.toggle('fit', !!screen || Math.max(a / b, b / a) > 1.6);
  }
}
$('self').onresize = layout;

// --- 1337 -------------------------------------------------------------------
// One press turns it on for everyone. It goes off only once every person in the
// call has said yes, and each computer counts the votes for itself, so nobody
// else can switch your camera back on. When in doubt it stays on.

const asks = new Map(); // ask id -> who agreed ('me' or a tile)
const closed = new Set();
let askTimer, askNo = 0;

function setLeet(on) {
  leet = on;
  before = null;
  $('bascii').setAttribute('aria-pressed', on);
  $('bascii').classList.toggle('lit', on);
  $('checkview').setAttribute('aria-checked', on);
  $('checkview').querySelector('.track').textContent = on ? '░░░███' : '███░░░';
  $('onoff').textContent = tr(on ? 'on' : 'off');
  $('about1337').textContent = tr(on ? 'Only ASCII and your voice leave your computer, never your video. Want a normie call? Turn it off.'
    : 'Normie call: people see your real video. If anyone in the call has 1337 on, it turns on for everyone until all agree to turn it off.');
  showLink();
  sendMedia();
  update();
}
function leetOn(name) {
  if (leet) return;
  setLeet(true);
  say(tr('{name} turned on 1337 for everyone.', { name: shortName(name) || tr('Someone') }), 5000);
}

function openAsk(id) {
  if (!asks.has(id)) asks.set(id, new Set());
  clearTimeout(askTimer);
  askTimer = setTimeout(() => { dropAsks(); say(tr('Not everyone answered, so 1337 stays on.'), 5000); }, 45000);
  return asks.get(id);
}
function closeAsks() {
  for (const id of asks.keys()) closed.add(id);
  asks.clear();
  clearTimeout(askTimer);
  showAsk();
}
// Give up on switching off. Saying so keeps everyone in the same state.
function dropAsks() {
  if (!asks.size) return;
  closeAsks();
  call?.tellAll({ t: 'leet', name: shortName($('name').value) });
}
function vote(id, yes) {
  call.tellAll({ t: 'vote', id, yes });
  if (yes) openAsk(id).add('me');
}
function leetMessage(t, m) {
  if (m.t === 'leet') {
    const asking = asks.size;
    leetOn(m.name);
    if (asking) { dropAsks(); say(tr('1337 stays on.'), 5000); }
  }
  if (m.t !== 'vote' || !leet || typeof m.id !== 'string' || closed.has(m.id)) return;
  if (!m.yes) { closeAsks(); return say(tr('{name} wants to keep 1337 on.', { name: nameOf(t) }), 5000); }
  const mine = [...asks.values()].some(v => v.has('me'));
  openAsk(m.id).add(t);
  // Already agreed to one request? Then that covers one made at the same time.
  if (mine && !asks.get(m.id).has('me')) vote(m.id, true);
  countVotes();
}
function countVotes() {
  const live = [...tiles.values()].filter(t => t.live);
  if (leet && [...asks.values()].some(v => v.has('me') && live.every(t => v.has(t)))) {
    closeAsks();
    setLeet(false);
    say(tr('Everyone agreed. Video is back on.'), 5000);
  }
  showAsk();
}
function showAsk() {
  const open = [...asks].filter(([, v]) => !v.has('me'));
  const mine = [...asks.values()].find(v => v.has('me'));
  show('ask', !!open.length);
  if (open.length) {
    const by = [...tiles.values()].find(t => open[0][0].startsWith(t.link.sid + '.'));
    $('asktext').textContent = tr('{name} wants to turn 1337 off. If everyone agrees, your real video is sent again.', { name: by ? nameOf(by) : tr('Someone') });
  }
  $('bascii').textContent = mine ? tr('1337: asking') : '1337';
  if (mine) say(tr('Waiting for {names} to agree to turn 1337 off.', { names: [...tiles.values()].filter(t => t.live && !mine.has(t)).map(nameOf).join(', ') }));
}
$('askyes').onclick = () => { for (const id of [...asks.keys()]) vote(id, true); countVotes(); };
$('askno').onclick = () => { for (const id of [...asks.keys()]) vote(id, false); closeAsks(); };
$('bascii').onclick = () => {
  const others = [...tiles.values()].some(t => t.live);
  if (!leet) {
    setLeet(true);
    call.tellAll({ t: 'leet', name: shortName($('name').value) });
    if (others) say(tr('1337 is on for everyone. Only ASCII is being sent.'), 5000);
  } else if (!others) setLeet(false);
  else if ([...asks.values()].some(v => v.has('me'))) { dropAsks(); say(tr('1337 stays on.'), 3000); }
  else { vote(`${call.sid}.${++askNo}`, true); countVotes(); }
};

function showRoute(t) {
  const { relayed } = t.stats || {}, roomy = t.win.clientWidth > 330;
  const via = /turns?:[^"]*cloudflare/.test(JSON.stringify(call?.ice)) ? 'Cloudflare' : tr('relay');
  t.route.textContent = !t.live || relayed === undefined ? '' : relayed ? roomy ? `═ ■─[▒]─■ ${tr('via {name}', { name: via })} ` : '■[▒]■ ' : roomy ? `═ ■─────■ ${tr('direct')} ` : '■───■ ';
  t.route.classList.toggle('relayed', !!relayed);
}

// A face under each of the others, across from the sound meter. Round trip in ms, lost packets, and how
// unevenly the sound arrives in seconds: over the first row is so-so, over the second is bad.
const LIMITS = [[200, .02, .03], [350, .06, .08]];
const MOODS = [['🙂', 'Good connection'], ['😐', 'So-so connection'], ['😞', 'Weak connection']];
function rate(was, ping, loss, jitter) {
  // Averaged over a few seconds, and a bit slower to cheer up, so that it doesn't flicker.
  const old = was?.avg || [ping, 0, 0], avg = [ping, loss, jitter].map((v, i) => old[i] + (v - old[i]) * .3);
  const over = k => avg.some((v, i) => v > LIMITS[k][i] * (was?.level > k ? .8 : 1));
  return { avg, level: over(1) ? 2 : over(0) ? 1 : 0 };
}
function moods() {
  for (const t of tiles.values()) {
    const [face, text] = MOODS[!t.live || !t.line ? -1 : t.link.state !== 'connected' ? 2 : t.line.level] || ['', ''];
    t.mood.textContent = face;
    t.mood.title = t.mood.ariaLabel = tr(text);
  }
}

function stats(t) {
  const s = t.stats;
  t.leetFps = t.frames || 0;
  t.frames = 0;
  t.line = rate(t.line, s.ping, s.loss, s.jitter);
  moods();
  showRoute(t);
  const known = [...tiles.values()].filter(x => x.live && x.stats), weak = known.filter(x => x.line.level > 1);
  $('health').className = weak.length ? 'weak' : '';
  $('health').textContent = `${tr((weak.length ? 'Weak' : 'Good') + (innerWidth < 500 ? '' : ' connection'))}${weak.length && known.length > 1 && innerWidth > 700 ? ` (${weak.map(nameOf).join(', ')})` : ''}, ${Math.max(...known.map(x => x.stats.ping))} ms`;
  $('details').textContent = known.map(x => [
    known.length > 1 ? nameOf(x) : '',
    tr(x.stats.relayed ? 'Path: through the relay (no direct route)' : 'Path: direct, person to person'),
    tr('Round trip: {n} ms', { n: x.stats.ping }), x.stats.buffer === null ? '' : tr('Video buffer: {n} ms', { n: x.stats.buffer }),
    leet ? x.frame ? tr('Receiving: {size} characters, {fps} a second, {kbps} kbps', { size: `${x.frame.cols}x${x.frame.rows}`, fps: x.leetFps, kbps: x.stats.kbps }) : ''
      : x.stats.size ? tr('Receiving: {size}, {fps} fps, {kbps} kbps', x.stats) : '', tr('Lost packets: {n}%', { n: (x.stats.loss * 100).toFixed(1) }),
  ].filter(Boolean).join('\n')).join('\n\n');
}
$('details').style.whiteSpace = 'pre-line';

setInterval(() => {
  if (!startedAt) return;
  const s = Math.floor((Date.now() - startedAt) / 1000), two = n => String(n).padStart(2, '0');
  $('clock').textContent = `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}, 1000);

let wake;
async function stayAwake() {
  if (!call && $('call').hidden) return;
  try { if (!wake || wake.released) wake = await navigator.wakeLock?.request('screen'); } catch {}
}

// --- Buttons ----------------------------------------------------------------

$('bmic').onclick = async () => {
  if (!live('audio')) { micOn = true; return swap('audio'); }
  micOn = !micOn;
  media.audio.enabled = micOn;
  await sendMedia();
};
$('bcam').onclick = async () => {
  $('bcam').disabled = true;
  camOn = !(camOn && live('video'));
  if (camOn) await swap('video');
  else { media.video.stop(); media.video = null; await sendMedia(); }
  $('bcam').disabled = false;
};
show('bscreen', !!navigator.mediaDevices?.getDisplayMedia);
$('bscreen').onclick = async () => {
  if (screenTrack) { screenTrack.stop(); screenTrack = null; return sendMedia(); }
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 30 } } });
    screenTrack = s.getVideoTracks()[0];
    screenTrack.contentHint = 'detail';
    screenTrack.onended = () => { screenTrack = null; sendMedia(); };
    await sendMedia();
  } catch (e) { if (e.name !== 'NotAllowedError') say(tr("Screen sharing didn't start. Try again."), 5000); }
};
function toggleSettings(on = $('settings').hidden) {
  show('settings', on);
  $('call').classList.toggle('tuning', on);
  $('bset').setAttribute('aria-expanded', on);
  if (on) { listDevices(); $('settings').querySelector('select').focus(); } else $('bset').focus();
}
$('bset').onclick = () => toggleSettings();
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('settings').hidden) toggleSettings(false); });
$('unblock').onclick = () => { for (const t of tiles.values()) { t.audio.play(); t.video.play(); } show('unblock', false); };
$('bend').onclick = () => { chime(false); finish(tr('You hung up.')); };

// The link you share starts others the way you are now: in 1337, or as a normie.
function showLink() { $('linkurl').value = `${location.origin}${location.pathname}${leet ? '' : '?normie'}#${room}`; }
$('linkurl').onclick = () => $('linkurl').select();
for (const id of ['copy', 'copylink']) $(id).onclick = async () => {
  const label = id === 'copy' ? 'Copy link' : 'Copy call link';
  try { await navigator.clipboard.writeText($('linkurl').value); } catch { $('linkurl').select(); document.execCommand('copy'); }
  $(id).textContent = tr('Copied');
  setTimeout(() => { $(id).textContent = tr(label); }, 2000);
};
show('share', !!navigator.share && matchMedia('(pointer:coarse)').matches);
$('share').onclick = () => navigator.share({ title: 'Gunthercall', text: tr('Join my video call:'), url: $('linkurl').value }).catch(() => {});
$('fresh').onclick = () => {
  room = newRoom();
  saved.set('room', room);
  call.stop();
  clearTiles();
  lastLeft = '';
  history.replaceState(null, '', location.pathname + location.search + '#' + room);
  showLink();
  dial();
};

function finish(text) {
  closeAsks();
  const c = call;
  call = null;
  videoRoom.set('');
  c?.stop();
  clearTiles();
  startedAt = 0;
  screenTrack?.stop();
  for (const k of ['audio', 'video']) { media[k]?.stop(); media[k] = null; }
  wake?.release?.().catch(() => {});
  document.title = 'Gunthercall';
  $('overtext').textContent = text;
  $('over').querySelector('.win').append($('install'));
  show('call', false); show('over', true);
  $('again').focus();
}
$('again').onclick = () => location.reload();

// --- Install as an app ------------------------------------------------------

const installed = matchMedia('(display-mode: standalone)').matches || !!navigator.standalone;
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
let offer = null;
show('install', !installed && (apple || /Android/.test(navigator.userAgent)));
addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; $('installhint').textContent = ''; show('install', !installed); });
addEventListener('appinstalled', () => { offer = null; $('doinstall').hidden = true; $('installhint').textContent = tr('Installed'); });
$('doinstall').onclick = async () => {
  if (!offer) {
    $('installhint').textContent = tr(apple ? 'Tap the Share button, then Add to Home Screen.' : 'Open the browser menu and choose Install app or Add to Home screen.');
    return;
  }
  const o = offer;
  offer = null; // a prompt works only once
  await o.prompt();
};

// ?normie in a link starts with 1337 off, ?1337 with it on.
const ask = new URLSearchParams(location.search);
setLeet(!(room && videoRoom.get() === room) && (ask.has('1337') || !ask.has('normie')));

// Already allowed on an earlier visit? Then show the preview straight away.
(async () => {
  try {
    const p = await Promise.all(['camera', 'microphone'].map(name => navigator.permissions.query({ name })));
    if (p.every(x => x.state === 'granted') && !call) { await grab(['audio', 'video']); if (!call) meter(); }
  } catch {}
})();
