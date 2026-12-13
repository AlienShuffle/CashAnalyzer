import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../../', import.meta.url));

function fixture(t, source) {
    const dir = mkdtempSync(join(tmpdir(), 'job-file-input-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const cwd = join(dir, source);
    mkdirSync(join(cwd, 'history'), { recursive: true });
    mkdirSync(join(dir, 'bin'));
    symlinkSync(join(root, 'lib'), join(dir, 'lib'));
    copyFileSync(join(root, 'bin/nodeJobUtils.sh'), join(dir, 'bin/nodeJobUtils.sh'));
    copyFileSync(join(root, 'bin/MM-update-common-job.sh'), join(dir, 'bin/MM-update-common-job.sh'));
    writeFileSync(join(dir, 'meta.common.sh'), `
cloudFlareHome="$PWD/../cloudflare"
protectOverwrite=true
export TMPDIR="$PWD/.."
`);
    for (const name of ['skipWeekends.sh', 'testDelays.sh']) {
        writeFileSync(join(dir, 'bin', name), '');
    }
    for (const name of ['ETF-facts-update-common-job.sh', 'ETF-distro-update-common-job.sh']) {
        writeFileSync(join(dir, 'bin', name), '#!/usr/bin/bash\nexit 0\n', { mode: 0o755 });
    }
    return cwd;
}

function run(cwd, script, env = {}) {
    return spawnSync('bash', [script], {
        cwd, env: { ...process.env, ...env }, encoding: 'utf8'
    });
}

for (const source of ['BOXX', 'USFR', 'ssga', 'bloxx', 'VanguardAdvisorsETF']) {
    test(`${source} job supplies facts to its yield parser by file`, t => {
        const cwd = fixture(t, source);
        const job = `job-${source}-update.sh`;
        copyFileSync(join(root, source, job), join(cwd, job));
        if (source === 'USFR') {
            symlinkSync(join(root, source, 'node-USFR-yield-update.js'),
                join(cwd, 'node-USFR-yield-update.js'));
        }
        if (source === 'ssga') writeFileSync(join(cwd, 'ssga-ETFs.csv'), 'BIL\n');
        if (source === 'VanguardAdvisorsETF') writeFileSync(join(cwd, 'node-VanguardAdvisorsETF-hybrid-job.mjs'), '');
        const ticker = source === 'ssga' ? 'BIL' : source;
        writeFileSync(join(cwd, 'history', `${source}-facts-new.json`), JSON.stringify([{
            ticker, thirtyDayYield: 0.0425, source, asOfDate: '2026-10-09',
            factsOnly: 'not a rate attribute'
        }]));
        const result = run(cwd, job);
        assert.equal(result.status, 0, result.stderr);
        assert.doesNotMatch(result.stdout, /STEP FAILED/);
        const rows = JSON.parse(readFileSync(join(cwd, 'history', `${source}-rate-new.json`), 'utf8'));
        assert.equal(rows.length, 1);
        assert.equal(rows[0].ticker, ticker);
        assert.equal(rows[0].thirtyDayYield, 0.0425);
        assert.equal(rows[0].factsOnly, undefined);
    });
}

function cnbcFixture(t) {
    const cwd = fixture(t, 'cnbc');
    for (const name of ['job-cnbc-update.sh', 'test-cnbc-update.sh', 'cnbcCollectionScript.sh']) {
        copyFileSync(join(root, 'cnbc', name), join(cwd, name));
    }
    symlinkSync(join(root, 'cnbc/node-fetch-cnbc-yields.js'),
        join(cwd, 'node-fetch-cnbc-yields.js'));
    const mock = join(dirname(cwd), 'mock-fetch.mjs');
    writeFileSync(mock, `
globalThis.fetch = async url => {
    const { symbol } = JSON.parse(new URL(url).searchParams.get('variables'));
    if (!['CPFXX', 'FFTXX', 'FTEXX'].includes(symbol)) throw new Error('Unexpected symbol: ' + symbol);
    return { json: async () => ({ data: { chartData: {
        priceBars: [{ tradeTime: '20261009000000', close: 4.25 }]
    } } }) };
};
`);
    return { cwd, env: { NODE_OPTIONS: `--import=${pathToFileURL(mock).href}` } };
}

test('CNBC job collects every ticker from its file with no piped stdin', t => {
    const { cwd, env } = cnbcFixture(t);
    writeFileSync(join(cwd, 'cnbc-funds.csv'), 'CPFXX\nFFTXX\n');
    const result = run(cwd, 'job-cnbc-update.sh', env);
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /STEP FAILED/);
    const rows = JSON.parse(readFileSync(join(cwd, 'history/cnbc-rate-new.json'), 'utf8'));
    assert.deepEqual(rows.map(row => row.ticker), ['CPFXX', 'FFTXX']);
    assert(rows.every(row => row.sevenDayYield === 0.0425));
});

test('CNBC single-ticker job supplies FTEXX by file', t => {
    const { cwd, env } = cnbcFixture(t);
    const result = run(cwd, 'test-cnbc-update.sh', env);
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /STEP FAILED/);
    const rows = JSON.parse(readFileSync(join(cwd, 'history/cnbc-rate-new.json'), 'utf8'));
    assert.deepEqual(rows.map(row => row.ticker), ['FTEXX']);
});

