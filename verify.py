import hmac, hashlib, json, sys, base64, time, urllib.request
# BLS check needs py_ecc:  pip install py_ecc
# Dice, public draw:   python3 verify.py ROUND [SEED] [DICE]
# Dice, private seed:  python3 verify.py --private SERVER_SEED CLIENT_SEED NONCE DICE
# Wheel, public draw:  python3 verify.py --wheel ROUND SEED WHEEL_CODE   (WHEEL_CODE = the w= value in the link)
# Wheel, private seed: python3 verify.py --wheel-private SERVER_SEED CLIENT_SEED NONCE WHEEL_CODE
CHAIN = "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971"
colors = ["Red", "Orange", "Yellow", "Green", "Blue", "Purple"]

def pick(key, msg, n):
    limit, block = (2**32 // n) * n, 0
    while True:
        m = msg if block == 0 else f"{msg}:{block}"
        b = hmac.new(key.encode(), m.encode(), hashlib.sha256).digest()
        for j in range(0, 32, 4):
            v = int.from_bytes(b[j:j+4], "big")
            if v < limit:
                return v % n
        block += 1

def wheel(key, prefix, code):
    slices = json.loads(base64.urlsafe_b64decode(code + "=" * (-len(code) % 4)))
    canon = json.dumps([[str(s[0]), str(s[1]).lower(), max(1, int(s[2]))] for s in slices], separators=(",", ":"), ensure_ascii=False)
    config_hash = hashlib.sha256(canon.encode()).hexdigest()
    total = sum(max(1, int(s[2])) for s in slices)
    p = pick(key, prefix + config_hash, total)
    acc = 0
    for s in slices:
        acc += max(1, int(s[2]))
        if p < acc:
            return s[0], config_hash
    return slices[-1][0], config_hash

# drand quicknet, pinned (same values as the website). Scheme bls-unchained-g1-rfc9380:
# signature on G1 (48 bytes), public key on G2 (96 bytes).
PUBKEY = "83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a"
DST = b"BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_"
GENESIS, PERIOD = 1692803367, 3

def verify_bls(rnd, sig_hex):
    """True only if sig is drand's BLS signature on this round. Needs: pip install py_ecc"""
    try:
        from py_ecc.optimized_bls12_381 import pairing, G2, curve_order, multiply, is_inf
        from py_ecc.bls.point_compression import decompress_G1, decompress_G2
        from py_ecc.bls.hash_to_curve import hash_to_G1
    except ImportError:
        sys.exit("BLS verification needs py_ecc. Install it with:  pip install py_ecc")
    try:
        sig_b, pk_b = bytes.fromhex(sig_hex), bytes.fromhex(PUBKEY)
        if len(sig_b) != 48 or len(pk_b) != 96:
            return False
        sig = decompress_G1(int.from_bytes(sig_b, "big"))
        pk = decompress_G2((int.from_bytes(pk_b[:48], "big"), int.from_bytes(pk_b[48:], "big")))
        if is_inf(sig) or not is_inf(multiply(sig, curve_order)) or not is_inf(multiply(pk, curve_order)):
            return False
        msg = hashlib.sha256(int(rnd).to_bytes(8, "big")).digest()
        hm = hash_to_G1(msg, DST, hashlib.sha256)
        # e(signature, G2 generator) == e(H(round), public key)
        return pairing(G2, sig) == pairing(pk, hm)
    except Exception:
        return False

def drand(rnd):
    b = json.load(urllib.request.urlopen(f"https://api.drand.sh/{CHAIN}/public/{rnd}", timeout=10))
    problems = []
    if b.get("round") != rnd:
        problems.append("round does not match")
    if hashlib.sha256(bytes.fromhex(b["signature"])).hexdigest() != b["randomness"]:
        problems.append("randomness is not SHA-256 of the signature")
    if not verify_bls(rnd, b["signature"]):
        problems.append("BLS signature does not verify against the quicknet public key")
    if GENESIS + (rnd - 1) * PERIOD > time.time() + 60:
        problems.append("round is scheduled in the future")
    if problems:
        print(f"draw #{rnd}: INVALID - " + "; ".join(problems))
        sys.exit(1)
    print(f"draw #{rnd}: signature verified (BLS, quicknet public key)")
    return b["randomness"]

a = sys.argv[1:]
if a[:1] == ["--wheel"]:
    rnd, seed, code = int(a[1]), a[2], a[3]
    name, ch = wheel(drand(rnd), seed + ":wheel:", code)
    print(f"seed {seed!r}, wheel {ch[:12]}: winner = {name}")
elif a[:1] == ["--wheel-private"]:
    seed, client, nonce, code = a[1], a[2], int(a[3]), a[4]
    print("sha256(server_seed) =", hashlib.sha256(seed.encode()).hexdigest())
    name, ch = wheel(seed, f"{client}:{nonce}:wheel:", code)
    print(f"wheel {ch[:12]}: winner = {name}")
elif a[:1] == ["--private"]:
    seed, client, nonce, dice = a[1], a[2], int(a[3]), int(a[4]) if len(a) > 4 else 1
    print("sha256(server_seed) =", hashlib.sha256(seed.encode()).hexdigest())
    out = [colors[pick(seed, f"{client}:{nonce}:{i}", 6)] for i in range(dice)]
    print(f"seed {client!r}:", ", ".join(out))
else:
    rnd = int(a[0]) if a else int(input("Draw #: "))
    seed = a[1] if len(a) > 1 else "petluck"
    dice = int(a[2]) if len(a) > 2 else 1
    r = drand(rnd)
    out = [colors[pick(r, f"{seed}:{i}", 6)] for i in range(dice)]
    print(f"seed {seed!r}:", ", ".join(out))