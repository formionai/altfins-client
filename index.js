'use strict';

/**
 * altfins-client — a tiny, dependency-free Node.js client for the altFINS
 * public v2 API.
 *
 * Covers the three endpoints that matter for building trading tools:
 *   • signals feed     — POST /api/v2/public/signals-feed/search-requests
 *   • screener data    — POST /api/v2/public/screener-data/search-requests
 *   • technical setups — GET  /api/v2/public/technical-analysis/data
 *
 * Plus altFINS' published pattern success-rates as a lookup table, so you can
 * weight signals by their historical hit-rate.
 *
 * Auth: pass your altFINS API key (sent as the `X-API-KEY` header).
 *
 * Extracted and cleaned up from the Formion AI trading terminal (formion.ai).
 * MIT licensed.
 */

const https = require('https');

const BASE = 'https://altfins.com';

/**
 * altFINS' published pattern success-rates (historical win-rate, %). Use these
 * to weight a signal by how often the pattern has historically worked out.
 * @type {Record<string, number>}
 */
const PATTERN_SUCCESS_RATES = {
  'Inverse Head and Shoulders': 86, 'Inverse HnS': 86,
  'Double Top': 82, 'Head and Shoulders': 81, 'Head And Shoulders': 81,
  'Horizontal Support': 78, 'Channel Up': 74, 'Channel up': 74,
  'Support Breakout': 74, 'Double Bottom': 73,
  'Horizontal Resistance': 73, 'Channel Down': 73, 'Channel down': 73,
  'Resistance Breakout': 73, 'Ascending Triangle': 68, 'Ascending triangle': 68,
  'Rising Wedge': 67, 'Descending Triangle': 67, 'Descending triangle': 67,
  'Flag': 65, 'Falling Wedge': 64, 'Falling wedge': 64,
  'Triangle': 62, 'Pennant': 52, 'Rectangle': 52,
};

/**
 * Look up the historical success-rate for a pattern name (substring match).
 * @param {string} name
 * @returns {number|null} success-rate in percent, or null if unknown
 */
function getPatternRate(name) {
  if (!name) return null;
  for (const key in PATTERN_SUCCESS_RATES) {
    if (name.indexOf(key) >= 0) return PATTERN_SUCCESS_RATES[key];
  }
  return null;
}

/** Strip a `USDT`/`USD` quote suffix → altFINS base symbol (BTCUSDT → BTC). */
function toAltfinsSymbol(sym) {
  return String(sym).replace(/USDT$/i, '').replace(/USD$/i, '').toUpperCase();
}

class AltfinsClient {
  /**
   * @param {string} apiKey  Your altFINS API key (X-API-KEY).
   * @param {{ baseUrl?: string, timeoutMs?: number, retries?: number }} [opts]
   */
  constructor(apiKey, opts = {}) {
    if (!apiKey) throw new Error('AltfinsClient: apiKey is required');
    this.apiKey = apiKey;
    this.baseUrl = opts.baseUrl || BASE;
    this.timeoutMs = opts.timeoutMs || 20000;
    this.retries = opts.retries == null ? 2 : opts.retries;
  }