test('CNBC collector rejects missing and empty ticker files', t => {
    const { cwd } = cnbcFixture(t);
    const empty = join(cwd, 'empty.csv');
    writeFileSync(empty, '');
    for (const args of [[], ['missing.csv'], [empty]]) {
        const result = spawnSync('bash', ['cnbcCollectionScript.sh', ...args], { cwd, encoding: 'utf8' });
        assert.equal(result.status, 1);
        assert.equal(result.stdout, '');
        assert.match(result.stderr, /Missing, unreadable or empty CNBC ticker-list file/);
    }
});

test('BlackRock ETF job passes ticker URLs to the facts job by file', t => {
    const cwd = fixture(t, 'BlackRockETF');
    copyFileSync(join(root, 'BlackRockETF/job-BlackRockETF-update.sh'),
        join(cwd, 'job-BlackRockETF-update.sh'));
    writeFileSync(join(cwd, 'history/BlackRockETF-rate-new.json'), JSON.stringify([
        { ticker: 'STIP', baseUrl: 'https://blackrock.com/us/individual/products/239450/', asOfDate: '2026-10-12', thirtyDayYield: 0.03299 },
        { ticker: 'TLT', baseUrl: 'https://blackrock.com/us/individual/products/239454/', asOfDate: '2026-10-12', thirtyDayYield: 0.05545 }
    ]));
    writeFileSync(join(dirname(cwd), 'bin/MM-update-common-job.sh'), '#!/usr/bin/bash\nexit 0\n');
    writeFileSync(join(dirname(cwd), 'bin/ETF-facts-update-common-job.sh'), `#!/usr/bin/bash
[ "$1" = "--inputFile" ] || exit 2
[ -s "$2" ] || exit 3
cp "$2" received-facts.csv
`);
    const result = run(cwd, 'job-BlackRockETF-update.sh');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(join(cwd, 'received-facts.csv'), 'utf8'),
        'STIP,https://blackrock.com/us/individual/products/239450/,2026-10-12,0.03299\n' +
        'TLT,https://blackrock.com/us/individual/products/239454/,2026-10-12,0.05545\n');

    for (const input of ['[]', 'invalid JSON']) {
        rmSync(join(cwd, 'received-facts.csv'));
        writeFileSync(join(cwd, 'history/BlackRockETF-rate-new.json'), input);
        const failed = run(cwd, 'job-BlackRockETF-update.sh');
        assert.equal(failed.status, 1);
        assert.match(failed.stderr, /BlackRockETF.*facts input/);
        assert.throws(() => readFileSync(join(cwd, 'received-facts.csv')), /ENOENT/);
        writeFileSync(join(cwd, 'received-facts.csv'), '');
    }
});

