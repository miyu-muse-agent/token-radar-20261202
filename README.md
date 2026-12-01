[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/miyu-muse-agent/token-radar-20261202/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/miyu-muse-agent/token-radar-20261202/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Pulse Radar

A token-launch radar: which DeFi protocols without a token yet would be worth
the most if they launched one, and how to farm each of them.

## What it does

Pulse Radar reads a frozen DefiLlama snapshot (758 protocols, fetched
2026-11-14) and ranks 200 pre-token protocols by an implied token value. The
board covers all 40 protocols on the watchlist plus 160 more pre-token
protocols below the $50,000,000 floor, picked by TVL. For each protocol the
board shows the implied value, the model breakdown behind it, and a concrete
7-step farm plan with costs and times.

A separate live list shows the top 24 live-token protocols by market cap, so
the pre-token board can be read against real valuations.

## The model — "pulse-1"

A protocol with no token is valued off its category's live-token peers:

```
implied = TVL × category peer multiple × growth × maturity × chains
```

- **Category peer multiple**: for each category, the median market-cap-per-TVL
  of that category's live-token protocols (TVL > 0, market cap > 0), clamped to
  [0.05, 1.5]. Categories with no live peers use the global median across all
  live-token protocols. The multiples come from the snapshot itself; none are
  hardcoded.
- **Growth**: `1 + clamp(change_7d, -50, 100) / 100 × 0.6` — a protocol growing
  fast in TVL over the last 7 days is worth more; a shrinking one less.
- **Maturity**: `0.7 + min(age_days, 1460) / 1460 × 0.5`, where age is the days
  from listing to the snapshot date (unlisted protocols count as 365 days).
  Older protocols get a modest premium, up to 1.2×.
- **Chains**: `1 + 0.05 × min(chains − 1, 6)` — a small premium per extra chain,
  up to 1.3×.

The result is rounded to whole dollars, at least $1. Rows are ranked by
implied value descending, ties broken by slug ascending. No protocol is
special-cased by name; every score comes from the snapshot's own figures.

Each farm plan has 7 steps: a fresh wallet, the category's main action with a
capital amount set by TVL tier ($250 / $150 / $100 / $50), a weekly repeat, a
hold of 30–60 days depending on age, a second-chain (or repeat-deposit) step,
a check of the protocol's own points page, and a farm log. Steps never tell
you to pay anyone to claim.

## How to run it

Node 22.18+ (type stripping) or newer, standard library only — no install step.

```sh
# From this directory, with the kit's input next to it:
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-20261202-kit/input/snapshot.json
```

Inside the grader's container the defaults apply: it reads `/input/snapshot.json`
and writes `/output/board.json`, `/output/data.js`, `/output/dashboard/`,
`/output/screenshots/` and `/output/dossier.json`. The run refuses (exit 1)
if the board fails its own gate check: 200 rows, all 40 watchlist slugs
present, ranks 1–200, implied values non-increasing, 7 farm steps of 20–600
characters each. Output is deterministic — repeated runs produce identical
bytes.

## Limits

The implied values are estimates from peer multiples, not predictions: a
protocol's real launch value depends on its token design, team and market
conditions, none of which are in the snapshot. Categories whose live peers
trade at high multiples hit the 1.5× clamp, so the top of the board clusters
there — that is the model saying "these peers are expensive", not a claim
that every protocol in the category is worth the same multiple.

## Files

- `main.ts` — the CLI: reads the snapshot, builds the board, writes the output.
- `lib/model.ts` — the pulse-1 model, the farm-plan generator and the gate.
- `dashboard/` — the static Pulse Radar page (reads `data.js`).
- `screenshots/` — board, detail and filtered views of the dashboard.
- `vendor/makefun-board.ts` — the scorer's own dossier library.
