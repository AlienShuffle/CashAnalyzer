import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import dynamicSort from '../../lib/dynamicSort.mjs';

test('facts retain product-list fund names when the old page-name selector has no match', async () => {
    const funds = [
        { ticker: 'XHLF', accountType: 'BondBloxx Bloomberg Six Month Target Duration US Treasury ETF' },
        { ticker: 'XONE', accountType: 'BondBloxx Bloomberg One Year Target Duration US Treasury ETF' }
    ].map(fund => ({ ...fund, url: `https://example.test/${fund.ticker}`, expenseRatio: 0.0003 }));
    const selectors = {
        '#fundinformation > div > div.portfolio_wapper > div.bond_band_col_wapper.right-bar > div:nth-child(2) > div > strong': '4.13%',
        '#portfolio > div > div.custom-container > div > div > div:nth-child(1) > div > span': '* 30-Day SEC Yield is as of 2026-11-30',
        '#portfolio > div > div.custom-container > div > div > div:nth-child(1) > div > table > tbody > tr:nth-child(3) > td:nth-child(2)': '3.03%',
        '#portfolio > div > div.custom-container > div > div > div:nth-child(1) > div > table > tbody > tr:nth-child(2) > td:nth-child(2)': '0.96 years',
        '#portfolio > div > div.custom-container > div > div > div:nth-child(1) > div > table > tbody > tr:nth-child(4) > td:nth-child(2)': '1.0 years',
        '#portfolio > div > div.custom-container > div > div > div:nth-child(2) > div > table > tbody > tr:nth-child(1) > td:nth-child(2)': '4.35%'
    };
    const stdout = [], stderr = [];
    const source = readFileSync(new URL('../node-bloxx-facts-update.js', import.meta.url), 'utf8')
        .replace(/^import .*;\s*$/gm, '');
    await vm.runInNewContext(`(async () => { ${source} })()`, {
        readText: async () => JSON.stringify(funds),
        readFileSync: () => 'XHLF\nXONE\n',
        dynamicSort,
        puppeteer: {
            launch: async () => ({
                newPage: async () => ({
                    goto: async () => {},
                    evaluate: async (fn, selector) => selectors[selector] ?? null,
                    close: async () => {}
                }),
                close: async () => {}
            })
        },
        process: { argv: ['node', 'facts', 'tickers.csv'], env: {} },
        console: { log: value => stdout.push(value), error: value => stderr.push(String(value)) },
        setTimeout: fn => fn(),
        Date
    });
    const rows = JSON.parse(stdout[0]);
    assert.deepEqual(rows.map(row => row.accountType), funds.map(fund => fund.accountType));
    assert(rows.every(row => row.thirtyDayYield === 0.0413 && row.asOfDate === '2026-11-30'));
    assert(rows.every(row => row.expenseRatio === 0.0003 && row.durationYears === 0.96 && row.yieldToWorst === 0.0435));
    assert(!stderr.some(line => line.includes('No rawFundName')));
});
