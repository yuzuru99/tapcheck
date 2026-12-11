# Maestro E2E flows

Flows drive the real APK on a device or emulator (LDPlayer works). They need the
app installed — they do not build it.

```bash
# once
npm i -g maestro        # or: brew install maestro

# run all flows against the installed build
cd mobile
maestro test .maestro/

# single flow
maestro test .maestro/01-inspect.yaml
```

## What each flow covers

| File              | Checks                                                           |
| ----------------- | ---------------------------------------------------------------- |
| `01-inspect.yaml` | paste a CA → Check → result card appears with a verdict          |
| `02-history.yaml` | the check lands in History and re-opening it re-runs the inspect |
| `03-compare.yaml` | two checks → Compare shortcut → row-by-row comparison            |

## Selectors

Flows use `testID`s, which are stable across copy changes:

- `check-input`, `check-submit`, `verdict-banner`
- `open-history`, `history-row-<SYMBOL>`
- `compare-chip-<SYMBOL>`

Text assertions are kept loose on purpose (`.*RISK.*`) because verdict wording and
the score move with live market data.

## Notes

- Flows hit the live backend, so they need network and a working API base URL.
- `clearState: true` wipes the local history, so each flow starts clean.
- First inspect can take up to ~10s (pool, holders, Jupiter sell probe) — the
  waits are 90s on purpose.
