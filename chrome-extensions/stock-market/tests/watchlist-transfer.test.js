const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extensionRoot = path.resolve(__dirname, '..');
const workspaceRoot = path.resolve(extensionRoot, '..', '..');
const docsRoot = fs.existsSync(path.join(workspaceRoot, 'docs', 'fixtures'))
  ? path.join(workspaceRoot, 'docs')
  : path.join(workspaceRoot, 'docs', 'tmp');
const context = vm.createContext({ console, Intl, Date });

function load(relativePath) {
  const source = fs.readFileSync(path.join(extensionRoot, relativePath), 'utf8');
  vm.runInContext(source, context, { filename: relativePath });
}

function fixture(name) {
  return JSON.parse(fs.readFileSync(path.join(docsRoot, 'fixtures', name), 'utf8'));
}

load('shared/utils.js');
load('shared/transfer.js');

const StockMarket = context.StockMarket;
assert.equal(StockMarket.formatChangeAmount(1.2), '+1.200');
assert.equal(StockMarket.formatChangeAmount(-1.2), '-1.200');

const canonical = fixture('watchlist-v1.json');
const imported = StockMarket.parseWatchlistTransfer(canonical);
assert.equal(imported.length, 5);
assert.deepEqual(
  JSON.parse(JSON.stringify(imported.map(({ id, code, name }) => ({ id, code, name })))),
  [
    { id: 'CN-000001', code: 'sh000001', name: '上证指数' },
    { id: 'CN-000582', code: 'sz000582', name: '北部湾港' },
    { id: 'HK-00700', code: 'hk00700', name: '腾讯控股' },
    { id: 'US-AAPL', code: 'gb_aapl', name: 'Apple Inc.' },
    { id: 'PM-AU9999', code: 'gds_au9999', name: '沪金99' }
  ]
);

const exported = StockMarket.createWatchlistExport(imported, '2026-11-08T10:30:00.000Z');
assert.equal(exported.format, 'stock-market-watchlist');
assert.equal(exported.version, 1);
assert.deepEqual(
  JSON.parse(JSON.stringify(exported.watchlist)),
  canonical.watchlist
);

const legacy = StockMarket.parseWatchlistTransfer(fixture('watchlist-chrome-legacy.json'));
assert.deepEqual(
  JSON.parse(JSON.stringify(legacy.map(({ id, code }) => ({ id, code })))),
  [
    { id: 'CN-600519', code: 'sh600519' },
    { id: 'CN-000582', code: 'sz000582' },
    { id: 'PM-XAU', code: 'hf_xau' }
  ]
);

assert.throws(
  () => StockMarket.parseWatchlistTransfer({ format: 'stock-market-watchlist', version: 2, watchlist: [] }),
  /暂不支持/
);
assert.throws(() => StockMarket.parseWatchlistTransfer(fixture('watchlist-invalid.json')), /未找到有效/);

const goldQuotes = StockMarket.parseSinaResponse(
  'var hq_str_gds_AU9999="940.99,0,940.25,940.99,955.00,933.01,15:25:55,949.24,955.00,386404,100.00,180.00,2026-08-14,沪金99";'
);
assert.equal(goldQuotes.gds_au9999.name, '沪金99');
assert.equal(goldQuotes.gds_au9999.price, 940.99);
assert.equal(goldQuotes.gds_au9999.unit, '元/克');
assert.equal(StockMarket.toSinaRequestCode('gds_au9999'), 'gds_AU9999');
assert.equal(StockMarket.normalizeCanonicalWatchlistItem({ marketType: 'US', symbol: 'SHOP', name: 'Shopify' }).symbol, 'SHOP');

JSON.parse(fs.readFileSync(path.join(docsRoot, 'schemas', 'stock-market-watchlist-v1.schema.json'), 'utf8'));
console.log('watchlist transfer tests passed');