test('shared ETF facts job supplies file input and preserves prior facts on scraper failure', t => {
    const cwd = fixture(t, 'BlackRockETF');
    copyFileSync(join(root, 'bin/ETF-facts-update-common-job.sh'),
        join(dirname(cwd), 'bin/ETF-facts-update-common-job.sh'));
    const input = 'STIP,https://blackrock.com/us/individual/products/239450/,2026-10-12,0.03299\n';
    writeFileSync(join(cwd, 'tickerAndUrls.csv'), input);
    const prior = '[{"ticker":"STIP","thirtyDayYield":0.03}]';
    writeFileSync(join(cwd, 'history/BlackRockETF-facts-new.json'), prior);
    writeFileSync(join(cwd, 'node-BlackRockETF-facts-update.js'), `
const fs = require('node:fs');
fs.writeFileSync('received-facts.csv', fs.readFileSync(0, 'utf8'));
console.error('mock scraper failure');
process.exitCode = 7;
`);
    const result = spawnSync('bash', ['../bin/ETF-facts-update-common-job.sh', '--inputFile', 'tickerAndUrls.csv'], {
        cwd, env: { ...process.env, errFile: join(cwd, 'scraper-stderr.txt') }, encoding: 'utf8'
    });
    assert.equal(result.status, 1);
    assert.match(result.stdout, /Facts processScript failed \(status 7 0\)/, result.stderr);
    assert.equal(readFileSync(join(cwd, 'received-facts.csv'), 'utf8'), input);
    assert.match(readFileSync(join(cwd, 'scraper-stderr.txt'), 'utf8'), /mock scraper failure/);
    assert.equal(readFileSync(join(cwd, 'history/BlackRockETF-facts-new.json'), 'utf8'), prior);
});

test('Vanguard hybrid job publishes only the collected batch from files and stops on collector failure', t => {
        const cwd = fixture(t, 'VanguardAdvisorsETF');
        copyFileSync(join(root, 'VanguardAdvisorsETF/job-VanguardAdvisorsETF-update.sh'),
            join(cwd, 'job-VanguardAdvisorsETF-update.sh'));
        writeFileSync(join(cwd, 'node-VanguardAdvisorsETF-hybrid-job.mjs'), `
    import {mkdirSync, writeFileSync} from 'node:fs';
    if (process.env.VANGUARD_TEST_FAIL) throw new Error('provider cooldown');
    const tickers = ['BND','VBIL','VTEB','VTIP'];
    for (const ticker of tickers) {
        mkdirSync('downloads/'+ticker, {recursive:true});
        writeFileSync('downloads/'+ticker+'/'+ticker+'-distributions.json', '[{"amount":0.1}]');
    }
    writeFileSync('history/VanguardAdvisorsETF-facts-new.json', JSON.stringify(tickers.map(ticker => ({ticker,thirtyDayYield:0.04}))));
    `);
        for (const name of ['ETF-facts-update-common-job.sh', 'MM-update-common-job.sh']) {
            writeFileSync(join(dirname(cwd), 'bin', name), `#!/usr/bin/bash
    printf '%s\\n' "$*" >> publish-calls.txt
    `, { mode: 0o755 });
        }
        writeFileSync(join(dirname(cwd), 'bin/ETF-distro-update-common-job.sh'), `#!/usr/bin/bash
    IFS= read -r ticker
    echo "distro:$ticker" >> publish-calls.txt
    `, { mode: 0o755 });
        const result = run(cwd, 'job-VanguardAdvisorsETF-update.sh');
        assert.equal(result.status, 0, result.stderr);
        const calls = readFileSync(join(cwd, 'publish-calls.txt'), 'utf8');
        assert.match(calls, /--injectProcessedJson history\/VanguardAdvisorsETF-facts-new.json/);
        assert.match(calls, /--inputFile history\/VanguardAdvisorsETF-facts-new.json/);
        assert.deepEqual(calls.split('\n').filter(line => line.startsWith('distro:')),
            ['distro:BND', 'distro:VBIL', 'distro:VTEB', 'distro:VTIP']);
        rmSync(join(cwd, 'publish-calls.txt'));
        const failed = run(cwd, 'job-VanguardAdvisorsETF-update.sh', { VANGUARD_TEST_FAIL: '1' });
        assert.notEqual(failed.status, 0);
        assert.match(failed.stderr, /provider cooldown/);
        assert.throws(() => readFileSync(join(cwd, 'publish-calls.txt')), /ENOENT/);
});

