// @vitest-environment node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backupName, checkEnv, failedTests, openWork, pickCandidate, privateFiles, quietHour, readState, round, rowProblems, saveState } from '../../scripts/erp-updater.mjs';

// Real git round tests take well over the repo's 20s default on Windows.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

describe('ERP updater rules', () => {
  it('takes the newer side and stops when both sides have their own work', () => {
    const at = { head: 'a', remote: 'b', live: 'a', headInRemote: false, remoteInHead: false };
    expect(pickCandidate({ ...at, headInRemote: true })).toEqual({ sha: 'b' });
    expect(pickCandidate({ ...at, live: 'c', remoteInHead: true })).toEqual({ sha: 'a' });
    expect(pickCandidate({ ...at, remote: 'a' })).toEqual({ none: true });
    expect(pickCandidate(at)).toEqual({ stop: 'diverged' });
  });
  it('sees uncommitted work that a build would pick up, not notes', () => {
    expect(openWork(' M src/a.ts\0?? src/new.tsx\0?? notes.txt\0 M docs/x.md\0R  src/b.ts\0src/old.ts\0')).toEqual(['src/a.ts', 'src/new.tsx', 'src/b.ts']);
  });
  it('keeps private files off GitHub', () => {
    expect(privateFiles(['.env.local', '.env.example', 'data/erp.db', 'x/plan.xlsx', 'src/data/nav.ts', 'src/a.ts'])).toEqual(['.env.local', 'data/erp.db', 'x/plan.xlsx']);
  });
  it('reports lost rows and ledger rows nobody posted', () => {
    expect(rowProblems({ a: 2, b: 1, journal_entries: 3 }, { a: 1, b: 5, journal_entries: 4 })).toEqual(['a: 2 > 1', 'journal_entries: 3 > 4']);
    expect(rowProblems({ gone: 0, b: 1 }, { b: 1 })).toEqual([]);
  });
  it('names failed tests by file, also a file that did not start', () => {
    const root = path.resolve('/w');
    expect(failedTests({ testResults: [
      { name: path.join(root, 'src', 'a.test.ts'), status: 'failed', assertionResults: [{ status: 'failed', fullName: 'one' }, { status: 'passed', fullName: 'two' }] },
      { name: path.join(root, 'src', 'b.test.ts'), status: 'failed', assertionResults: [] }] }, root)).toEqual({ failed: ['src/a.test.ts > one', 'src/b.test.ts > (the file did not start)'], files: 2 });
  });
  it('gives a check none of the live secrets', () => {
    const env = checkEnv({ PATH: 'p', SMTP_HOST: 'mail', TOKEN_SECRET: 'live' }, { TOKEN_SECRET: 'live', SMTP_PASSWORD: 'x', NEXT_PUBLIC_APP_URL: 'http://erp' });
    expect(env).toMatchObject({ PATH: 'p', NEXT_PUBLIC_APP_URL: 'http://erp' });
    expect(env.TOKEN_SECRET).not.toBe('live');
    expect(env).not.toHaveProperty('SMTP_HOST');
    expect(env).not.toHaveProperty('SMTP_PASSWORD');
  });
  it('never reuses a backup folder', () => {
    expect(backupName(['pre-deploy-2027-01-01a'], '2027-01-01')).toBe('pre-deploy-2027-01-01b');
  });
});

