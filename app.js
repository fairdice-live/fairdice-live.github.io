(function () {
'use strict';
var F = window.FairDice, C = F.COLORS;
var $ = function (id) { return document.getElementById(id); };
var CHAIN = '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
var HOSTS = ['https://api.drand.sh/', 'https://drand.cloudflare.com/'];
var GENESIS = 1692803367, PERIOD = 3;
var LS = 'colordice.v2';
var state = load() || {};
var history = Array.isArray(state.history) ? state.history : [];
var busy = false, verifying = false;

// ---- streamer mode ----
var STREAM_KEY = 'colordice.streamer';
var SHOW_KEY = 'colordice.showResult';
var streamerOn = false, showResultClear = false, revealTimer = null;
try { streamerOn = localStorage.getItem(STREAM_KEY) === '1'; } catch (e) {}
try { showResultClear = localStorage.getItem(SHOW_KEY) === '1'; } catch (e) {}
function paintStreamer() {
document.documentElement.classList.toggle('streamer', streamerOn);
if (!streamerOn) document.documentElement.classList.remove('reveal');
var b = $('streamerBtn');
if (b) { b.setAttribute('aria-pressed', streamerOn ? 'true' : 'false'); }
var c = $('showResult');
if (c) c.checked = showResultClear;
}
function setStreamer(on) {
streamerOn = !!on;
try { localStorage.setItem(STREAM_KEY, streamerOn ? '1' : '0'); } catch (e) {}
if (!streamerOn && revealTimer) { clearTimeout(revealTimer); revealTimer = null; }
paintStreamer();
}
function revealResult() {
if (!streamerOn || !showResultClear) return;
document.documentElement.classList.add('reveal');
if (revealTimer) clearTimeout(revealTimer);
revealTimer = setTimeout(function () {
document.documentElement.classList.remove('reveal');
revealTimer = null;
}, 4000);
}


// ---- sound (synthesized, no files) ----
var MUTE_KEY = 'colordice.muted';
var muted = false;
try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) {}
var actx = null;
function audio() {
if (muted) return null;
try {
if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
if (actx.state === 'suspended') actx.resume();
return actx;
} catch (e) { return null; }
}
function tone(freq, dur, type, gain, when) {
var ctx = audio(); if (!ctx) return;
var t = ctx.currentTime + (when || 0);
var o = ctx.createOscillator(), g = ctx.createGain();
o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
g.gain.setValueAtTime(0.0001, t);
g.gain.exponentialRampToValueAtTime(gain || 0.08, t + 0.008);
g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
o.connect(g); g.connect(ctx.destination);
o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, gain, freq) {
var ctx = audio(); if (!ctx) return;
var n = Math.floor(ctx.sampleRate * dur);
var buf = ctx.createBuffer(1, n, ctx.sampleRate);
var data = buf.getChannelData(0);
for (var i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
var src = ctx.createBufferSource(); src.buffer = buf;
var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 1800; f.Q.value = 0.8;
var g = ctx.createGain(); g.gain.value = gain || 0.05;
src.connect(f); f.connect(g); g.connect(ctx.destination);
src.start();
}
function sndTick() { noise(0.035, 0.045, 2200); }
function sndLand() { tone(180, 0.09, 'triangle', 0.09); noise(0.05, 0.04, 900); }
function sndWheelTick() { tone(1400, 0.03, 'square', 0.025); }
function sndDing() { tone(880, 0.28, 'sine', 0.07); tone(1320, 0.34, 'sine', 0.045, 0.04); }
function paintMute() {
var b = $('mute'); if (!b) return;
b.setAttribute('aria-pressed', muted ? 'true' : 'false');
b.textContent = muted ? '🔇' : '🔊';
b.title = muted ? 'Unmute sounds' : 'Mute sounds';
b.setAttribute('aria-label', b.title);
}

function load() { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { return null; } }
function save() { state.history = history; try { localStorage.setItem(LS, JSON.stringify(state)); } catch (e) {} }
function setCountWord(n) { var w = document.getElementById('countWord'); if (w) w.textContent = n === 1 ? 'die' : 'dice'; }
function clampCount(v) { v = parseInt(v, 10); if (isNaN(v)) v = 1; return Math.max(1, Math.min(100, v)); }
function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function publicSeed() { return ($('publicSeed').value || '').trim() || 'petluck'; }
function dieEl(idx, size) {
var d = el('div', 'die');
var f = el('div', 'face');
d.appendChild(f);
if (size) d.style.setProperty('--s', size + 'px');
if (idx == null) d.classList.add('idle'); else { f.style.setProperty('--c', C[idx].hex); d.title = C[idx].name; }
return d;
}
function faceOf(d) { return d.querySelector('.face') || d; }
function softInk(hex) {
var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
var mix = function (c) { return Math.round(c * 0.78 + 226 * 0.22).toString(16).padStart(2, '0'); };
return '#' + mix(r) + mix(g) + mix(b);
}
function layout(box, n) {
var w = box.clientWidth || 360, h = box.clientHeight || 220;
var s, gap;
if (n <= 6) {
gap = n === 1 ? 0 : Math.max(6, Math.round(Math.min(14, w * 0.025)));
s = Math.floor(Math.min((w - gap * (n - 1)) / n, h * 0.92, n === 1 ? 280 : 220));
box.classList.add('onerow');
} else {
var cols = Math.ceil(Math.sqrt(n * w / Math.max(1, h))), best = 0, bc = cols;
for (var c = Math.max(1, cols - 2); c <= cols + 2; c++) {
var rows = Math.ceil(n / c), g = 0.12;
var cand = Math.min(w / (c + (c - 1) * g), h / (rows + (rows - 1) * g));
if (cand > best) { best = cand; bc = c; }
}
s = Math.floor(Math.min(best, 120));
gap = Math.max(4, Math.round(s * 0.12));
box.classList.remove('onerow');
}
box.style.setProperty('--s', Math.max(18, s) + 'px');
box.style.setProperty('--gap', gap + 'px');
}
function renderDice(results, n, cls) {
var box = $('dice');
box.textContent = '';
layout(box, n);
for (var i = 0; i < n; i++) {
var d = dieEl(results ? results[i] : null);
if (cls) { d.classList.add(cls); d.style.animationDelay = Math.min(i * 25, 300) + 'ms'; }
box.appendChild(d);
}
}
function miniDice(results, cls) {
var s = el('span', cls || 'mini-group');
results.slice(0, 12).forEach(function (r) { var m = el('i', 'mini'); m.style.setProperty('--c', C[r].hex); s.appendChild(m); });
if (results.length > 12) s.appendChild(el('b', 'more', '+' + (results.length - 12)));
return s;
}
function names(results) { return results.map(function (r) { return C[r].name; }); }
function showResult(results) {
var r = $('result');
r.textContent = '';
r.classList.toggle('many', results.length > 1);
if (results.length === 1) {
r.textContent = C[results[0]].name.toUpperCase();
r.style.color = softInk(C[results[0]].hex);
return;
}
r.style.color = '';
if (results.length <= 4) {
results.forEach(function (x, i) {
if (i) r.appendChild(document.createTextNode(' · '));
var s = el('span', '', C[x].name.toUpperCase()); s.style.color = softInk(C[x].hex); r.appendChild(s);
});
} else {
var counts = [0, 0, 0, 0, 0, 0];
results.forEach(function (x) { counts[x]++; });
counts.forEach(function (c, i) {
if (!c) return;
if (r.childNodes.length) r.appendChild(document.createTextNode('  '));
var s = el('span', '', C[i].name.toUpperCase() + ' ' + c); s.style.color = softInk(C[i].hex); r.appendChild(s);
});
}
}
function describe(results) { return results.length <= 6 ? names(results).join(', ') : (function () {
var counts = [0, 0, 0, 0, 0, 0]; results.forEach(function (r) { counts[r]++; });
return counts.map(function (c, i) { return c ? C[i].name + ' ×' + c : null; }).filter(Boolean).join(', '); })(); }
function verifyLink(h) {
return location.origin + location.pathname + '?verify=' + h.round + '&seed=' + encodeURIComponent(h.seed) + '&dice=' + h.results.length;
}

// ---- drand BLS signature verification (vendor/bls.js, lazy-loaded) ----
var blsPromise = null;
function loadBLS() {
if (window.DrandBLS && window.DrandBLS.verifyBeacon) return Promise.resolve(window.DrandBLS);
if (blsPromise) return blsPromise;
blsPromise = new Promise(function (resolve, reject) {
var s = document.createElement('script');
s.src = 'vendor/bls.js?v=314d74e'; s.async = true;
s.onload = function () { if (window.DrandBLS && window.DrandBLS.verifyBeacon) resolve(window.DrandBLS); else { blsPromise = null; reject(new Error('verifier missing')); } };
s.onerror = function () { blsPromise = null; reject(new Error('verifier failed to load')); };
document.head.appendChild(s);
});
return blsPromise;
}
function scheduleBLS() {
var go = function () { loadBLS().catch(function () {}); };
if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 1500 }); else setTimeout(go, 200);
}
// Full check of a beacon for the round we asked for. Never throws. ok=false means INVALID.
async function checkBeacon(b, round) {
var hashOk = false;
try { hashOk = await F.randomnessMatches(b && b.signature, b && b.randomness); } catch (e) {}
try {
var B = await loadBLS();
var t0 = performance.now();
var r = B.verifyBeacon(b, round);
r.ms = performance.now() - t0;
if (!hashOk) { r.ok = false; r.reason = r.reason || 'randomness is not SHA-256 of the signature'; }
window.__lastBls = { round: round, ok: r.ok, ms: r.ms, reason: r.reason, checks: r.checks };
return r;
} catch (e) {
return { ok: false, reason: 'signature verifier could not be loaded', checks: {}, ms: 0 };
}
}
function sigBadge(h) {
var st = h.bls || 'pending';
var cls = st === 'ok' ? 'sigstat ok' : st === 'bad' ? 'sigstat bad' : 'sigstat pending';
var txt = st === 'ok' ? '\u2713 Signature verified' : st === 'bad' ? '\u2717 Invalid signature' : 'Checking signature\u2026';
var s = el('span', cls, txt);
s.setAttribute('role', 'status');
if (st === 'bad' && h.blsReason) s.title = h.blsReason;
if (st === 'ok') s.title = 'drand quicknet BLS signature verified against the pinned chain public key';
return s;
}
function isInvalid(h) { return !!h && h.mode === 'public' && h.bls === 'bad'; }
function markInvalidDice() {
var dice = $('dice').children;
for (var i = 0; i < dice.length; i++) { dice[i].classList.add('invalid'); dice[i].title = 'Invalid signature'; }
var r = $('result');
r.classList.remove('many'); r.style.color = '';
r.innerHTML = '<span class="invalid-result">INVALID</span><span class="invalid-why">drand signature did not verify</span>';
}
function markInvalidWheel() {
$('wheelBox').classList.add('invalid');
var r = $('result');
r.classList.remove('many'); r.style.color = '';
r.innerHTML = '<span class="invalid-result">INVALID</span><span class="invalid-why">drand signature did not verify</span>';
}
function refreshSig(h) {
save();
if (verifying) return;
if (game === 'wheel') {
if (wheelHistory[0] === h) {
showWheelDraw(h);
if (isInvalid(h)) markInvalidWheel();
}
renderWheelRecent(); renderWheelHistory();
} else {
if (history[0] === h) {
showDraw(h);
if (isInvalid(h)) markInvalidDice();
}
renderRecent(); renderHistory();
}
}
function verifyLater(h, b) {
checkBeacon(b, h.round).then(function (r) {
h.bls = r.ok ? 'ok' : 'bad';
h.blsReason = r.reason || '';
refreshSig(h);
});
}
function beaconFor(h) {
if (h.signature && h.randomness) return Promise.resolve({ round: h.round, signature: h.signature, randomness: h.randomness });
return drandGet(String(h.round));
}
function recheckHistory() {
history.concat(wheelHistory).forEach(function (h) {
if (!h || h.mode !== 'public' || h.bls === 'ok' || h.bls === 'bad') return;
h.bls = 'pending';
beaconFor(h).then(function (b) {
if (!b) throw new Error('missing');
h.signature = b.signature; h.randomness = b.randomness;
return checkBeacon(b, h.round);
}).then(function (r) { h.bls = r.ok ? 'ok' : 'bad'; h.blsReason = r.reason || ''; refreshSig(h); },
function () { h.bls = 'pending'; });
});
}