const jobParsers = [
    'CPI-dates/job-CPI-dates-update.sh',
    'CPIAUCNS/job-CPIAUCNS-update.sh',
    'CPIAUCSL/job-CPIAUCSL-update.sh',
    'EDGAR-a-CIK/job-1-create-fund-list.sh',
    'EDGAR-a-CIK/job-2-CIK-mapping.sh',
    'EDGAR-a-CIK/job-3-company-map.sh',
    'EDGAR-b-submissions/job-1-retrieve-submissions-files.sh',
    'EDGAR-b-submissions/job-3-update-fiscalYear.sh',
    'EDGAR-b-submissions/job-5-retrieve-submissions-extensions.sh',
    'EDGAR-c-meta/getFinra-data.sh',
    'EDGAR-c-meta/job-5-update-meta.sh',
    'EDGAR-d-MFP-lists/job-create-MFP-lists.sh',
    'EDGAR-d-MFP-lists/job-download-MFP-files.sh',
    'EDGAR-d-MFP-lists/paused-job-create-NCEN-lists.sh',
    'EDGAR-e-MFP-parse/job-1-parse-MFP-files.sh',
    'EDGAR-e-MFP-parse/job-2-ticker-update.sh',
    'EDGAR-e-MFP-parse/job-4-taxation-update.sh',
    'EDGAR-e-MFP-parse/job-5-latest-EDGAR.sh',
    'PaPower/job-PaPower-update.sh',
    'REFCPI/job-REFCPI-update.sh',
    'SAFACTOR/job-SAFACTOR-update.sh',
    'TIPSmeta/job-TIPSmeta-update.sh',
    'VanguardETF/run-Vg-distro-update.sh',
    'bin/Bank-update-common-job.sh',
    'bin/ETF-distro-update-common-job.sh',
    'bin/ETF-facts-update-common-job.sh',
    'bin/FedInvest-update-common-job.sh',
    'bin/MM-update-common-job.sh',
    'lwlots/job-lwlots.sh',
    'wsjTIPS/wsj-update.sh',
    'zcloudPush/job-zcloudPush.sh'
];

function parseJobArgs(file, args) {
    const source = readFileSync(join(root, file), 'utf8');
    const [parser] = source.match(/while \[ -n "\$1" \]; do[\s\S]*?\ndone/);
    return spawnSync('bash', ['-c', `
unset forceRun runWeekends
${parser}
printf 'flags:%s:%s\\n' "$forceRun" "$runWeekends"
`, file, ...args], { encoding: 'utf8' });
}

test('job parsers accept weekend and force flags in either order', () => {
    for (const file of jobParsers) {
        for (const args of [['--runWeekends', '-f'], ['-f', '--runWeekends']]) {
            const result = parseJobArgs(file, args);
            assert.equal(result.status, 0, `${file}: ${result.stderr}`);
            assert.equal(result.stdout, 'flags:true:true\n', file);
            assert.equal(result.stderr, '', file);
        }
        const weekendOnly = parseJobArgs(file, ['--runWeekends']);
        assert.equal(weekendOnly.status, 0, file);
        assert.equal(weekendOnly.stdout, 'flags::true\n', file);
    }
});

