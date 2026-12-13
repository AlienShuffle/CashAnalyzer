import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../../', import.meta.url));

function runController(t, args) {
    const home = mkdtempSync(join(tmpdir(), 'job-control-'));
    t.after(() => rmSync(home, { recursive: true, force: true }));
    const cwd = join(home, 'CashAnalyzer');
    const bin = join(home, 'bin');
    mkdirSync(join(cwd, 'log'), { recursive: true });
    mkdirSync(join(cwd, 'a'));
    mkdirSync(join(cwd, 'b'));
    mkdirSync(bin);
    copyFileSync(join(root, 'job-control.sh'), join(cwd, 'job-control.sh'));
    writeFileSync(join(cwd, 'log/cash-analyzer-jobs.log'), 'previous log\n');
    writeFileSync(join(bin, 'logrotate'),
        '#!/bin/bash\nmv "$HOME/CashAnalyzer/log/cash-analyzer-jobs.log" "$HOME/CashAnalyzer/log/cash-analyzer-jobs.log.1"\n',
        { mode: 0o755 });
    writeFileSync(join(bin, 'sleep'), '#!/bin/bash\nkill -TERM "$PPID"\n', { mode: 0o755 });
    writeFileSync(join(cwd, 'a/job-fail.sh'), '#!/bin/bash\nexit 7\n', { mode: 0o755 });
    writeFileSync(join(cwd, 'b/job-success.sh'),
        '#!/bin/bash\nprintf "success args: %s %s\\n" "$1" "$2"\n', { mode: 0o755 });

    const result = spawnSync('bash', ['job-control.sh', ...args], {
        cwd, env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}` },
        encoding: 'utf8', timeout: 10000
    });
    assert.equal(result.signal, 'SIGTERM', result.stderr);
    return {
        log: readFileSync(join(cwd, 'log/cash-analyzer-jobs.log'), 'utf8'),
        rotated: readFileSync(join(cwd, 'log/cash-analyzer-jobs.log.1'), 'utf8')
    };
}

test('logs original arguments and child failures after rotation, then runs the next job', t => {
    const { log, rotated } = runController(t, ['--sleep', '1m', '--runWeekends', '-f', '--note=two words']);
    assert.equal(rotated, 'previous log\n');
    assert.match(log, /Arguments: --sleep 1m --runWeekends -f --note=two\\ words/);
    assert.match(log, /ERROR: a\/job-fail\.sh exited with status 7 @ /);
    assert.match(log, /Running b\/job-success\.sh[\s\S]*success args: --runWeekends -f/);
    assert.doesNotMatch(log, /ERROR: b\/job-success\.sh/);
    assert.match(log, /sleep 1m @ /);
});

test('logs an invocation with no arguments', t => {
    const { log } = runController(t, []);
    assert.match(log, /Arguments: \(none\)/);
    assert.match(log, /sleep 60m @ /);
});
