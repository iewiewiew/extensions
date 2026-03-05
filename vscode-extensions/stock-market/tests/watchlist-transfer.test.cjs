const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
    createWatchlistTransfer,
    parseWatchlistTransfer,
} = require('../out/watchlistTransfer');

const fixturePath = path.resolve(__dirname, '..', '..', '..', 'docs', 'tmp', 'stock-market-watchlist-example.json');
const raw = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
const parsed = parseWatchlistTransfer(raw);

assert.equal(parsed.watchlist.length, 9);
assert.equal(parsed.invalidCount, 0);
assert.equal(parsed.duplicateCount, 0);
assert.deepEqual(parsed.watchlist[0], {
    id: 'CN-000001',
    symbol: '000001',
    name: '上证指数',
    marketType: 'CN',
});
assert.deepEqual(parsed.watchlist[1], {
    id: 'PM-XAU',
    symbol: 'XAU',
    name: '国际金价',
    marketType: 'PM',
});

const exported = createWatchlistTransfer(parsed.watchlist, raw.exportedAt);
assert.deepEqual(exported, raw);

const legacy = parseWatchlistTransfer({
    watchlist: [
        { id: 'random', code: 'sh600519', name: '贵州茅台' },
        { id: 'random-2', code: 'hf_xau', name: '国际金价' },
    ],
});
assert.deepEqual(legacy.watchlist.map(({ id, symbol }) => ({ id, symbol })), [
    { id: 'CN-600519', symbol: '600519' },
    { id: 'PM-XAU', symbol: 'XAU' },
]);

assert.throws(
    () => parseWatchlistTransfer({ format: 'stock-market-watchlist', version: 2, watchlist: [] }),
    /暂不支持/,
);
console.log('VS Code watchlist transfer tests passed');