function rawLink(round) { return HOSTS[0] + CHAIN + '/public/' + round; }
function showDraw(h) {
var d = $('draw');
d.textContent = '';
if (!h) return;
if (h.mode === 'public') {
var a = el('a', 'drawnum' + (isInvalid(h) ? ' invalid' : ''), 'Draw #' + h.round);
a.href = verifyLink(h); a.title = 'Open the verification for this roll';
d.appendChild(a);
var c = el('button', 'copylink', 'Copy link'); c.type = 'button';
c.onclick = function () { copy(verifyLink(h), c, 'Copy link'); };
d.appendChild(c);
d.appendChild(sigBadge(h));
} else {
d.appendChild(el('span', 'drawnum priv', 'Private seed · nonce ' + h.nonce));
}
}
function renderRecent() {
var box = $('recent');
box.textContent = '';
if (!history.length) { box.appendChild(el('span', 'none', 'No rolls yet')); return; }
history.slice(0, 12).forEach(function (h) {
var chip = el(h.mode === 'public' ? 'a' : 'span', 'chip');
if (h.mode === 'public') { chip.href = verifyLink(h); chip.title = 'Draw #' + h.round + ' · seed ' + h.seed; }
else chip.title = 'Private seed · nonce ' + h.nonce;
chip.appendChild(miniDice(h.results));
if (isInvalid(h)) { chip.classList.add('invalid'); chip.appendChild(el('span', 'invtag', 'INVALID')); chip.title += ' · INVALID: drand signature did not verify'; }
box.appendChild(chip);
});
}
function renderHistory() {
var tb = $('history').tBodies[0];
tb.textContent = '';
if (!history.length) { tb.innerHTML = '<tr class="empty"><td>No rolls yet.</td></tr>'; return; }
history.forEach(function (h) {
var tr = el('tr');
var td1 = el('td'); td1.appendChild(miniDice(h.results)); td1.appendChild(el('span', 'hname', describe(h.results)));
var td2 = el('td', 'mono', h.mode === 'public' ? '#' + h.round + ' · ' + h.seed : 'private · nonce ' + h.nonce);
var td3 = el('td');
if (h.mode === 'public') td2.appendChild(sigBadge(h));
if (h.mode === 'public') { var a = el('a', 'ghost small-btn', 'Verify'); a.href = verifyLink(h); td3.appendChild(a); }
if (isInvalid(h)) td1.appendChild(el('span', 'invtag', 'INVALID'));
else { var b = el('button', 'ghost small-btn', 'Verify'); b.type = 'button'; b.onclick = function () { fillVerify(h); }; td3.appendChild(b); }
tr.appendChild(td1); tr.appendChild(td2); tr.appendChild(td3);
tb.appendChild(tr);
});
}
function copy(text, btn, label) {
var done = function () { btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = label; }, 1500); };
if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {});
else { var ta = el('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) {} ta.remove(); }
}
async function drandGet(path) {
var err;
for (var i = 0; i < HOSTS.length; i++) {
try {
var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 6000);
var res = await fetch(HOSTS[i] + CHAIN + '/public/' + path, { cache: 'no-store', signal: ctl.signal });
clearTimeout(t);
if (res.status === 404) return null;
if (res.ok) return await res.json();
err = new Error('HTTP ' + res.status);
} catch (e) { err = e; }
}
if (err) throw err;
return null;
}
async function nextRound() {
var latest = await drandGet('latest');
if (!latest || !latest.round) throw new Error('drand unavailable');
var byClock = Math.floor((Date.now() / 1000 - GENESIS) / PERIOD) + 1;
return Math.max(latest.round, byClock) + 1;
}
async function waitForRound(round) {
for (var tries = 0; tries < 60; tries++) {
try { var j = await drandGet(String(round)); if (j && j.round === round && j.randomness) return j; } catch (e) {}
await new Promise(function (r) { setTimeout(r, tries < 4 ? 400 : 700); });
}
throw new Error('drand timeout');
}
var animTimer = null;
function startAnim() {
stopAnim();
$('dice').classList.add('waiting');
}
function stopAnim() { if (animTimer) { clearInterval(animTimer); animTimer = null; } $('dice').classList.remove('waiting'); }
function setWaiting(on) {
$('roll').disabled = on;
$('roll').classList.toggle('waiting', on);
}
async function roll() {
if (game === 'wheel') return spin();
if (busy || verifying) return;
busy = true;
var n = clampCount($('count').value);
$('count').value = n; setCountWord(n);
var mode = state.mode === 'private' ? 'private' : 'public';
var seed = publicSeed();
$('publicSeed').value = seed;
renderDice(null, n);
startAnim();
$('draw').textContent = '';
var started = performance.now();
try {
var h;
if (mode === 'public') {
setWaiting(true);
$('result').style.color = '';
$('result').classList.remove('many');
$('result').innerHTML = '<span class="wait">Waiting for public draw…</span>';
var target = await nextRound();
$('draw').textContent = '';
$('draw').appendChild(el('span', 'drawnum pending', 'Draw #' + target));
var b = await waitForRound(target);
var results = await F.rollPublic(b.randomness, seed, n);
h = { mode: 'public', round: target, seed: seed, results: results, randomness: b.randomness, signature: b.signature, bls: 'pending', t: Date.now() };
} else {
var cs = ($('clientSeed').value || '').trim() || state.clientSeed;
if (cs !== state.clientSeed) { state.clientSeed = cs; state.nonce = 0; }
var nonce = state.nonce;
var res2 = await F.rollDice(state.serverSeed, state.clientSeed, nonce, n);
var left = 600 - (performance.now() - started);
if (left > 0) await new Promise(function (r) { setTimeout(r, left); });
h = { mode: 'private', nonce: nonce, results: res2, clientSeed: state.clientSeed, serverSeed: state.serverSeed, hash: state.hash, t: Date.now() };
state.nonce = nonce + 1;
}
stopAnim();
renderDice(null, n, 'land');
var landed = $('dice').children;
for (var li = 0; li < landed.length; li++) {
var delay = Math.min(li * 50, 250);
landed[li].style.setProperty('--delay', delay + 'ms');
(function (k, d, node) {
setTimeout(function () {
node.classList.remove('idle');
faceOf(node).style.setProperty('--c', C[h.results[k]].hex);
node.title = C[h.results[k]].name;
}, d + 150);
setTimeout(sndLand, d + 240);
})(li, delay, landed[li]);
}
showResult(h.results);
setTimeout(revealResult, 560);
showDraw(h);
history.unshift(h);
verifyLater(h, b);
if (history.length > 20) history.pop();
save();
renderRecent(); renderHistory(); showPrivate();
} catch (e) {
stopAnim();
renderDice(null, n);
$('draw').textContent = '';
$('result').style.color = '';
$('result').innerHTML = '<span class="wait">Could not reach the public draw. Try again.</span>';
}
setWaiting(false);
busy = false;
}
function showPrivate() {
$('hash').textContent = state.hash || '';
$('clientSeed').value = state.clientSeed || '';
$('nonce').textContent = state.nonce;
}
async function rotate() {
if (busy) return;
var old = { seed: state.serverSeed, hash: state.hash };
state.serverSeed = F.randomHex(32);
state.hash = await F.sha256Hex(state.serverSeed);
state.nonce = 0;
save(); showPrivate();
var h = await F.sha256Hex(old.seed);
$('revSeed').textContent = old.seed;
$('revHash').textContent = h;
$('revCommit').textContent = old.hash;
$('revOk').textContent = h === old.hash ? '✓ match' : '✗ mismatch';
$('revOk').className = h === old.hash ? 'ok' : 'bad';
$('revealed').hidden = false;
$('vSeed').value = old.seed; $('vHash').value = old.hash;
}
async function fillVerify(h) {
var active = h.serverSeed === state.serverSeed;
$('vSeed').value = active ? '' : h.serverSeed;
$('vSeed').placeholder = active ? 'Hidden until you rotate the seed' : '';
$('vClient').value = h.clientSeed; $('vNonce').value = h.nonce; $('vCount').value = h.results.length; $('vHash').value = h.hash;
var results = await F.rollDice(h.serverSeed, h.clientSeed, h.nonce, h.results.length);
var same = results.every(function (r, i) { return r === h.results[i]; }) && (await F.sha256Hex(h.serverSeed)) === h.hash;
var out = $('vOut'); out.textContent = '';
out.appendChild(el('p', same ? 'ok' : 'bad', (same ? '✓ Recomputed result matches: ' : '✗ Mismatch: ') + describe(h.results)));
if (active) out.appendChild(el('p', 'muted', 'The server seed stays hidden until you rotate it.'));
else await verify();
}
async function verify() {
var seed = $('vSeed').value.trim(), cs = $('vClient').value.trim();
var nonce = Math.max(0, parseInt($('vNonce').value, 10) || 0), n = clampCount($('vCount').value);
var exp = $('vHash').value.trim().toLowerCase(), out = $('vOut');
if (!seed) { out.textContent = 'Enter a server seed.'; return; }
var hash = await F.sha256Hex(seed), results = await F.rollDice(seed, cs, nonce, n);
out.textContent = '';
var p = el('p'); p.appendChild(document.createTextNode('SHA-256 of server seed: ')); p.appendChild(el('code', 'mono', hash));
if (exp) p.appendChild(el('span', hash === exp ? 'ok' : 'bad', hash === exp ? ' ✓ matches' : ' ✗ does NOT match'));
out.appendChild(p);
var box = el('div', 'dice small'); results.forEach(function (r) { box.appendChild(dieEl(r, 40)); }); out.appendChild(box);
out.appendChild(el('p', '', 'Nonce ' + nonce + ': ' + describe(results)));
}
function setMode(mode) {
state.mode = mode === 'private' ? 'private' : 'public';
save();
document.querySelectorAll('input[name=mode]').forEach(function (r) { r.checked = r.value === state.mode; });
$('pubInfo').hidden = state.mode !== 'public';
$('privInfo').hidden = state.mode !== 'private';
$('privVerify').hidden = state.mode !== 'private';
var adv = $('advancedMode'); if (adv && state.mode === 'private') adv.open = true;
$('publicSeed').closest('.seedrow').classList.toggle('dim', state.mode === 'private');
}
async function showVerify(round, seed, n) {
verifying = true;
$('actions').hidden = true; $('dice').hidden = true; $('result').hidden = true; $('draw').hidden = true;
var v = $('verifyView'); v.hidden = false;
var body = $('vvBody'); body.textContent = '';
body.appendChild(el('p', 'vtitle', 'Checking draw #' + round + '…'));
try {
var b = await drandGet(String(round));
body.textContent = '';
if (!b) { body.appendChild(el('p', 'vtitle bad', 'Draw #' + round + ' is not published yet.')); return; }
var results = await F.rollPublic(b.randomness, seed, n);
body.appendChild(el('p', 'veyebrow', 'Draw #' + round + ' · seed “' + seed + '” · ' + n + (n === 1 ? ' die' : ' dice')));
var box = el('div', 'dice vdice'); body.appendChild(box);
layout(box, n);
results.forEach(function (r, i) { var d = dieEl(r); d.classList.add('land'); d.style.animationDelay = Math.min(i * 25, 300) + 'ms'; box.appendChild(d); });
requestAnimationFrame(function () { layout(box, n); });
var res = el('p', 'result'); body.appendChild(res);
var saved = $('result'); saved.id = 'resultSaved'; res.id = 'result'; showResult(results); res.id = 'resultSaved'; saved.id = 'result';
var st = el('p', 'vstatus sigstat pending', 'Checking signature…');
body.appendChild(st);
finishVerify(st, b, round, function () {
box.querySelectorAll('.die').forEach(function (d) { d.classList.add('invalid'); });
res.classList.remove('many'); res.style.color = '';
res.innerHTML = '<span class="invalid-result">INVALID</span><span class="invalid-why">drand signature did not verify</span>';
});
var links = el('p', 'vlinks');
var raw = el('a', '', 'Raw drand data'); raw.href = rawLink(round); raw.rel = 'noopener'; raw.target = '_blank';
var alt = el('a', '', 'mirror'); alt.href = HOSTS[1] + CHAIN + '/public/' + round; alt.rel = 'noopener'; alt.target = '_blank';
links.appendChild(raw); links.appendChild(document.createTextNode(' · ')); links.appendChild(alt);
body.appendChild(links);
body.appendChild(el('p', 'vrand mono', 'randomness ' + b.randomness));
layout(box, n);
} catch (e) {
body.textContent = '';
body.appendChild(el('p', 'vtitle bad', 'Could not reach drand. Try again.'));
}
}
function finishVerify(st, b, round, onInvalid) {
checkBeacon(b, round).then(function (r) {
if (r.ok) {
st.className = 'vstatus sigstat ok';
st.textContent = '✓ Signature verified';
st.title = 'BLS signature checked against the pinned drand quicknet public key; randomness = SHA-256(signature); round and timing match.';
} else {
st.className = 'vstatus sigstat bad';
st.textContent = '✗ Invalid signature' + (r.reason ? ' — ' + r.reason : '');
onInvalid();
}
});
}
function leaveVerify() {
verifying = false;
$('verifyView').hidden = true;
$('actions').hidden = false; $('result').hidden = false; $('draw').hidden = false;
history2url();
verifying = false;
setGame(game);
}
function history2url() { try { history2replace(); } catch (e) {} }
function history2replace() { window.history.replaceState(null, '', location.pathname); }
function openFair() { var d = $('fair'); if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
function closeFair() { var d = $('fair'); if (d.close) d.close(); else d.removeAttribute('open'); }

// ======================= Wheel =======================
var PALETTE = ['#ef3b3b', '#ff8a1f', '#ffd21f', '#2fc25b', '#2f8cff', '#a64dff', '#ff5fa2', '#19c2c2', '#8b95a7', '#f1f4fa'];
var DEFAULT_WHEEL = [['2x', '#ef3b3b', 1], ['Nothing', '#2f3a52', 1], ['2 pets', '#2fc25b', 1], ['3x', '#ff8a1f', 1], ['1 pet', '#2f8cff', 1], ['5x', '#a64dff', 1]];
var wheel = null, game = 'dice', wheelRot = 0, wheelHistory = Array.isArray(state.wheelHistory) ? state.wheelHistory : [];
function normSlices(list) {
var out = [];
(Array.isArray(list) ? list : []).slice(0, 40).forEach(function (s) {
if (!Array.isArray(s)) return;
var name = String(s[0] == null ? '' : s[0]).slice(0, 24);
var color = /^#[0-9a-f]{6}$/i.test(s[1]) ? String(s[1]).toLowerCase() : '#8b95a7';
var w = Math.max(1, Math.min(1000, Math.round(Number(s[2]) || 1)));
out.push([name, color, w]);
});
return out.length >= 2 ? out : null;
}
function b64enc(str) {
var b = new TextEncoder().encode(str), s = '';
for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64dec(code) {
var s = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
var b = new Uint8Array(s.length);
for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
return new TextDecoder().decode(b);
}
function encodeWheel(slices) { return b64enc(F.canonicalWheel(objs(slices))); }
function decodeWheel(code) { try { return normSlices(JSON.parse(b64dec(code))); } catch (e) { return null; } }
function objs(slices) { return slices.map(function (s) { return { name: s[0], color: s[1], weight: s[2] }; }); }
function svgEl(tag, attrs) { var e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
function pt(r, deg) { var a = deg * Math.PI / 180; return [r * Math.sin(a), -r * Math.cos(a)]; }
function resultInk(hex) {
var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
if (0.299 * r + 0.587 * g + 0.114 * b >= 90) return hex;
var mix = function (c) { return Math.round(c + (255 - c) * 0.62).toString(16).padStart(2, '0'); };
return '#' + mix(r) + mix(g) + mix(b);
}
function textColor(hex) {
var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
return (0.299 * r + 0.587 * g + 0.114 * b) > 160 ? '#11151d' : '#ffffff';
}
function drawWheel(slices, svg) {
svg = svg || $('wheel');
sizeWheelBox(svg.parentElement);
svg.textContent = '';
var rotor = svgEl('g', { 'class': 'wheelrot' });
svg.appendChild(rotor);
var total = slices.reduce(function (a, s) { return a + s[2]; }, 0), start = 0;
rotor.appendChild(svgEl('circle', { r: 106, fill: '#0d1119', stroke: '#2c364a', 'stroke-width': 3 }));
slices.forEach(function (s) {
var span = 360 * s[2] / total, end = start + span;
var p1 = pt(100, start), p2 = pt(100, end);
var d = slices.length === 1 || span >= 359.99 ? 'M0,-100A100,100 0 1 1 0,100A100,100 0 1 1 0,-100Z'
: 'M0,0L' + p1[0].toFixed(3) + ',' + p1[1].toFixed(3) + 'A100,100 0 ' + (span > 180 ? 1 : 0) + ',1 ' + p2[0].toFixed(3) + ',' + p2[1].toFixed(3) + 'Z';
rotor.appendChild(svgEl('path', { d: d, fill: s[1], stroke: '#0d1119', 'stroke-width': slices.length > 1 ? 1.2 : 0 }));
if (span >= 8 || slices.length <= 2) {
var mid = start + span / 2;
var size = Math.min(13, Math.max(6.5, span * 0.42), 150 / Math.max(3, s[0].length) * 1.1);
var t = svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: textColor(s[1]), 'font-size': size.toFixed(1), 'font-weight': 800, 'font-family': 'system-ui,-apple-system,Segoe UI,Roboto,sans-serif' });
var flip = mid > 180;
t.setAttribute('transform', 'rotate(' + mid.toFixed(2) + ') translate(0,-60)' + (flip ? ' rotate(180)' : ''));
var label = s[0] || '—';
if (label.length > 14) label = label.slice(0, 13) + '…';
t.textContent = label;
rotor.appendChild(t);
}
start = end;
});
svg.appendChild(svgEl('circle', { r: 13, fill: '#0d1119', stroke: '#2c364a', 'stroke-width': 3 }));
svg.appendChild(svgEl('circle', { r: 5, fill: '#f1f4fa' }));
}
function sizeWheelBox(box) {
box = box || $('wheelBox');
var svg = box.querySelector('svg'); if (!svg) return;
var cs = getComputedStyle(box);
var w = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
var h = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
var s = Math.floor(Math.max(48, Math.min(w, h, 520)));
svg.style.width = s + 'px'; svg.style.height = s + 'px';
var ptr = box.querySelector('.pointer');
if (ptr) ptr.style.top = ((box.clientHeight + parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) / 2 - s / 2 - 20) + 'px';
}
function setWheelRot(deg) { wheelRot = deg; var g = $('wheel').querySelector('.wheelrot'); if (g) g.style.transform = 'rotate(' + deg + 'deg)'; }
function sliceCenter(slices, idx) {
var total = slices.reduce(function (a, s) { return a + s[2]; }, 0), start = 0;
for (var i = 0; i < idx; i++) start += 360 * slices[i][2] / total;
return start + 180 * slices[idx][2] / total;
}
// Land with the winning slice under the top pointer, after several full turns.
var tickSlices = null, lastTickIdx = null, tickRAF = 0;
function wheelAngleNow() {
var g = $('wheel').querySelector('.wheelrot'); var t = g ? getComputedStyle(g).transform : 'none';
if (!t || t === 'none') return wheelRot;
var m = t.match(/matrix\(([^)]+)\)/);
if (!m) return wheelRot;
var p = m[1].split(',').map(Number);
return Math.atan2(p[1], p[0]) * 180 / Math.PI;
}
function sliceAtPointer(slices, rot) {
var a = ((-rot % 360) + 360) % 360;
var total = slices.reduce(function (s, x) { return s + x[2]; }, 0), start = 0;
for (var i = 0; i < slices.length; i++) {
start += 360 * slices[i][2] / total;
if (a < start) return i;
}
return slices.length - 1;
}
function wheelTickCheck() {
if (!tickSlices) return;
var idx = sliceAtPointer(tickSlices, wheelAngleNow());
if (lastTickIdx !== null && idx !== lastTickIdx) sndWheelTick();
lastTickIdx = idx;
}
function watchWheelTicks() {
cancelAnimationFrame(tickRAF);
var step = function () { wheelTickCheck(); tickRAF = requestAnimationFrame(step); };
tickRAF = requestAnimationFrame(step);
}
function stopWheelTicks() { cancelAnimationFrame(tickRAF); tickRAF = 0; }
function landWheel(slices, idx) {
return new Promise(function (res) {
var target = (360 - sliceCenter(slices, idx)) % 360;
var cur = ((wheelRot % 360) + 360) % 360;
var delta = (target - cur + 360) % 360;
var end = wheelRot + 360 * 4 + delta;
var svg = $('wheel');
tickSlices = slices;
var g = svg.querySelector('.wheelrot'); if (g) g.style.transition = 'transform 3.4s cubic-bezier(.15,.72,.12,1)';
requestAnimationFrame(function () { setWheelRot(end); });
watchWheelTicks();
setTimeout(function () { stopWheelTicks(); var g2 = svg.querySelector('.wheelrot'); if (g2) g2.style.transition = ''; setWheelRot(((end % 360) + 360) % 360); sndDing(); res(); }, 3500);
});
}
var spinTimer = null, spinVel = 0;
function startWheelSpin() {
stopWheelSpin();
tickSlices = wheel; lastTickIdx = null;
var last = performance.now();
spinVel = 0;
var step = function (now) {
var dt = Math.min(0.05, (now - last) / 1000); last = now;
spinVel = Math.min(420, spinVel + 700 * dt);
setWheelRot(wheelRot + spinVel * dt);
wheelTickCheck();
spinTimer = requestAnimationFrame(step);
};
spinTimer = requestAnimationFrame(step);
}
function stopWheelSpin() { if (spinTimer) { cancelAnimationFrame(spinTimer); spinTimer = null; } }
function wheelLink(h) {
return location.origin + location.pathname + '?verify=' + h.round + '&seed=' + encodeURIComponent(h.seed) + '&w=' + encodeWheel(h.slices);
}
function shareLink() { return location.origin + location.pathname + '?wheel=' + encodeWheel(wheel); }
function showWheelResult(slices, idx) {
var r = $('result');
r.classList.remove('many');
r.textContent = (slices[idx][0] || '—').toUpperCase();
r.style.color = resultInk(slices[idx][1]);
}
function showWheelDraw(h) {
var d = $('draw');
d.textContent = '';
if (!h) return;
if (h.mode === 'public') {
var a = el('a', 'drawnum' + (isInvalid(h) ? ' invalid' : ''), 'Draw #' + h.round);
a.href = wheelLink(h); a.title = 'Open the verification for this spin';
d.appendChild(a);
var c = el('button', 'copylink', 'Copy link'); c.type = 'button';
c.onclick = function () { copy(wheelLink(h), c, 'Copy link'); };
d.appendChild(c);
d.appendChild(sigBadge(h));
} else d.appendChild(el('span', 'drawnum priv', 'Private seed · nonce ' + h.nonce));
}
function renderWheelRecent() {
var box = $('recent');
box.textContent = '';
if (!wheelHistory.length) { box.appendChild(el('span', 'none', 'No spins yet')); return; }
wheelHistory.slice(0, 12).forEach(function (h) {
var chip = el(h.mode === 'public' ? 'a' : 'span', 'chip wchip');
if (h.mode === 'public') chip.href = wheelLink(h);
var m = el('i', 'mini'); m.style.setProperty('--c', h.slices[h.winner][1]); chip.appendChild(m);
chip.appendChild(el('span', 'wlabel', isInvalid(h) ? 'INVALID' : (h.slices[h.winner][0] || '—')));
if (isInvalid(h)) { chip.classList.add('invalid'); chip.title += ' · INVALID: drand signature did not verify'; }
chip.title = (h.mode === 'public' ? 'Draw #' + h.round + ' · seed ' + h.seed : 'Private seed · nonce ' + h.nonce);
box.appendChild(chip);
});
}
function renderWheelHistory() {
var tb = $('history').tBodies[0];
tb.textContent = '';
if (!wheelHistory.length) { tb.innerHTML = '<tr class="empty"><td>No spins yet.</td></tr>'; return; }
wheelHistory.forEach(function (h) {
var tr = el('tr');
var td1 = el('td'); var m = el('i', 'mini'); m.style.setProperty('--c', h.slices[h.winner][1]); td1.appendChild(m); td1.appendChild(el('span', 'hname', h.slices[h.winner][0]));
var td2 = el('td', 'mono', h.mode === 'public' ? '#' + h.round + ' · ' + h.seed : 'private · nonce ' + h.nonce);
var td3 = el('td');
if (h.mode === 'public') td2.appendChild(sigBadge(h));
if (h.mode === 'public') { var a = el('a', 'ghost small-btn', 'Verify'); a.href = wheelLink(h); td3.appendChild(a); }
if (isInvalid(h)) td1.appendChild(el('span', 'invtag', 'INVALID'));
tr.appendChild(td1); tr.appendChild(td2); tr.appendChild(td3);
tb.appendChild(tr);
});
}
async function spin() {
if (busy || verifying) return;
busy = true;
var slices = wheel.map(function (s) { return s.slice(); });
var mode = state.mode === 'private' ? 'private' : 'public';
var seed = publicSeed();
$('publicSeed').value = seed;
$('draw').textContent = '';
$('result').style.color = '';
$('roll').disabled = true;
startWheelSpin();
$('wheelBox').classList.remove('invalid');
try {
var h, win;
if (mode === 'public') {
$('result').innerHTML = '<span class="wait">Waiting for public draw…</span>';
var target = await nextRound();
$('draw').textContent = '';
$('draw').appendChild(el('span', 'drawnum pending', 'Draw #' + target));
var b = await waitForRound(target);
win = await F.spinWheel(b.randomness, seed, objs(slices));
h = { mode: 'public', round: target, seed: seed, slices: slices, winner: win.index, randomness: b.randomness, signature: b.signature, bls: 'pending', t: Date.now() };
} else {
var nonce = state.nonce;
win = await F.spinWheelPrivate(state.serverSeed, state.clientSeed, nonce, objs(slices));
h = { mode: 'private', nonce: nonce, slices: slices, winner: win.index, clientSeed: state.clientSeed, serverSeed: state.serverSeed, hash: state.hash, t: Date.now() };
state.nonce = nonce + 1;
}
stopWheelSpin();
$('result').textContent = '';
await landWheel(slices, win.index);
showWheelResult(slices, win.index);
revealResult();
tickSlices = null;
showWheelDraw(h);
wheelHistory.unshift(h);
verifyLater(h, b);
if (wheelHistory.length > 20) wheelHistory.pop();
state.wheelHistory = wheelHistory;
save();
renderWheelRecent(); renderWheelHistory(); showPrivate();
} catch (e) {
stopWheelSpin();
$('draw').textContent = '';
$('result').innerHTML = '<span class="wait">Could not reach the public draw. Try again.</span>';
}
$('roll').disabled = false;
busy = false;
}
function setGame(g, skipUrl) {
if (busy) return;
if (verifying) leaveVerify();
game = g === 'wheel' ? 'wheel' : 'dice';
state.game = game; save();
var w = game === 'wheel';
$('tabDice').setAttribute('aria-selected', String(!w)); $('tabWheel').setAttribute('aria-selected', String(w));
$('tabDice').classList.toggle('on', !w); $('tabWheel').classList.toggle('on', w);
$('wheelBox').hidden = !w; $('dice').hidden = w;
$('wheelBox').classList.remove('invalid');
$('wheelTools').hidden = !w;
$('stepper').hidden = w;
$('roll').textContent = w ? 'Spin' : 'Roll';
$('draw').textContent = '';
$('result').style.color = '';
$('result').classList.remove('many');
if (w) { drawWheel(wheel); $('result').textContent = 'Press Spin'; renderWheelRecent(); renderWheelHistory(); }
else { renderDice(null, clampCount($('count').value)); $('result').textContent = 'Press Roll'; renderRecent(); renderHistory(); }
}
// ---- editor ----
function saveWheel() { state.wheel = wheel; save(); drawWheel(wheel); }
function renderEditor() {
var box = $('sliceList');
box.textContent = '';
wheel.forEach(function (s, i) {
var row = el('div', 'srow');
var col = el('input', 'scolor'); col.type = 'color'; col.value = s[1]; col.setAttribute('aria-label', 'Slice color');
col.oninput = function () { s[1] = col.value.toLowerCase(); saveWheel(); };
var name = el('input', 'sname'); name.value = s[0]; name.maxLength = 24; name.placeholder = 'Name'; name.setAttribute('aria-label', 'Slice name');
name.oninput = function () { s[0] = name.value; saveWheel(); };
var wt = el('input', 'sweight'); wt.type = 'number'; wt.min = 1; wt.max = 1000; wt.value = s[2]; wt.inputMode = 'numeric'; wt.setAttribute('aria-label', 'Weight');
wt.onchange = function () { s[2] = Math.max(1, Math.min(1000, Math.round(Number(wt.value) || 1))); wt.value = s[2]; saveWheel(); };
var up = el('button', 'ib', '↑'); up.type = 'button'; up.setAttribute('aria-label', 'Move up'); up.disabled = i === 0;
up.onclick = function () { wheel.splice(i - 1, 0, wheel.splice(i, 1)[0]); saveWheel(); renderEditor(); };
var dn = el('button', 'ib', '↓'); dn.type = 'button'; dn.setAttribute('aria-label', 'Move down'); dn.disabled = i === wheel.length - 1;
dn.onclick = function () { wheel.splice(i + 1, 0, wheel.splice(i, 1)[0]); saveWheel(); renderEditor(); };
var rm = el('button', 'ib rm', '✕'); rm.type = 'button'; rm.setAttribute('aria-label', 'Remove slice'); rm.disabled = wheel.length <= 2;
rm.onclick = function () { wheel.splice(i, 1); saveWheel(); renderEditor(); };
var pal = el('div', 'palette');
PALETTE.forEach(function (c) { var b = el('button', 'sw'); b.type = 'button'; b.style.background = c; b.setAttribute('aria-label', 'Color ' + c); b.onclick = function () { s[1] = c; col.value = c; saveWheel(); }; pal.appendChild(b); });
var left = el('div', 'sleft'); left.appendChild(col); left.appendChild(name);
var btns = el('div', 'sbtns'); btns.appendChild(up); btns.appendChild(dn); btns.appendChild(rm);
row.appendChild(left); row.appendChild(wt); row.appendChild(btns); row.appendChild(pal);
box.appendChild(row);
});
}
function openEditor() { if (busy) return; renderEditor(); $('shareOut').hidden = true; var d = $('editor'); if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
function closeEditor() { var d = $('editor'); if (d.close) d.close(); else d.removeAttribute('open'); }
function shareWheel(btn) {
var link = shareLink();
copy(link, btn, 'Share wheel');
var o = $('shareOut'); o.hidden = false; o.textContent = link;
}
async function showWheelVerify(round, seed, slices) {
verifying = true;
setGame('wheel');
verifying = true;
$('actions').hidden = true; $('wheelBox').hidden = true; $('result').hidden = true; $('draw').hidden = true;
var v = $('verifyView'); v.hidden = false;
var body = $('vvBody'); body.textContent = '';
body.appendChild(el('p', 'vtitle', 'Checking draw #' + round + '…'));
try {
var b = await drandGet(String(round));
body.textContent = '';
if (!b) { body.appendChild(el('p', 'vtitle bad', 'Draw #' + round + ' is not published yet.')); return; }
var win = await F.spinWheel(b.randomness, seed, objs(slices));
body.appendChild(el('p', 'veyebrow', 'Draw #' + round + ' · seed “' + seed + '” · wheel ' + win.hash.slice(0, 8)));
var box = el('div', 'wheelbox vwheel');
box.appendChild(el('div', 'pointer'));
var svg = svgEl('svg', { viewBox: '-110 -110 220 220' }); svg.classList.add('wheel');
box.appendChild(svg);
body.appendChild(box);
drawWheel(slices, svg);
svg.style.transform = 'rotate(' + (((360 - sliceCenter(slices, win.index)) % 360)) + 'deg)';
var res = el('p', 'result', (slices[win.index][0] || '—').toUpperCase()); res.style.color = resultInk(slices[win.index][1]);
body.appendChild(res);
var wst = el('p', 'vstatus sigstat pending', 'Checking signature…');
body.appendChild(wst);
finishVerify(wst, b, round, function () {
box.classList.add('invalid');
res.style.color = '';
res.innerHTML = '<span class="invalid-result">INVALID</span><span class="invalid-why">drand signature did not verify</span>';
});
var links = el('p', 'vlinks');
var raw = el('a', '', 'Raw drand data'); raw.href = rawLink(round); raw.rel = 'noopener'; raw.target = '_blank';
var alt = el('a', '', 'mirror'); alt.href = HOSTS[1] + CHAIN + '/public/' + round; alt.rel = 'noopener'; alt.target = '_blank';
links.appendChild(raw); links.appendChild(document.createTextNode(' · ')); links.appendChild(alt);
body.appendChild(links);

} catch (e) {
body.textContent = '';
body.appendChild(el('p', 'vtitle bad', 'Could not reach drand. Try again.'));
}
}
async function init() {
if (!state.serverSeed || !state.hash) { state.serverSeed = F.randomHex(32); state.hash = await F.sha256Hex(state.serverSeed); state.nonce = 0; }
if (!state.clientSeed) state.clientSeed = F.randomHex(8);
if (typeof state.nonce !== 'number') state.nonce = 0;
if (typeof state.publicSeed === 'string') $('publicSeed').value = state.publicSeed;
if (state.count) $('count').value = clampCount(state.count);
setCountWord(clampCount($('count').value));
save(); showPrivate(); setMode(state.mode);
renderDice(null, clampCount($('count').value));
renderRecent(); renderHistory();
wheel = normSlices(state.wheel) || DEFAULT_WHEEL.map(function (s) { return s.slice(); });
var q = new URLSearchParams(location.search);
if (q.has('wheel')) { var sw = decodeWheel(q.get('wheel')); if (sw) { wheel = sw; state.wheel = wheel; } }
if (q.has('w') || q.has('wheel') || state.game === 'wheel') game = 'wheel';
setGame(game);
scheduleBLS();
recheckHistory();
$('tabDice').onclick = function () { if (!busy) setGame('dice'); };
$('tabWheel').onclick = function () { if (!busy) setGame('wheel'); };
$('editWheel').onclick = openEditor;
$('closeEditor').onclick = closeEditor;
$('editor').addEventListener('click', function (e) { if (e.target === $('editor')) closeEditor(); });
$('shareWheel').onclick = function () { shareWheel($('shareWheel')); };
$('shareWheel2').onclick = function () { shareWheel($('shareWheel2')); };
$('addSlice').onclick = function () { if (wheel.length >= 40) return; wheel.push(['New', PALETTE[wheel.length % PALETTE.length], 1]); saveWheel(); renderEditor(); };
$('resetWheel').onclick = function () { wheel = DEFAULT_WHEEL.map(function (s) { return s.slice(); }); saveWheel(); renderEditor(); };
if (q.has('verify') && q.has('w')) {
var wr = parseInt(q.get('verify'), 10), ws = (q.get('seed') || 'petluck').slice(0, 64), wl = decodeWheel(q.get('w'));
if (wr > 0 && wl) { wheel = wl; showWheelVerify(wr, ws, wl); }
} else
if (q.has('verify')) {
var round = parseInt(q.get('verify'), 10);
var seed = (q.get('seed') || 'petluck').slice(0, 64);
var n = clampCount(q.get('dice') || 1);
if (round > 0) showVerify(round, seed, n);
}
$('roll').onclick = function () { audio(); roll(); };
paintStreamer();
$('streamerBtn').onclick = function (e) {
e.stopPropagation();
if (!streamerOn) { setStreamer(true); $('streamerPop').hidden = false; return; }
if ($('streamerPop').hidden) { $('streamerPop').hidden = false; return; }
setStreamer(false);
$('streamerPop').hidden = true;
};
$('showResult').onchange = function () {
showResultClear = $('showResult').checked;
try { localStorage.setItem(SHOW_KEY, showResultClear ? '1' : '0'); } catch (e) {}
if (!showResultClear) document.documentElement.classList.remove('reveal');
};
document.addEventListener('click', function (e) {
var pop = $('streamerPop');
if (pop.hidden) return;
if (pop.contains(e.target) || $('streamerBtn').contains(e.target)) return;
pop.hidden = true;
});
paintMute();
$('mute').onclick = function () {
muted = !muted;
try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) {}
paintMute();
if (!muted) audio();
};
$('rotate').onclick = rotate;
$('verify').onclick = verify;
$('openFair').onclick = openFair;
$('closeFair').onclick = closeFair;
$('fair').addEventListener('click', function (e) { if (e.target === $('fair')) closeFair(); });
$('vvBack').onclick = leaveVerify;
$('newClient').onclick = function () { state.clientSeed = F.randomHex(8); state.nonce = 0; save(); showPrivate(); };
$('clientSeed').onchange = function () {
var cs = $('clientSeed').value.trim() || F.randomHex(8);
if (cs !== state.clientSeed) { state.clientSeed = cs; state.nonce = 0; save(); }
showPrivate();
};
document.querySelectorAll('input[name=mode]').forEach(function (r) { r.onchange = function () { if (!busy) setMode(r.value); }; });
$('publicSeed').onchange = function () { $('publicSeed').value = publicSeed(); state.publicSeed = publicSeed(); save(); };
document.querySelectorAll('.stepper button').forEach(function (b) {
b.onclick = function () {
var n = clampCount(clampCount($('count').value) + parseInt(b.dataset.step, 10));
$('count').value = n; setCountWord(n); state.count = n; save();
if (!busy && !verifying) renderDice(null, n);
};
});
$('count').onchange = function () { var n = clampCount($('count').value); $('count').value = n; setCountWord(n); state.count = n; save(); if (!busy && !verifying) renderDice(null, n); };
$('checkForm').onsubmit = function (e) {
e.preventDefault();
var round = parseInt($('checkRound').value, 10);
if (!(round > 0) || busy) return;
if (game === 'wheel') showWheelVerify(round, publicSeed(), wheel); else showVerify(round, publicSeed(), clampCount($('count').value));
};
function relayout() {
if (!verifying && !busy) { var n = $('dice').children.length; layout($('dice'), n || 1); }
var vb = document.querySelector('.vdice'); if (vb) layout(vb, vb.children.length || 1);
document.querySelectorAll('.wheelbox').forEach(function (b) { if (!b.hidden) sizeWheelBox(b); });
}
window.addEventListener('resize', relayout);
if (window.ResizeObserver) {
var ro = new ResizeObserver(function () { relayout(); });
ro.observe($('dice'));
ro.observe($('wheelBox'));
ro.observe(document.documentElement);
}
document.addEventListener('keydown', function (e) {
var isRollKey = e.code === 'Space' || e.key === ' ' || e.key === 'r' || e.key === 'R';
var isStreamKey = e.key === 's' || e.key === 'S';
if (!isRollKey && !isStreamKey) return;
var t = e.target;
if ($('fair').open) return;
if ($('editor').open) return;
if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
if (isStreamKey) {
e.preventDefault();
setStreamer(!streamerOn);
return;
}
if (t && t.tagName === 'A') return;
e.preventDefault();
if (verifying) leaveVerify();
roll();
});
}
fetch('https://api.github.com/repos/fairdice-live/fairdice-live.github.io/commits/main', { headers: { Accept: 'application/vnd.github.sha' } })
.then(function (r) { return r.ok ? r.text() : ''; })
.then(function (sha) {
sha = (sha || '').trim();
if (!/^[0-9a-f]{40}$/.test(sha)) return;
var a = $('commit'); a.textContent = sha.slice(0, 7); a.title = sha;
a.href = 'https://github.com/fairdice-live/fairdice-live.github.io/commit/' + sha;
}).catch(function () {});
$('copySnippet').onclick = function () { copy($('snippet').textContent, $('copySnippet'), 'Copy'); };
init();
})();