  /** Low-level request with X-API-KEY auth + retry/backoff. */
  _request(method, path, body) {
    const urlStr = this.baseUrl + path;
    return new Promise((resolve, reject) => {
      const u = new URL(urlStr);
      const payload = body ? JSON.stringify(body) : null;
      const headers = { Accept: 'application/json', 'X-API-KEY': this.apiKey };
      if (payload) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = Buffer.byteLength(payload);
      }
      const req = https.request(
        { hostname: u.hostname, path: u.pathname + u.search, method, timeout: this.timeoutMs, headers },
        (res) => {
          let data = '';
          res.on('data', (c) => (data += c));
          res.on('end', () => {
            if (res.statusCode >= 400) {
              reject(new Error(`altFINS HTTP ${res.statusCode}: ${data.slice(0, 200)}`));
              return;
            }
            try { resolve(JSON.parse(data)); }
            catch (e) { reject(new Error('altFINS JSON parse error: ' + data.slice(0, 200))); }
          });
        }
      );
      req.on('error', reject);
      req.on('timeout', () => { req.destroy(); reject(new Error('altFINS request timeout')); });
      if (payload) req.write(payload);
      req.end();
    });
  }

  async _withRetry(fn, label) {
    for (let i = 0; i <= this.retries; i++) {
      try { return await fn(); }
      catch (err) {
        if (i === this.retries) throw new Error(`[altFINS:${label}] ${err.message}`);
        await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
      }
    }
  }

  /**
   * Signals feed for one or more symbols.
   * @param {string|string[]} symbols  e.g. "BTC" or ["BTC","ETH"]
   * @param {{ page?: number, size?: number }} [opts]
   * @returns {Promise<Array>} normalized signals (with `.successRate` enriched)
   */
  async getSignals(symbols, opts = {}) {
    const list = (Array.isArray(symbols) ? symbols : [symbols]).map(toAltfinsSymbol);
    const page = opts.page ?? 0;
    const size = opts.size ?? 30;
    const result = await this._withRetry(
      () => this._request('POST',
        `/api/v2/public/signals-feed/search-requests?page=${page}&size=${size}&sort=timestamp,DESC`,
        { symbols: list }),
      'signals');
    if (!result || !result.content) return [];
    return result.content.map((s) => ({
      signalKey: s.signalKey,
      signalName: s.signalName,
      direction: s.direction,
      timestamp: s.timestamp,
      lastPrice: s.lastPrice,
      priceChange: s.priceChange,
      successRate: getPatternRate(s.signalName),
    }));
  }

  /**
   * Screener data — trend scores (x/10), RSI14, MACD, market cap, performance.
   * @param {string|string[]} symbols
   * @param {{ timeInterval?: string, displayType?: string[], size?: number }} [opts]
   * @returns {Promise<Array>}
   */
  async getScreenerData(symbols, opts = {}) {
    const list = (Array.isArray(symbols) ? symbols : [symbols]).map(toAltfinsSymbol);
    const displayType = opts.displayType || [
      'SHORT_TERM_TREND', 'MEDIUM_TERM_TREND', 'LONG_TERM_TREND',
      'RSI14', 'MACD', 'MARKET_CAP', 'PERFORMANCE',
    ];
    const size = opts.size ?? (list.length || 1);
    const result = await this._withRetry(
      () => this._request('POST',
        `/api/v2/public/screener-data/search-requests?page=0&size=${size}`,
        { symbols: list, timeInterval: opts.timeInterval || 'DAILY', displayType }),
      'screener');
    if (!result || !result.content) return [];
    return result.content.map((item) => {
      const ad = item.additionalData || {};
      return {
        symbol: item.symbol,
        name: item.name,
        lastPrice: item.lastPrice,
        shortTermTrend: parseTrend(ad.SHORT_TERM_TREND),
        mediumTermTrend: parseTrend(ad.MEDIUM_TERM_TREND),
        longTermTrend: parseTrend(ad.LONG_TERM_TREND),
        rsi14: ad.RSI14 != null ? parseFloat(ad.RSI14) : null,
        macd: ad.MACD || null,
        marketCap: ad.MARKET_CAP || null,
        performance: ad.PERFORMANCE || null,
      };
    });
  }

  /**
   * Expert technical-analysis setups (pattern type/stage, outlook, chart image).
   * @param {{ size?: number, symbol?: string }} [opts]
   * @returns {Promise<Array>}
   */
  async getTechnicalAnalysis(opts = {}) {
    const size = opts.size ?? 50;
    const result = await this._withRetry(
      () => this._request('GET', `/api/v2/public/technical-analysis/data?size=${size}`),
      'technical-analysis');
    if (!result || !result.content) return [];
    let rows = result.content.map((ta) => ({
      symbol: ta.symbol,
      name: ta.friendlyName,
      updatedDate: ta.updatedDate,
      outlook: ta.nearTermOutlook,
      pattern: ta.patternType,
      stage: ta.patternStage,
      description: ta.description ? stripHtml(ta.description) : '',
      chartUrl: ta.imgChartUrl || ta.imgChartUrlDark || '',
      successRate: getPatternRate(ta.patternType),
    }));
    if (opts.symbol) {
      const base = toAltfinsSymbol(opts.symbol);
      rows = rows.filter((r) => r.symbol === base);
    }
    return rows;
  }
}

/** Parse altFINS trend string "Strong Up (10/10)" → { label, score }. */
function parseTrend(str) {
  if (!str) return null;
  const m = String(str).match(/^(.+?)\s*\((\d+)\/10\)/);
  if (m) return { label: m[1].trim(), score: parseInt(m[2], 10) };
  return { label: String(str), score: null };
}

function stripHtml(html) {
  return String(html)
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}

module.exports = {
  AltfinsClient,
  PATTERN_SUCCESS_RATES,
  getPatternRate,
  toAltfinsSymbol,
  parseTrend,
};
