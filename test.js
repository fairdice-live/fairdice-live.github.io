// Node check: browser code (fair.js) vs an independent implementation using node:crypto.
const assert = require('assert');
const crypto = require('crypto');
const F = require('./fair.js');

const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
function refIndex(key, msg, n = 6) {
  const limit = Math.floor(2 ** 32 / n) * n;
  for (let block = 0; ; block++) {
    const b = crypto.createHmac('sha256', key).update(block ? msg + ':' + block : msg).digest();
    for (let i = 0; i + 4 <= b.length; i += 4) { const v = b.readUInt32BE(i); if (v < limit) return v % n; }
  }
}
(async () => {
  assert.strictEqual(await F.sha256Hex('abc'), sha('abc'));
  assert.strictEqual(await F.sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  let checked = 0, checkedPub = 0;
  for (let k = 0; k < 300; k++) {
    const seed = crypto.randomBytes(32).toString('hex');
    const cs = crypto.randomBytes(8).toString('hex');
    const nonce = k % 17;
    const count = 1 + (k % 100);
    const got = await F.rollDice(seed, cs, nonce, count);
    for (let i = 0; i < count; i++) {
      assert.strictEqual(got[i], refIndex(seed, cs + ':' + nonce + ':' + i), 'private mismatch');
      checked++;
    }
    // Public draw: HMAC-SHA256(key = drand randomness, publicSeed:dieIndex)
    const rnd = crypto.randomBytes(32).toString('hex');
    const ps = k % 2 ? 'petluck' : crypto.randomBytes(5).toString('hex');
    const pub = await F.rollPublic(rnd, ps, count);
    for (let i = 0; i < count; i++) {
      assert.strictEqual(pub[i], refIndex(rnd, ps + ':' + i), 'public mismatch');
      checkedPub++;
    }
  }
  // Distribution of public-draw dice: ~uniform over 6 colors.
  const counts = [0, 0, 0, 0, 0, 0];
  for (let r = 0; r < 10000; r++) for (const c of await F.rollPublic(crypto.createHash('sha256').update('r' + r).digest('hex'), 'petluck', 6)) counts[c]++;
  const N = 60000, exp = N / 6, chi = counts.reduce((a, c) => a + (c - exp) ** 2 / exp, 0);
  assert.ok(chi < 20.5, 'chi-square too high: ' + chi);
  // drand randomness == SHA-256(signature). Real quicknet round 35295836.
  const sig = 'b9a64781f49d7b470ea6ad08d31a5ff6ee65f5f0ace192e1b66a9cac96a2aadde08d939381c630042cf643289eae0e6c';
  const rnd = '2faa5f49c5be4bba687e077aa3769ba04d4e77832d53f31dee8ed1e047d92465';
  assert.strictEqual(crypto.createHash('sha256').update(Buffer.from(sig, 'hex')).digest('hex'), rnd);
  assert.strictEqual(await F.randomnessMatches(sig, rnd), true);
  assert.strictEqual(await F.randomnessMatches(sig, rnd.replace(/^2/, '3')), false);
  // Known vector: round 35295836, seed "petluck", 1 die.
  const known = await F.rollPublic(rnd, 'petluck', 3);
  console.log('round 35295836 seed petluck ->', known.map((c) => F.COLORS[c].name).join(', '));
  console.log('OK: ' + checked + ' private dice + ' + checkedPub + ' public dice match independent HMAC mapping; chi-square=' + chi.toFixed(2) + '; counts=' + counts.join(','));
})().catch((e) => { console.error(e); process.exit(1); });

// Wheel: winner from HMAC-SHA256(drand randomness, publicSeed + ':wheel:' + SHA-256(canonical slices)), rejection sampling over total weight.
(async () => {
  const canon = (slices) => JSON.stringify(slices.map((s) => [String(s.name), String(s.color).toLowerCase(), Math.max(1, Math.round(Number(s.weight) || 1))]));
  let checked = 0;
  for (let k = 0; k < 500; k++) {
    const n = 2 + (k % 12);
    const slices = Array.from({ length: n }, (_, i) => ({ name: 'S' + i + (k % 3 ? '' : ' pets'), color: i % 2 ? '#EF3B3B' : '#2f8cff', weight: 1 + ((k + i) % 5) }));
    const rnd = crypto.randomBytes(32).toString('hex');
    const seed = k % 2 ? 'petluck' : 'viewer';
    const ch = crypto.createHash('sha256').update(canon(slices), 'utf8').digest('hex');
    assert.strictEqual(await F.wheelConfigHash(slices), ch);
    const total = slices.reduce((a, s) => a + Math.max(1, Math.round(s.weight)), 0);
    const pick = refIndex(rnd, seed + ':wheel:' + ch, total);
    let acc = 0, idx = slices.length - 1;
    for (let i = 0; i < slices.length; i++) { acc += slices[i].weight; if (pick < acc) { idx = i; break; } }
    const got = await F.spinWheel(rnd, seed, slices);
    assert.strictEqual(got.index, idx, 'wheel mismatch');
    const priv = await F.spinWheelPrivate('srv', 'cli', k, slices);
    const ppick = refIndex('srv', 'cli:' + k + ':wheel:' + ch, total);
    let a2 = 0, i2 = slices.length - 1;
    for (let i = 0; i < slices.length; i++) { a2 += slices[i].weight; if (ppick < a2) { i2 = i; break; } }
    assert.strictEqual(priv.index, i2, 'private wheel mismatch');
    checked++;
  }
  // Weights are respected: slice with weight 9 should win about 90% against weight 1.
  const ws = [{ name: 'A', color: '#fff000', weight: 9 }, { name: 'B', color: '#000fff', weight: 1 }];
  let aWins = 0;
  for (let k = 0; k < 4000; k++) if ((await F.spinWheel(crypto.createHash('sha256').update('w' + k).digest('hex'), 'petluck', ws)).index === 0) aWins++;
  assert.ok(aWins > 3400 && aWins < 3800, 'weight distribution off: ' + aWins);
  console.log('OK: ' + checked + ' wheel spins match independent mapping; weighted A wins ' + aWins + '/4000');
})().catch((e) => { console.error(e); process.exit(1); });
