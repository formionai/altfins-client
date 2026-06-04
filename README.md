# altfins-client

A lightweight, **dependency-free** Node.js client for the [altFINS](https://altfins.com)
public **v2 API** — signals feed, screener trend scores, expert technical-analysis
setups, and pattern success-rates.

Extracted and cleaned up from the [Formion AI](https://formion.ai) trading
terminal, where altFINS powers the screener, patterns hub, signals inbox, coins
watchlist and trade-history analytics. Open-sourced for the
**altFINS Builder Challenge**. MIT licensed.

## Why

altFINS gives you three things you can't easily get elsewhere:

1. **Trend-strength scores** (x/10) across short / medium / long horizons.
2. **Expert, human-curated TA setups** with pattern type, stage and chart images.
3. **Published pattern success-rates** — historical hit-rate per pattern.

This client wraps all three behind a clean async API, with built-in retry/backoff
and a `getPatternRate()` helper so you can weight any signal by how often that
pattern has historically worked out.

## Install

```bash
npm install altfins-client
# or just drop index.js into your project — zero dependencies
```

Requires Node ≥ 18. You'll need an altFINS API key (sent as `X-API-KEY`).

## Quick start

```js
const { AltfinsClient } = require('altfins-client');

const client = new AltfinsClient(process.env.ALTFINS_API_KEY);

// Latest signals, enriched with historical pattern success-rates
const signals = await client.getSignals(['BTC', 'ETH'], { size: 10 });

// Screener trend scores, RSI14, MACD
const [btc] = await client.getScreenerData('BTC');
console.log(btc.shortTermTrend); // { label: 'Strong Up', score: 10 }

// Expert TA setups with chart images
const setups = await client.getTechnicalAnalysis({ size: 50 });
```

Run the bundled example:

```bash
ALTFINS_API_KEY=your_key node examples/basic.js
```

## API

### `new AltfinsClient(apiKey, opts?)`

| option | default | description |
|---|---|---|
| `baseUrl` | `https://altfins.com` | API base URL |
| `timeoutMs` | `20000` | per-request timeout |
| `retries` | `2` | retry attempts with linear backoff |

### `getSignals(symbols, opts?)` → `Promise<Signal[]>`

`POST /api/v2/public/signals-feed/search-requests`

Per-symbol signals: MACD signal-line crossovers, RSI confirmation, momentum
inflection, pattern breakouts (channel, triangle, double top/bottom, H&S, wedge),
support/resistance breakouts & approaches, RSI/Stoch-RSI oversold.

```ts
{ signalKey, signalName, direction, timestamp, lastPrice, priceChange, successRate }
```

`successRate` is auto-enriched from the pattern success-rate table when the
signal name maps to a known pattern.

### `getScreenerData(symbols, opts?)` → `Promise<ScreenerRow[]>`

`POST /api/v2/public/screener-data/search-requests`

```ts
{
  symbol, name, lastPrice,
  shortTermTrend:  { label, score } | null,   // score is x/10
  mediumTermTrend: { label, score } | null,
  longTermTrend:   { label, score } | null,
  rsi14, macd, marketCap, performance
}
```

`opts.timeInterval` defaults to `'DAILY'`. `opts.displayType` lets you request
other columns altFINS exposes.

### `getTechnicalAnalysis(opts?)` → `Promise<TASetup[]>`

`GET /api/v2/public/technical-analysis/data`

```ts
{ symbol, name, updatedDate, outlook, pattern, stage, description, chartUrl, successRate }
```

Pass `opts.symbol` to filter to a single asset client-side.

### Helpers

- `getPatternRate(name)` → historical success-rate (%) for a pattern name, or `null`.
- `PATTERN_SUCCESS_RATES` → the raw lookup table.
- `toAltfinsSymbol(sym)` → strip `USDT`/`USD` suffix (`BTCUSDT` → `BTC`).
- `parseTrend(str)` → `"Strong Up (10/10)"` → `{ label: 'Strong Up', score: 10 }`.

## Weighting signals by historical hit-rate

The pattern success-rate table is the interesting part — use it to rank signals
instead of just listing them:

```js
const signals = await client.getSignals('BTC');
const ranked = signals
  .filter(s => s.successRate)            // only signals with a known pattern
  .sort((a, b) => b.successRate - a.successRate);
// → Inverse Head & Shoulders (~86%) floats above a Pennant (~52%)
```

## Notes

- Be a good API citizen: cache responses (Formion uses 3-min per-symbol signal,
  5-min screener, 10-min TA caches) and don't burst.
- This is an unofficial, community client. altFINS is a trademark of altFINS.

## License

MIT © [Formion AI](https://formion.ai)
