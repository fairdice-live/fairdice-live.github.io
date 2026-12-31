// Source for vendor/bls.js. Built with:
//   npx esbuild bls-entry.js --bundle --minify --format=iife --target=es2019 --legal-comments=inline --outfile=vendor/bls.js
import { bls12_381 } from '@noble/curves/bls12-381.js';
import { sha256 } from '@noble/hashes/sha2.js';

// drand quicknet, pinned. Checked 2026-12-31 against /info on api.drand.sh and drand.cloudflare.com (identical).
const CHAIN_HASH = '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
const PUBLIC_KEY = '83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a';
const SCHEME = 'bls-unchained-g1-rfc9380';
const GENESIS = 1692803367;
const PERIOD = 3;
const DST = 'BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_';
// A round is "in the future" only if its scheduled time is more than this far ahead of the local clock.
const FUTURE_SLACK_S = 60;

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 || !/^[0-9a-f]*$/i.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
function toHex(b) { let s = ''; for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, '0'); return s; }
function roundBytes(round) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(round), false);
  return b;
}
function roundTime(round) { return GENESIS + (round - 1) * PERIOD; }

// Full check of one quicknet beacon. expectedRound is the round the site asked for.
// Returns { ok, checks: { round, signatureFormat, randomness, bls, timing }, reason, ms }.
function verifyBeacon(beacon, expectedRound, nowMs) {
  const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const checks = { round: false, signatureFormat: false, randomness: false, bls: false, timing: false };
  let reason = '';
  try {
    const b = beacon || {};
    const round = b.round;
    checks.round = Number.isSafeInteger(round) && round >= 1 && (expectedRound == null || round === expectedRound);
    if (!checks.round) reason = 'round does not match the requested draw';
    const sig = hexToBytes(b.signature);
    checks.signatureFormat = !!sig && sig.length === 48;
    if (!checks.signatureFormat && !reason) reason = 'signature is not a 48-byte G1 point';
    const rnd = typeof b.randomness === 'string' ? b.randomness.toLowerCase() : '';
    checks.randomness = checks.signatureFormat && /^[0-9a-f]{64}$/.test(rnd) && toHex(sha256(sig)) === rnd;
    if (!checks.randomness && !reason) reason = 'randomness is not SHA-256 of the signature';
    if (checks.signatureFormat && Number.isSafeInteger(round) && round >= 1) {
      const msg = sha256(roundBytes(round));
      const Hm = bls12_381.shortSignatures.hash(msg);
      checks.bls = bls12_381.shortSignatures.verify(sig, Hm, hexToBytes(PUBLIC_KEY)) === true;
    }
    if (!checks.bls && !reason) reason = 'BLS signature does not verify against the quicknet public key';
    const now = (nowMs == null ? Date.now() : nowMs) / 1000;
    checks.timing = Number.isSafeInteger(round) && round >= 1 && roundTime(round) <= now + FUTURE_SLACK_S;
    if (!checks.timing && !reason) reason = 'round is scheduled in the future';
  } catch (e) {
    if (!reason) reason = 'verification error: ' + (e && e.message);
  }
  const ok = checks.round && checks.signatureFormat && checks.randomness && checks.bls && checks.timing;
  const t1 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  return { ok, checks, reason: ok ? '' : reason, ms: t1 - t0 };
}
const api = { verifyBeacon, roundTime, CHAIN_HASH, PUBLIC_KEY, SCHEME, GENESIS, PERIOD, DST };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof globalThis !== 'undefined') globalThis.DrandBLS = api;