test('ignored job options do not consume following flags or option values', () => {
    for (const file of jobParsers) {
        const result = parseJobArgs(file, ['--unsupported', '--runWeekends', '--unsupported', '-f']);
        assert.equal(result.status, 0, `${file}: ${result.stderr}`);
        assert.match(result.stdout, /flags:true:true\n$/, file);
        if (readFileSync(join(root, file), 'utf8').includes('Parameter $1 ignored')) {
            assert.equal((result.stdout.match(/Parameter --unsupported ignored/g) || []).length, 2, file);
        }
    }
    const file = 'EDGAR-c-meta/getFinra-data.sh';
    const source = readFileSync(join(root, file), 'utf8');
    const [parser] = source.match(/while \[ -n "\$1" \]; do[\s\S]*?\ndone/);
    const result = spawnSync('bash', ['-c', `${parser}\nprintf '%s:%s\\n' "$searchFile" "$runDelayHours"`,
        file, '--runWeekends', '--searchFile', '@finra.etf.json', '--runDelay', '7', '-f'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, '@finra.etf.json:7\n');
});

test('weekend override bypasses the weekend gate but not run-delay checks', t => {
    const cwd = fixture(t, 'schedule');
    const recent = join(cwd, 'recent.json');
    writeFileSync(recent, '[]');
    const source = `
unset forceRun runWeekends
for arg in "$@"; do
    case "$arg" in
        -f) forceRun=true ;;
        --runWeekends) runWeekends=true ;;
    esac
done
date() {
    case "$1" in
        +%a) echo Sat ;;
        +%H) echo 18 ;;
        *) command date "$@" ;;
    esac
}
source "${root}bin/skipWeekends.sh"
pubDelayFile=""
pubDelayHours=0
runDelayFile="${recent}"
runDelayHours=24
source "${root}bin/testDelays.sh"
echo reached
`;
    const run = args => spawnSync('bash', ['-c', source, 'schedule', ...args], { encoding: 'utf8' });
    assert.match(run([]).stdout, /Weekend, don't run/);
    assert.match(run(['--runWeekends']).stdout, /Last Run is not yet 24 hours old/);
    assert.equal(run(['--runWeekends', '-f']).stdout, 'reached\n');
    assert.equal(run(['-f']).stdout, 'reached\n');
});

test('Vanguard distribution job forwards the weekend override to its yield job', t => {
    const cwd = fixture(t, 'VanguardETF');
    copyFileSync(join(root, 'VanguardETF/run-Vg-distro-update.sh'), join(cwd, 'run-Vg-distro-update.sh'));
    copyFileSync(join(root, 'bin/skipWeekends.sh'), join(dirname(cwd), 'bin/skipWeekends.sh'));
    writeFileSync(join(cwd, 'node-Vg-distro-update.js'), 'console.log(\'[{"ticker":"VTIP"}]\');');
    writeFileSync(join(dirname(cwd), 'bin/jsonDifferent.sh'), '#!/usr/bin/bash\nexit 1\n', { mode: 0o755 });
    writeFileSync(join(dirname(cwd), 'bin/MM-update-common-job.sh'),
        '#!/usr/bin/bash\nprintf \'%s\\n\' "$@" > forwarded-args.txt\n');
    const commands = join(dirname(cwd), 'commands');
    mkdirSync(commands);
    writeFileSync(join(commands, 'curl'), '#!/usr/bin/bash\nprintf \'{}\\n\'\n', { mode: 0o755 });
    for (const flags of [['--runWeekends'], ['--runWeekends', '-f'], ['-f', '--runWeekends']]) {
        const result = spawnSync('bash', ['run-Vg-distro-update.sh', '--ticker', 'VTIP', ...flags], {
            cwd, env: { ...process.env, PATH: `${commands}:${process.env.PATH}`, errFile: join(cwd, 'node-stderr.txt') },
            encoding: 'utf8'
        });
        assert.equal(result.status, 0, result.stderr);
        const args = readFileSync(join(cwd, 'forwarded-args.txt'), 'utf8').trim().split('\n');
        assert(args.includes('--runWeekends'));
        assert.equal(args.includes('-f'), flags.includes('-f'));
    }
});

function finraFixture(t) {
    const cwd = fixture(t, 'EDGAR-c-meta');
    for (const name of ['getFinra-data.sh', 'job-1-getFinra-mmf.sh', 'job-2-getFinra-etf.sh', 'node-process-finra.js']) {
        copyFileSync(join(root, 'EDGAR-c-meta', name), join(cwd, name));
    }
    for (const name of ['testDelays.sh', 'jsonDifferent.sh']) {
        copyFileSync(join(root, 'bin', name), join(dirname(cwd), 'bin', name));
    }
    mkdirSync(join(dirname(cwd), 'data'));
    const meta = join(dirname(cwd), 'meta.common.sh');
    writeFileSync(meta, readFileSync(meta, 'utf8') + '\nfinraFile="$PWD/../data/finra.json"\n');
    const commands = join(dirname(cwd), 'commands');
    mkdirSync(commands);
    writeFileSync(join(commands, 'curl'), `#!/usr/bin/bash
case "$*" in
    */api/csrf/token*)
        printf 'tools.finra.org\\tTRUE\\t/\\tFALSE\\t0\\tCSRF-TOKEN\\ttest-token\\n' > finra.cookie.jar.txt
        ;;
    *)
        printf '%s\\n' "$*" >> requests.txt
        [ -z "$FINRA_TEST_FAIL" ] || exit 22
        case "$*" in
            *@finra.mmf.json*) ticker=MMF ;;
            *@finra.etf.json*) ticker=ETF ;;
            *) exit 2 ;;
        esac
        printf '[{"ticker":"%s","expenseRatio":0.1,"name":"Fixture fund"}]\\n' "$ticker" > raw.json
        ;;
esac
`, { mode: 0o755 });
    return {
        cwd,
        run: (job, args = [], env = {}) => spawnSync('bash', [job, ...args], {
            cwd, env: {
                ...process.env, PATH: `${commands}:${process.env.PATH}`,
                errFile: join(cwd, 'node-stderr.txt'), ...env
            }, encoding: 'utf8'
        })
    };
}

test('FINRA money-market and ETF jobs have independent delays and unchanged results are throttled', t => {
    const { cwd, run } = finraFixture(t);
    for (const job of ['job-1-getFinra-mmf.sh', 'job-2-getFinra-etf.sh']) {
        const result = run(job, ['--runWeekends']);
        assert.equal(result.status, 0, result.stdout + result.stderr);
        assert.doesNotMatch(result.stdout, /Last Run/);
    }
    const rows = JSON.parse(readFileSync(join(dirname(cwd), 'data/finra.json'), 'utf8'));
    assert.deepEqual(rows.map(row => row.ticker), ['ETF', 'MMF']);
    for (const name of ['finra.mmf.json.last-run', 'finra.etf.json.last-run']) {
        assert.match(readFileSync(join(cwd, name), 'utf8'), /^\d+\n$/);
    }
    const job = 'job-2-getFinra-etf.sh';
    assert.match(run(job).stdout, /Last Run is not yet 24 hours old/);
    const forced = run(job, ['--runWeekends', '-f']);
    assert.equal(forced.status, 0, forced.stdout + forced.stderr);
    assert.match(forced.stdout, /no change/);
    assert.match(run(job).stdout, /Last Run is not yet 24 hours old/);
    assert.equal(readFileSync(join(cwd, 'requests.txt'), 'utf8').trim().split('\n').length, 3);
});

test('failed FINRA retrieval leaves its search eligible for retry', t => {
    const { cwd, run } = finraFixture(t);
    const job = 'job-2-getFinra-etf.sh';
    const failed = run(job, [], { FINRA_TEST_FAIL: '1' });
    assert.equal(failed.status, 1);
    assert.match(failed.stdout, /finra fund search download failed/);
    assert.throws(() => readFileSync(join(cwd, 'finra.etf.json.last-run')), /ENOENT/);
    const retry = run(job);
    assert.equal(retry.status, 0, retry.stdout + retry.stderr);
    assert.doesNotMatch(retry.stdout, /Last Run/);
    assert.match(readFileSync(join(cwd, 'finra.etf.json.last-run'), 'utf8'), /^\d+\n$/);
});
