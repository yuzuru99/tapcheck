"""Check public, read-only TapCheck endpoints against the app's shipped examples."""
import asyncio
import json
import subprocess
from urllib.parse import urlencode

import qualia

BASE = 'https://tapcheck-api.pages.dev'
BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
NVDA = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh'
SAMPLE_WALLET = 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg'


def inspect(mint):
    return '/api/inspect?' + urlencode({'q': mint})


def summarize(probe, payload):
    if not isinstance(payload, dict):
        return 'no JSON object'
    if 'error' in payload:
        return str(payload['error'])
    if probe.startswith('inspect'):
        asset = payload.get('token') or {}
        assessment = payload.get('assessment') or {}
        rwa = payload.get('rwa') or {}
        return f"symbol={asset.get('symbol')}; mode={assessment.get('mode')}; rwa_status={rwa.get('status')}"
    if probe == 'wallet_sample':
        portfolio = payload.get('portfolio') or {}
        return (f"holdings={len(payload.get('holdings') or [])}; "
                f"has_total={portfolio.get('totalValueUsd') is not None}; "
                f"has_realised_pnl={portfolio.get('realisedPnlUsd') is not None}; "
                f"has_unrealised_pnl={portfolio.get('unrealisedPnlUsd') is not None}")
    if probe == 'discovery':
        return f"items={len(payload.get('items') or [])}"
    return f"ok={payload.get('ok')}; coingecko_configured={payload.get('coingeckoConfigured')}"


def probe_endpoint(probe, path):
    result = subprocess.run(
        ['curl.exe', '--silent', '--show-error', '--max-time', '20', '--write-out', '\n%{http_code}', BASE + path],
        capture_output=True, check=False,
    )
    body, _, status = result.stdout.rpartition(b'\n')
    code = int(status) if status.isdigit() else 0
    if result.returncode:
        summary = f'curl exit {result.returncode}'
    else:
        try:
            summary = summarize(probe, json.loads(body))
        except (ValueError, UnicodeError):
            summary = 'non-JSON response'
    record = {'probe': probe, 'http_status': code, 'summary': summary}
    print(record, flush=True)
    return record


async def main():
    probes = {
        'health': '/health',
        'inspect_bonk': inspect(BONK),
        'inspect_nvda_rwa': inspect(NVDA),
        'discovery': '/api/discover?category=memes&page=1',
        'wallet_sample': f'/api/wallet/{SAMPLE_WALLET}',
    }
    rows = await asyncio.gather(*(asyncio.to_thread(probe_endpoint, probe, path) for probe, path in probes.items()))
    table = qualia.table('tapcheck-public-api-smoke-readiness', title='TapCheck public API smoke audit', replace_own=True)
    print(await table.write(rows), flush=True)


if __name__ == '__main__':
    asyncio.run(main())
