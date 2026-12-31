(function (root) {
'use strict';
var COLORS = [
{ name: 'Red', hex: '#ef3b3b' },
{ name: 'Orange', hex: '#ff8a1f' },
{ name: 'Yellow', hex: '#ffd21f' },
{ name: 'Green', hex: '#2fc25b' },
{ name: 'Blue', hex: '#2f8cff' },
{ name: 'Purple', hex: '#a64dff' }
];
var subtle = (root.crypto && root.crypto.subtle) || null;
var enc = new TextEncoder();
function toHex(buf) {
var b = new Uint8Array(buf), s = '';
for (var i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, '0');
return s;
}
function fromHex(hex) {
var a = new Uint8Array(hex.length / 2);
for (var i = 0; i < a.length; i++) a[i] = parseInt(hex.substr(i * 2, 2), 16);
return a;
}
function randomHex(bytes) {
var a = new Uint8Array(bytes);
root.crypto.getRandomValues(a);
return toHex(a);
}
async function sha256Hex(str) {
return toHex(await subtle.digest('SHA-256', enc.encode(str)));
}
async function randomnessMatches(signatureHex, randomnessHex) {
if (!/^[0-9a-f]+$/i.test(signatureHex || '')) return false;
return toHex(await subtle.digest('SHA-256', fromHex(signatureHex))) === String(randomnessHex).toLowerCase();
}
async function hmac(keyStr, msg) {
var key = await subtle.importKey('raw', enc.encode(keyStr), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
return new Uint8Array(await subtle.sign('HMAC', key, enc.encode(msg)));
}
async function unbiasedIndex(keyStr, msg, n) {
var limit = Math.floor(4294967296 / n) * n;
for (var block = 0; ; block++) {
var bytes = await hmac(keyStr, block === 0 ? msg : msg + ':' + block);
for (var i = 0; i + 4 <= bytes.length; i += 4) {
var v = ((bytes[i] << 24) >>> 0) + (bytes[i + 1] << 16) + (bytes[i + 2] << 8) + bytes[i + 3];
if (v < limit) return v % n;
}
}
}
function dieMessage(clientSeed, nonce, dieIndex) {
return clientSeed + ':' + nonce + ':' + dieIndex;
}
async function rollDice(serverSeed, clientSeed, nonce, count) {
var out = [];
for (var i = 0; i < count; i++) out.push(await unbiasedIndex(serverSeed, dieMessage(clientSeed, nonce, i), COLORS.length));
return out;
}
async function rollPublic(randomness, publicSeed, count) {
var out = [];
for (var i = 0; i < count; i++) out.push(await unbiasedIndex(randomness, publicSeed + ':' + i, COLORS.length));
return out;
}
function wheelWeight(s) { return Math.max(1, Math.round(Number(s.weight) || 1)); }
function canonicalWheel(slices) {
return JSON.stringify(slices.map(function (s) { return [String(s.name), String(s.color).toLowerCase(), wheelWeight(s)]; }));
}
async function wheelConfigHash(slices) { return sha256Hex(canonicalWheel(slices)); }
async function pickWheel(key, msg, slices) {
var hash = await wheelConfigHash(slices);
var total = slices.reduce(function (a, s) { return a + wheelWeight(s); }, 0);
var pick = await unbiasedIndex(key, msg + hash, total);
var acc = 0;
for (var i = 0; i < slices.length; i++) { acc += wheelWeight(slices[i]); if (pick < acc) return { index: i, pick: pick, total: total, hash: hash }; }
return { index: slices.length - 1, pick: pick, total: total, hash: hash };
}
// Public draw: HMAC-SHA256(drand randomness, publicSeed + ':wheel:' + configHash)
function spinWheel(randomness, publicSeed, slices) { return pickWheel(randomness, publicSeed + ':wheel:', slices); }
// Private seed: HMAC-SHA256(serverSeed, clientSeed + ':' + nonce + ':wheel:' + configHash)
function spinWheelPrivate(serverSeed, clientSeed, nonce, slices) { return pickWheel(serverSeed, clientSeed + ':' + nonce + ':wheel:', slices); }
var api = { canonicalWheel: canonicalWheel, wheelConfigHash: wheelConfigHash, spinWheel: spinWheel, spinWheelPrivate: spinWheelPrivate, COLORS: COLORS, toHex: toHex, randomHex: randomHex, sha256Hex: sha256Hex, randomnessMatches: randomnessMatches,
hmac: hmac, unbiasedIndex: unbiasedIndex, dieMessage: dieMessage, rollDice: rollDice, rollPublic: rollPublic };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.FairDice = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
