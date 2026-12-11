"""Smoke-test the public, read-only TapCheck API against the app's shipped examples.

Standard library only, so it runs anywhere Python 3.9+ does:

    python scripts/smoke_public_api.py                      # production
    python scripts/smoke_public_api.py http://localhost:3001  # local wrangler dev

Exits non-zero when any check fails.
"""
import json
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote, urlencode

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'https://tapcheck-api.pages.dev').rstrip('/')
BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
NVDAX = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh'
SAMPLE_WALLET = 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg'


def request(path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        BASE + path,
        data=data,
        method='POST' if data else 'GET',
        headers={'accept': 'application/json', 'content-type': 'application/json', 'user-agent': 'tapcheck-smoke'},
    )
    started = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=45) as res:
            status, raw = res.status, res.read()
    except urllib.error.HTTPError as err:
        status, raw = err.code, err.read()
    elapsed = time.monotonic() - started
    try:
        payload = json.loads(raw)
    except ValueError:
        payload = None
    return status, payload, elapsed


def check_health(status, p):
    assert status == 200 and p.get('ok') is True, 'health is not ok'
    assert p.get('coingeckoConfigured') is True, 'CoinGecko key is not configured'
    return 'ok, CoinGecko configured'


def check_bonk(status, p):
    assert status == 200, p
    assert p['token']['symbol'].upper() == 'BONK', p['token']['symbol']
    assert p['token']['priceUsd'], 'no price'
    assert 0 <= p['assessment']['score'] <= 100
    return f"score={p['assessment']['score']} mode={p['assessment']['mode']} verdict={p['assessment']['verdict']}"


def check_nvdax(status, p):
    assert status == 200, p
    rwa = p.get('rwa') or {}
    assert rwa.get('spreadPct') is not None, 'NVDAx has no fair-price spread'
    return f"spread={rwa['spreadPct']}% status={rwa['status']} ref=${rwa['referencePriceUsd']}"


def check_wallet_redirect(status, p):
    # Newer backends send a pasted wallet to the Wallet tab; older ones answer 404.
    if status == 422:
        assert p.get('error') == 'IS_WALLET' and p.get('walletAddress') == SAMPLE_WALLET, p
        return 'IS_WALLET redirect'
    assert status == 404, (status, p)
    return 'legacy 404 (redeploy the backend for the Wallet-tab redirect)'


def check_discovery(status, p):
    assert status == 200 and len(p.get('items') or []) > 0, 'no trending items'
    return f"items={len(p['items'])}"


def check_rwa_featured(status, p):
    assert status == 200
    rwas = (p.get('categories') or {}).get('tokenizedRwas') or []
    priced = [r for r in rwas if r.get('priceUsd')]
    assert priced, 'no priced tokenized stocks'
    return f"rwas={len(rwas)} priced={len(priced)}"


def check_wallet(status, p):
    assert status == 200, p
    portfolio = p['portfolio']
    assert portfolio.get('totalValueUsd') is not None
    return f"holdings={len(p.get('holdings') or [])} total=${portfolio['totalValueUsd']}"


def check_radar(status, p):
    assert status == 200, p
    by_id = {r['ruleId']: r for r in p['results']}
    assert by_id['price']['triggered'] is True, by_id['price']
    spread = by_id['spread']['currentValue']
    note = 'RWA radar ok' if spread is not None else 'RWA radar has no reference (redeploy the backend)'
    return f"price rule fired; spread={spread} ({note})"


CHECKS = [
    ('health', '/health', None, check_health),
    ('inspect BONK', '/api/inspect?' + urlencode({'q': BONK}), None, check_bonk),
    ('inspect NVDAx (RWA)', '/api/inspect?' + urlencode({'q': 'NVDAx'}), None, check_nvdax),
    ('inspect a wallet', '/api/inspect?' + urlencode({'q': SAMPLE_WALLET}), None, check_wallet_redirect),
    ('discover memes', '/api/discover?category=memes&page=1', None, check_discovery),
    ('featured RWAs', '/api/rwa/featured', None, check_rwa_featured),
    ('sample wallet', '/api/wallet/' + quote(SAMPLE_WALLET), None, check_wallet),
    (
        'radar check',
        '/api/radar/check',
        {'rules': [
            {'id': 'price', 'symbol': 'NVDAx', 'tokenAddress': NVDAX, 'type': 'PRICE_ABOVE', 'threshold': 0.01},
            {'id': 'spread', 'symbol': 'NVDAx', 'tokenAddress': NVDAX, 'type': 'RWA_SPREAD_BELOW', 'threshold': 50},
        ]},
        check_radar,
    ),
]


def run(check):
    name, path, body, verify = check
    try:
        status, payload, elapsed = request(path, body)
        if not isinstance(payload, dict):
            raise AssertionError(f'HTTP {status}, no JSON body')
        return name, True, f'{verify(status, payload)} ({elapsed:.1f}s)'
    except Exception as err:  # noqa: BLE001 — every failure is reported, none is fatal to the run
        return name, False, f'{type(err).__name__}: {err}'


def main():
    print(f'TapCheck smoke test → {BASE}')
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(run, CHECKS))
    width = max(len(name) for name, _, _ in results)
    for name, ok, detail in results:
        print(f"  {'PASS' if ok else 'FAIL'}  {name.ljust(width)}  {detail}")
    failed = [name for name, ok, _ in results if not ok]
    print(f"{len(results) - len(failed)}/{len(results)} passed")
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
