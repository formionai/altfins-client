'use strict';

/**
 * Basic usage example for altfins-client.
 *
 *   ALTFINS_API_KEY=your_key node examples/basic.js
 */

const { AltfinsClient } = require('..');

const apiKey = process.env.ALTFINS_API_KEY;
if (!apiKey) {
  console.error('Set ALTFINS_API_KEY in your environment first.');
  process.exit(1);
}

const client = new AltfinsClient(apiKey);

(async () => {
  // 1. Latest signals for BTC + ETH, enriched with historical pattern success-rates
  const signals = await client.getSignals(['BTC', 'ETH'], { size: 10 });
  console.log('\n=== Signals ===');
  for (const s of signals.slice(0, 5)) {
    const rate = s.successRate ? ` (~${s.successRate}% historical)` : '';
    console.log(`${s.direction?.padEnd(5)} ${s.signalName}${rate}`);
  }

  // 2. Screener trend scores for BTC
  const [btc] = await client.getScreenerData('BTC');
  console.log('\n=== BTC screener ===');
  if (btc) {
    console.log('Short-term trend :', btc.shortTermTrend);
    console.log('Medium-term trend:', btc.mediumTermTrend);
    console.log('Long-term trend  :', btc.longTermTrend);
    console.log('RSI14            :', btc.rsi14);
  }

  // 3. Expert technical-analysis setups
  const ta = await client.getTechnicalAnalysis({ size: 50 });
  console.log('\n=== Expert TA setups (top 5) ===');
  for (const t of ta.slice(0, 5)) {
    const rate = t.successRate ? ` ~${t.successRate}%` : '';
    console.log(`${t.symbol.padEnd(6)} ${t.pattern} [${t.stage}]${rate} — ${t.outlook}`);
  }
})().catch((e) => {
  console.error('Error:', e.message);
  process.exit(1);
});
