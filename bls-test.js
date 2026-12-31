// BLS verification tests for drand quicknet. Runs in Node and in the browser.
// Node:    node bls-test.js
// Browser: open bls-test.html (loads vendor/bls.js, same file the site uses).
(function (root) {
'use strict';
// Real quicknet beacons fetched from api.drand.sh (identical on drand.cloudflare.com).
var BEACONS = [
{ round: 1, randomness: '1466a6cd24e327188770752f6134001c64d6efcc590ccc26b721611ad96f165a', signature: 'b55e7cb2d5c613ee0b2e28d6750aabbb78c39dcc96bd9d38c2c2e12198df95571de8e8e402a0cc48871c7089a2b3af4b' },
{ round: 1000, randomness: 'fe290beca10872ef2fb164d2aa4442de4566183ec51c56ff3cd603d930e54fdd', signature: 'b44679b9a59af2ec876b1a6b1ad52ea9b1615fc3982b19576350f93447cb1125e342b73a8dd2bacbe47e4b6b63ed5e39' },
{ round: 1000000, randomness: 'b22aad4794f7451896f7a371aa46106fd84d919f3f569acd5b2fddf1d1440af3', signature: '83ad29e4c409f9470fc2ef02f90214df49e02b441a1a241a82d622d9f608ef98fd8b11a029f1bee9d9e83b45088abe72' },
{ round: 35295836, randomness: '2faa5f49c5be4bba687e077aa3769ba04d4e77832d53f31dee8ed1e047d92465', signature: 'b9a64781f49d7b470ea6ad08d31a5ff6ee65f5f0ace192e1b66a9cac96a2aadde08d939381c630042cf643289eae0e6c' },
{ round: 35303891, randomness: '7feb84d330ffff6554ed5e64e2312cbdb2ccaad8af4ea73891c4553298bc575f', signature: '80a96e317d26d31cee3e8b187b3f61c798b41c094aaff688a1d80d9a467a7b0a59323a092e2938962cdd5fe58d556bf9' }
];
var CHAIN = '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
var PK = '83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a';
function flip(hex, i) { return hex.slice(0, i) + (hex[i] === '0' ? '1' : '0') + hex.slice(i + 1); }
function clone(b) { return { round: b.round, randomness: b.randomness, signature: b.signature }; }

async function sha256hex(hex) {
var bytes = new Uint8Array(hex.length / 2);
for (var i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
var d = new Uint8Array(await root.crypto.subtle.digest('SHA-256', bytes));
var s = '';
for (var j = 0; j < d.length; j++) s += d[j].toString(16).padStart(2, '0');
return s;
}

async function run(B) {
var lines = [], fails = 0, times = [];
function check(name, cond, detail) {
if (cond) lines.push('PASS ' + name);
else { fails++; lines.push('FAIL ' + name + (detail ? ' :: ' + detail : '')); }
}
check('pinned chain hash', B.CHAIN_HASH === CHAIN, B.CHAIN_HASH);
check('pinned quicknet public key', B.PUBLIC_KEY === PK, B.PUBLIC_KEY);
check('scheme bls-unchained-g1-rfc9380', B.SCHEME === 'bls-unchained-g1-rfc9380');
check('DST', B.DST === 'BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_');
check('genesis and period', B.GENESIS === 1692803367 && B.PERIOD === 3);
B.verifyBeacon(BEACONS[1], 1000); // warm up
for (var i = 0; i < BEACONS.length; i++) {
var b = BEACONS[i];
var r = B.verifyBeacon(b, b.round);
times.push(r.ms);
check('round ' + b.round + ' verifies', r.ok === true, JSON.stringify(r));
}
var base = BEACONS[1];
var badSig = clone(base); badSig.signature = flip(base.signature, 20);
var r1 = B.verifyBeacon(badSig, 1000);
check('tampered signature fails', r1.ok === false, JSON.stringify(r1));
check('tampered signature fails the BLS check itself', r1.checks.bls === false, JSON.stringify(r1.checks));
// Forged signature whose randomness is recomputed, so the old SHA-256(signature) check would pass.
var forged = clone(base); forged.signature = flip(base.signature, 30); forged.randomness = await sha256hex(forged.signature);
var r2 = B.verifyBeacon(forged, 1000);
check('forged signature with matching randomness fails BLS', r2.ok === false && r2.checks.randomness === true && r2.checks.bls === false, JSON.stringify(r2));
var badRnd = clone(base); badRnd.randomness = flip(base.randomness, 5);
var r3 = B.verifyBeacon(badRnd, 1000);
check('tampered randomness fails', r3.ok === false && r3.checks.randomness === false && r3.checks.bls === true, JSON.stringify(r3));
var r4 = B.verifyBeacon(base, 1001);
check('wrong requested round fails', r4.ok === false && r4.checks.round === false, JSON.stringify(r4));
var moved = clone(base); moved.round = 1001;
var r5 = B.verifyBeacon(moved, 1001);
check('signature replayed for another round fails BLS', r5.ok === false && r5.checks.bls === false, JSON.stringify(r5));
var other = clone(BEACONS[2]); other.round = 1000;
check('signature from a different round fails', B.verifyBeacon(other, 1000).ok === false);
var r6 = B.verifyBeacon(base, 1000, (B.roundTime(1000) - 3600) * 1000);
check('round scheduled in the future fails timing', r6.ok === false && r6.checks.timing === false, JSON.stringify(r6));
check('short signature fails', B.verifyBeacon({ round: 1000, signature: base.signature.slice(0, 90), randomness: base.randomness }, 1000).ok === false);
check('missing beacon fails', B.verifyBeacon(null, 1000).ok === false);
check('non-hex signature fails', B.verifyBeacon({ round: 1000, signature: 'zz', randomness: base.randomness }, 1000).ok === false);
var avg = times.reduce(function (a, c) { return a + c; }, 0) / times.length;
lines.push('verify time ms: ' + times.map(function (t) { return t.toFixed(1); }).join(', ') + ' (avg ' + avg.toFixed(1) + ')');
lines.push(fails ? 'FAILED: ' + fails : 'OK: all BLS checks passed');
return { fails: fails, lines: lines, avg: avg };
}
root.BLSTests = { run: run, BEACONS: BEACONS };
if (typeof module !== 'undefined' && module.exports) {
require('./vendor/bls.js');
run(root.DrandBLS).then(function (res) {
console.log(res.lines.join('\n'));
process.exit(res.fails ? 1 : 0);
});
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