describe('ERP updater round', () => {
  let dir: string, live: string, cloud: string, cfg: any, first: string;
  const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const commit = (cwd: string, file: string, text: string, title: string) => {
    fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    fs.writeFileSync(path.join(cwd, file), text);
    git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', title);
    return git(cwd, 'rev-parse', 'HEAD');
  };
  const push = () => git(cloud, 'push', '-q', 'origin', 'HEAD:cloud');
  const deps = (over = {}) => ({
    log: () => {}, logFile: 'log', rights: () => true, freeGb: () => 50,
    check: vi.fn(async () => ({ tests: '0', known: ['old'] })), ask: vi.fn(async () => true), notice: vi.fn(async (_text: string) => {}),
    backup: vi.fn(async () => 'backup-folder'), launch: vi.fn(async (_rebuild: boolean) => {}), healthy: vi.fn(async () => ''), restoreBuild: vi.fn(async () => {}), ...over,
  });
  // The owner pressed ERP Update during the day.
  const day = { now: true, clock: () => new Date(2027, 0, 5, 10) };
  const at = (hour: number) => ({ clock: () => new Date(2027, 0, 5, hour) });
  const head = () => git(live, 'rev-parse', 'HEAD');

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-updater-'));
    live = path.join(dir, 'live'); cloud = path.join(dir, 'cloud');
    execFileSync('git', ['init', '-q', '--bare', path.join(dir, 'hub')]);
    execFileSync('git', ['init', '-q', '-b', 'pc', live]);
    git(live, 'remote', 'add', 'origin', path.join(dir, 'hub'));
    first = commit(live, 'src/a.ts', '1', 'first');
    git(live, 'push', '-q', 'origin', 'pc', 'pc:cloud');
    execFileSync('git', ['clone', '-q', '-b', 'cloud', path.join(dir, 'hub'), cloud], { stdio: 'ignore' });
    cfg = { home: path.join(dir, 'home'), live, remoteBranch: 'cloud', localBranch: 'pc' };
    fs.mkdirSync(path.join(cfg.home, 'bin'), { recursive: true });
    saveState(cfg, { live: first, known: [] });
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

  it('does nothing when nothing is new', async () => {
    const d = deps();
    expect(await round(cfg, d, at(10))).toBe('none');
    expect(d.notice).not.toHaveBeenCalled();
  });
  it('checks, asks, backs up, goes live and sends the PC branch to GitHub', async () => {
    const sha = commit(cloud, 'src/a.ts', '2', 'New form'); push();
    const d = deps();
    expect(await round(cfg, d, day)).toBe('live');
    expect(head()).toBe(sha);
    expect(String((d.ask.mock.calls as unknown[][])[0][0])).toContain('New form');
    expect(d.launch).toHaveBeenCalledWith(true);
    expect(readState(cfg)).toMatchObject({ live: sha, known: ['old'] });
    expect(git(path.join(dir, 'hub'), 'rev-parse', 'pc')).toBe(sha);
    expect(await round(cfg, d, day)).toBe('none');
  });
  it('checks by day without a window and goes live by itself at night', async () => {
    const sha = commit(cloud, 'src/a.ts', '2', 'New'); push();
    const d = deps();
    expect(await round(cfg, d, at(10))).toBe('tonight');
    expect(head()).toBe(first);
    expect(d.notice).not.toHaveBeenCalled();
    expect(await round(cfg, d, at(22))).toBe('live');
    expect(d.ask).not.toHaveBeenCalled();
    expect(d.check).toHaveBeenCalledTimes(1);
    expect(d.backup).toHaveBeenCalledTimes(1);
    expect(head()).toBe(sha);
    expect([5, 6, 21, 22, 0].map(quietHour)).toEqual([true, false, false, true, true]);
  });
  it('keeps the old version when a night update fails its check or does not open', async () => {
    commit(cloud, 'src/a.ts', '2', 'Broken'); push();
    const bad = deps({ check: vi.fn(async () => ({ problem: 'Build' })) });
    expect(await round(cfg, bad, at(22))).toBe('failed');
    expect(bad.launch).not.toHaveBeenCalled();
    commit(cloud, 'src/a.ts', '3', 'Does not open'); push();
    let opened = 0;
    expect(await round(cfg, deps({ healthy: vi.fn(async () => (opened++ ? '' : 'no answer')) }), at(23))).toBe('put back');
    expect(readState(cfg).live).toBe(first);
  });
  it('asks at any hour when the owner turned the automatic update off', async () => {
    commit(cloud, 'src/a.ts', '2', 'New'); push();
    const d = deps({ ask: vi.fn(async () => false) });
    expect(await round({ ...cfg, auto: false }, d, at(22))).toBe('later');
    expect(d.ask).toHaveBeenCalledTimes(1);
  });
  it('changes nothing on No, waits four hours, and does not check again', async () => {
    commit(cloud, 'src/a.ts', '2', 'New'); push();
    const d = deps({ ask: vi.fn(async () => false) });
    expect(await round(cfg, d, day)).toBe('later');
    expect(head()).toBe(first);
    expect(d.backup).not.toHaveBeenCalled();
    expect(await round(cfg, d, at(10))).toBe('waiting');
    expect(await round(cfg, d, { now: true, ...at(15) })).toBe('later');
    expect(d.check).toHaveBeenCalledTimes(1);
  });
  it('never asks about a version that failed its check, and says so once', async () => {
    commit(cloud, 'src/a.ts', '2', 'Broken'); push();
    const d = deps({ check: vi.fn(async () => ({ problem: 'Build' })) });
    expect(await round(cfg, d, day)).toBe('failed');
    expect(await round(cfg, d, at(10))).toBe('waiting');
    expect(d.ask).not.toHaveBeenCalled();
    expect(d.notice.mock.calls.filter(([text]) => text.includes('Build'))).toHaveLength(1);
    expect(head()).toBe(first);
  });
  it('stops at uncommitted work, new packages, missing rights and at night', async () => {
    commit(cloud, 'src/a.ts', '2', 'New'); push();
    const d = deps();
    fs.writeFileSync(path.join(live, 'src', 'mine.ts'), 'x');
    expect(await round(cfg, d, day)).toBe('open work');
    fs.rmSync(path.join(live, 'src', 'mine.ts'));
    expect(await round(cfg, deps({ rights: () => false }), day)).toBe('rights');
    expect(await round(cfg, d, { clock: () => new Date(2027, 0, 5, 2) })).toBe('night');
    commit(cloud, 'package.json', '{}', 'Package'); push();
    expect(await round(cfg, d, day)).toBe('packages');
    expect(d.check).not.toHaveBeenCalled();
    expect(head()).toBe(first);
  });
  it('does not go live when the code changed while the question was open', async () => {
    commit(cloud, 'src/a.ts', '2', 'New'); push();
    const d = deps({ ask: vi.fn(async () => { fs.writeFileSync(path.join(live, 'src', 'a.ts'), 'typing'); return true; }) });
    expect(await round(cfg, d, day)).toBe('moved');
    expect(d.launch).not.toHaveBeenCalled();
    expect(fs.readFileSync(path.join(live, 'src', 'a.ts'), 'utf8')).toBe('typing');
  });
  it('does not go live without a backup', async () => {
    commit(cloud, 'src/a.ts', '2', 'New'); push();
    const d = deps({ backup: vi.fn(async () => { throw new Error('disk'); }) });
    expect(await round(cfg, d, day)).toBe('no backup');
    expect(d.launch).not.toHaveBeenCalled();
    expect(head()).toBe(first);
  });
  it('builds the old version again when the new one does not open, and loses no commit', async () => {
    const sha = commit(cloud, 'src/a.ts', '2', 'New'); push();
    const built: string[] = [];
    const d = deps({ launch: vi.fn(async () => { built.push(fs.readFileSync(path.join(live, 'src', 'a.ts'), 'utf8')); }), healthy: vi.fn(async () => (built.length === 1 ? 'no answer' : '')) });
    expect(await round(cfg, d, day)).toBe('put back');
    expect(built).toEqual(['2', '1']);
    expect(git(live, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('pc');
    expect(head()).toBe(sha);
    expect(readState(cfg).live).toBe(first);
    expect(await round(cfg, d, at(10))).toBe('waiting');
  });
  it('copies the old build back when a rebuild fails too', async () => {
    commit(cloud, 'src/a.ts', '2', 'New'); push();
    const d = deps(); d.healthy = vi.fn(async () => (d.restoreBuild.mock.calls.length ? '' : 'no answer'));
    expect(await round(cfg, d, day)).toBe('put back');
    expect(d.launch.mock.calls).toEqual([[true], [true], [false]]);
  });
  it('sends commits of the PC to GitHub, but not private files or a live secret', async () => {
    fs.writeFileSync(path.join(live, '.gitignore'), '.env.local\n');
    fs.writeFileSync(path.join(live, '.env.local'), 'TOKEN_SECRET=very-long-secret\n');
    const ok = commit(live, 'src/b.ts', 'b', 'PC work');
    const d = deps({ ask: vi.fn(async () => false) });
    await round(cfg, d, at(10));
    expect(git(path.join(dir, 'hub'), 'rev-parse', 'pc')).toBe(ok);
    commit(live, 'src/c.ts', 'const s = "very-long-secret"', 'Oops');
    commit(live, 'src/c.ts', 'const s = 1', 'Removed, still in the history');
    await round(cfg, d, at(10));
    expect(git(path.join(dir, 'hub'), 'rev-parse', 'pc')).toBe(ok);
    expect(d.notice.mock.calls.at(-1)![0]).toContain('TOKEN_SECRET');
    expect(d.notice.mock.calls.at(-1)![0]).not.toContain('very-long-secret');
  });
  it('stops when the PC and GitHub both have new work', async () => {
    commit(live, 'src/b.ts', 'b', 'PC'); commit(cloud, 'src/c.ts', 'c', 'Cloud'); push();
    expect(await round(cfg, deps(), day)).toBe('diverged');
  });
});
