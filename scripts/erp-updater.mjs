/**
 * ERP Updater: brings a new version from GitHub to this PC, checks it away from the live ERP,
 * and makes it live by itself at night, or at once when the owner says Yes. How it works: docs/erp-updater.md
 *
 *   node erp-updater.mjs           one round (the scheduled task runs this every 15 minutes)
 *   node erp-updater.mjs --now     one round at once, and always say how it ended (desktop shortcut)
 *   node erp-updater.mjs --setup   first time: prepare the check folder and learn the known test failures
 *
 * It runs from its own folder (config.json beside `bin`), never from the version it is checking.
 * It never writes to data/erp.db, never restores a database and never moves a branch backwards.
 */
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN = 60_000;
const WIN = process.platform === 'win32';
export const OWN_FILES = ['erp-updater.mjs', 'erp-updater-window.ps1', 'run-hidden.vbs'];
const sleep = ms => new Promise(done => setTimeout(done, ms));
const short = sha => String(sha).slice(0, 7);

// ---------------------------------------------------------------- rules (no side effects)

/** Which commit should be live next: the newer of this PC and GitHub, or a stop when both have their own work. */
export function pickCandidate({ head, remote, live, headInRemote, remoteInHead }) {
  const sha = head === remote || remoteInHead ? head : headInRemote ? remote : '';
  if (!sha) return { stop: 'diverged' };
  return sha === live ? { none: true } : { sha };
}

/** Hours when nobody works in the ERP: a checked version goes live without a question. */
export const quietHour = hour => hour >= 22 || hour < 6;

/** Changes on this PC that a build would pick up although nobody committed them. `raw` is `git status --porcelain -z`. */
export function openWork(raw) {
  const parts = raw.split('\0'), out = [];
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i]) continue;
    const code = parts[i].slice(0, 2), file = parts[i].slice(3);
    if (/[RC]/.test(code)) i++;                                   // the old name follows a rename
    if (code === '??' ? /^(src|public)\//.test(file) : !/^docs\/|\.md$/i.test(file)) out.push(file);
  }
  return out;
}

/** Files that must never reach the public repository on their own. */
export const privateFiles = files => files.filter(f =>
  /(^|\/)\.env(?!\.example$)|(^|\/)data\/|\.(db|sqlite|bak|pem|key|pfx|xlsx?|docx?|zip|bundle|log)$/i.test(f) && !f.startsWith('src/data/') && !/^scripts\/data\/[^/]+\.json$/.test(f));

/** Failed tests of a vitest JSON report as "file > name", and how many files it ran. */
export function failedTests(report, root) {
  const failed = [], files = report.testResults || [];
  for (const f of files) {
    const file = path.relative(root, f.name).split(path.sep).join('/');
    const bad = (f.assertionResults || []).filter(a => a.status === 'failed');
    for (const a of bad) failed.push(`${file} > ${a.fullName}`);
    if (!bad.length && f.status === 'failed') failed.push(`${file} > (the file did not start)`);
  }
  return { failed, files: files.length };
}

/** Tables that lost rows, and ledger rows nobody posted. */
export function rowProblems(before, after) {
  const out = [];
  for (const [table, n] of Object.entries(before)) if ((after[table] ?? 0) < n) out.push(`${table}: ${n} > ${after[table] ?? 0}`);
  if ('journal_entries' in before && after.journal_entries > before.journal_entries) out.push(`journal_entries: ${before.journal_entries} > ${after.journal_entries}`);
  return out;
}

/** The next free data/backups/pre-deploy-<date><letter> name. */
export function backupName(existing, date) {
  for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
    const name = `pre-deploy-${date}${letter}`;
    if (!existing.includes(name)) return name;
  }
  return `pre-deploy-${date}-${Date.now()}`;
}

export const parseEnv = text => Object.fromEntries(text.split(/\r?\n/)
  .map(l => /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(l)).filter(Boolean).map(m => [m[1], m[2].replace(/^["']|["']$/g, '')]));

/** What a check may know: the public settings of the live ERP, and secrets made up for this one run. */
export function checkEnv(env, liveEnv) {
  const out = {};
  for (const [k, v] of Object.entries(env)) if (!/SECRET|PASSWORD|TOKEN|API_KEY|^SMTP_|^BIOCLOUD_|^ERP_|^NEXT_|^NODE_ENV$/i.test(k)) out[k] = v;
  for (const [k, v] of Object.entries(liveEnv)) if (k.startsWith('NEXT_PUBLIC_')) out[k] = v;
  return { ...out, TOKEN_SECRET: crypto.randomBytes(32).toString('hex'), CSRF_SECRET: crypto.randomBytes(32).toString('hex'), NEXT_DIST_DIR: '.next-check', NEXT_TELEMETRY_DISABLED: '1' };
}

// ---------------------------------------------------------------- what the owner reads

const SAY = {
  diverged: () => 'PC-യിലും GitHub-ലും വേറെ വേറെ പുതിയ മാറ്റങ്ങളുണ്ട്. രണ്ടും ചേർക്കാതെ update ചെയ്യാൻ കഴിയില്ല.\n\nClaude-നോട് പറയുക: "PC-യിലെയും GitHub-ലെയും മാറ്റങ്ങൾ ചേർക്കൂ".',
  branch: b => `PC-യിലെ ERP folder "${b}" എന്ന branch-ലാണ്. അതുകൊണ്ട് update നിർത്തി. Claude-നോട് പറയുക.`,
  open: files => `പുതിയ update ഉണ്ട്. പക്ഷേ PC-യിൽ commit ചെയ്യാത്ത മാറ്റങ്ങളുണ്ട്, അതുകൊണ്ട് നിർത്തി:\n\n${files.slice(0, 8).join('\n')}${files.length > 8 ? `\n… (${files.length})` : ''}\n\nആ പണി തീർത്ത് commit ചെയ്താൽ update താനേ തുടരും.`,
  packages: () => 'ഈ update-ൽ പുതിയ packages ഉണ്ട്. അത് താനേ ചെയ്യില്ല. Claude-നോട് പറയുക: "Packages ഉള്ള update live ആക്കാൻ സഹായിക്കൂ".',
  rights: () => 'Live ERP server Windows-ന്റെ system account-ലാണ് ഓടുന്നത്. Updater-ന് അത് നിർത്താൻ അനുമതിയില്ല.\n\nClaude-നോട് പറയുക: "install-erp-updater.ps1 -Elevated ഓടിക്കൂ".',
  disk: gb => `D: drive-ൽ സ്ഥലം കുറവാണ് (${gb} GB). കുറഞ്ഞത് 8 GB വേണം.`,
  failed: (sha, why) => `പുതിയ update (${short(sha)}) പരിശോധനയിൽ പരാജയപ്പെട്ടു. Live ERP മാറിയിട്ടില്ല.\n\n${why}\n\nഇതിന്റെ ചിത്രം Claude-ന് അയയ്ക്കുക.`,
  ask: (titles, tests) => `പുതിയ ERP update തയ്യാർ. പരിശോധന എല്ലാം ശരിയായി.\n\n${titles.slice(0, 8).map(t => `•  ${t}`).join('\n')}${titles.length > 8 ? `\n•  … (${titles.length})` : ''}\n\nTests: പുതിയ പരാജയം ഇല്ല (${tests})\nDatabase copy: രേഖകൾ കുറഞ്ഞിട്ടില്ല\n\nYes: backup എടുത്ത് ഇപ്പോൾ live ആക്കും. ERP കുറച്ചു മിനിറ്റ് കിട്ടാതിരിക്കാം.\nNo: ഇപ്പോൾ വേണ്ട. രാത്രി 10-ന് ശേഷം താനേ live ആകും.\n\nഇപ്പോൾ live ആക്കട്ടെ?`,
  moved: () => 'പരിശോധനയ്ക്ക് ശേഷം PC-യിലെ code മാറി. അതുകൊണ്ട് live ആക്കിയില്ല. Updater വീണ്ടും പരിശോധിക്കും.',
  backup: why => `Backup എടുക്കാൻ കഴിഞ്ഞില്ല, അതുകൊണ്ട് live ആക്കിയില്ല. Live ERP മാറിയിട്ടില്ല.\n\n${why}`,
  done: (sha, dir) => `പുതിയ ERP live ആയി (${short(sha)}).\n\nBackup: ${dir}\n\nപഴയ പേജ് കണ്ടാൽ Ctrl + F5 അമർത്തുക.`,
  back: (sha, why) => `പുതിയ update (${short(sha)}) live ആക്കിയപ്പോൾ ERP ശരിയായി തുറന്നില്ല. പഴയ version തിരികെ വെച്ചു, അത് പ്രവർത്തിക്കുന്നുണ്ട്. Database തൊട്ടിട്ടില്ല.\n\n${why}\n\nഇതിന്റെ ചിത്രം Claude-ന് അയയ്ക്കുക.`,
  down: (why, log) => `ERP ഇപ്പോൾ തുറക്കുന്നില്ല. പഴയ version തിരികെ വെക്കാനും കഴിഞ്ഞില്ല. Database തൊട്ടിട്ടില്ല.\n\n${why}\n\nഉടൻ PC-യിലെ Claude-നോട് പറയുക: "ERP 3404 തുറക്കുന്നില്ല, ${log} നോക്കൂ".`,
  private: files => `PC-യിലെ commit GitHub-ലേക്ക് അയച്ചില്ല. GitHub repo public ആണ്, ഇവ സ്വകാര്യമാകാം:\n\n${files.slice(0, 8).join('\n')}\n\nClaude-നോട് പറയുക.`,
  push: () => 'PC-യിലെ commit GitHub-ലേക്ക് അയയ്ക്കാൻ കഴിഞ്ഞില്ല. Claude-നോട് പറയുക.',
  night: () => 'രാത്രി 12 മുതൽ 5 വരെ updater പരിശോധിക്കില്ല. രാവിലെ 5-ന് ശേഷം നോക്കുക.',
  offline: () => 'GitHub-ലേക്ക് എത്താൻ കഴിഞ്ഞില്ല. Internet നോക്കുക.',
  started: () => 'പുതിയ update കിട്ടി. പരിശോധന തുടങ്ങി, കുറച്ചു സമയം എടുക്കും. തീർന്നാൽ live ആക്കട്ടെ എന്ന് ചോദിക്കും. രാത്രി 10-ന് ശേഷമാണെങ്കിൽ ചോദിക്കാതെ live ആകും.',
  busy: () => 'Updater ഇപ്പോൾ പണിയിലാണ്. രാത്രി 10-ന് ശേഷം update താനേ live ആകും. ഇപ്പോൾ തന്നെ വേണമെങ്കിൽ കുറച്ചു കഴിഞ്ഞ് ERP Update വീണ്ടും അമർത്തുക.',
  none: () => 'പുതിയ update ഇല്ല. Live ERP ഏറ്റവും പുതിയതാണ്.',
};

// ---------------------------------------------------------------- one round

const statePath = cfg => path.join(cfg.home, 'state.json');
export const readState = cfg => { try { return JSON.parse(fs.readFileSync(statePath(cfg), 'utf8')); } catch { return {}; } };
export function saveState(cfg, state) {
  fs.writeFileSync(`${statePath(cfg)}.tmp`, JSON.stringify(state, null, 2));
  fs.renameSync(`${statePath(cfg)}.tmp`, statePath(cfg));
}

export const gitIn = dir => (...args) => execFileSync('git', ['-C', dir, ...args],
  { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 28, timeout: 5 * MIN, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } });

/**
 * One round. `deps` does the heavy work, so that the rules can be tested without a server:
 * check(sha, state) → { problem } or { tests, known }, ask(text), notice(text), backup(sha) → folder,
 * launch(rebuild), healthy(since) → '' or what is wrong, restoreBuild(sha), rights(), freeGb(), log(text).
 */
export async function round(cfg, deps, { now = false, clock = () => new Date() } = {}) {
  const git = gitIn(cfg.live);
  const is = (...a) => { try { git(...a); return true; } catch { return false; } };
  const state = readState(cfg);
  const save = change => { Object.assign(state, change); saveState(cfg, state); };
  const end = async (result, text, key) => {
    deps.log(key ? `${result}: ${key}` : result);
    // The same thing is said once a day, not every 15 minutes.
    const day = clock().toISOString().slice(0, 10);
    if (text && (now || !key || state.said?.[key] !== day)) {
      if (key) save({ said: { [key]: day } });
      await deps.notice(text);
    }
    return result;
  };
  const originOf = b => `refs/remotes/origin/${b}`;
  const sendBack = async () => {
    const mine = originOf(cfg.localBranch);
    if (!is('rev-parse', '--verify', mine) || !is('merge-base', '--is-ancestor', mine, 'HEAD')) return;
    if (git('rev-parse', mine) === git('rev-parse', 'HEAD')) return;
    const fresh = ['HEAD', '--not', mine, originOf(cfg.remoteBranch)];
    const files = [...new Set(git('log', '--name-only', '--format=', '-z', ...fresh).split(/[\0\n]/).filter(Boolean))];
    const patch = git('log', '-p', '--format=', ...fresh);
    let secrets = {};
    try { secrets = parseEnv(fs.readFileSync(path.join(cfg.live, '.env.local'), 'utf8')); } catch { /* no file, nothing to look for */ }
    const leaked = Object.entries(secrets).filter(([k, v]) => !k.startsWith('NEXT_PUBLIC_') && /SECRET|PASS|TOKEN|KEY/i.test(k) && v.length >= 6 && patch.includes(v)).map(([k]) => `.env.local: ${k}`);
    const bad = [...leaked, ...privateFiles(files)];
    if (bad.length) { await end('not sent', SAY.private(bad), `private ${git('rev-parse', 'HEAD').trim()}`); return; }
    if (is('push', 'origin', `HEAD:refs/heads/${cfg.localBranch}`)) deps.log(`sent ${short(git('rev-parse', 'HEAD'))} to GitHub`);
    else await end('not sent', SAY.push(), 'push');
  };

  if (clock().getHours() < 5) return end('night', now && SAY.night());
  try { git('fetch', '--quiet', 'origin', `+refs/heads/${cfg.remoteBranch}:${originOf(cfg.remoteBranch)}`); } catch { return end('offline', now && SAY.offline()); }
  try { git('fetch', '--quiet', 'origin', `+refs/heads/${cfg.localBranch}:${originOf(cfg.localBranch)}`); } catch { /* the PC branch may not be on GitHub yet */ }
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD').trim();
  if (branch !== cfg.localBranch) return end('branch', SAY.branch(branch), `branch ${branch}`);
  await sendBack();

  const head = git('rev-parse', 'HEAD').trim(), remote = git('rev-parse', originOf(cfg.remoteBranch)).trim();
  const pick = pickCandidate({ head, remote, live: state.live, headInRemote: is('merge-base', '--is-ancestor', head, remote), remoteInHead: is('merge-base', '--is-ancestor', remote, head) });
  if (pick.stop) return end('diverged', SAY.diverged(), `diverged ${head} ${remote}`);
  if (pick.none) return end('none', now && SAY.none());
  const { sha } = pick;
  if (!now && (state.failed?.sha === sha || (state.later?.sha === sha && clock().getTime() < state.later.until))) return end('waiting');

  const open = () => openWork(git('status', '--porcelain', '-z', '--untracked-files=all'));
  if (open().length) return end('open work', SAY.open(open()), `open ${sha}`);
  if (git('diff', '--name-only', state.live, sha, '--', 'package.json', 'package-lock.json').trim()) return end('packages', SAY.packages(), `packages ${sha}`);
  if (!deps.rights()) return end('rights', SAY.rights(), 'rights');
  if (deps.freeGb() < 8) return end('disk', SAY.disk(deps.freeGb()), 'disk');

  if (state.ready?.sha !== sha) {
    deps.log(`checking ${short(sha)}`);
    if (now) void deps.notice(SAY.started());                   // the check goes on while this window is open
    let result;
    try { result = await deps.check(sha, state); } catch (e) { result = { problem: String(e?.message || e) }; }
    if (result.problem) { save({ failed: { sha, why: result.problem } }); return end('failed', SAY.failed(sha, result.problem), `failed ${sha}`); }
    save({ ready: { sha, tests: result.tests, known: result.known }, failed: undefined });
  }

  // `"auto": false` in config.json brings the question back for every update.
  const auto = cfg.auto !== false, quiet = auto && quietHour(clock().getHours());
  if (auto && !quiet && !now) return end('tonight');
  const titles = git('log', '--no-merges', '--format=%s', `${state.live}..${sha}`).split('\n').filter(Boolean);
  if (quiet) deps.log(`going live by itself: ${short(sha)}`);
  else if (!await deps.ask(SAY.ask(titles, state.ready.tests))) { save({ later: { sha, until: clock().getTime() + 240 * MIN } }); return end('later'); }

  // Hours may have passed since the check: go live only with exactly what was checked.
  if (git('rev-parse', 'HEAD').trim() !== head || git('rev-parse', '--abbrev-ref', 'HEAD').trim() !== branch || open().length) return end('moved', SAY.moved());
  let folder;
  try { folder = await deps.backup(state.live); } catch (e) { return end('no backup', SAY.backup(String(e?.message || e))); }
  if (head !== sha) git('merge', '--ff-only', sha);

  const tryLive = async rebuild => { const since = Date.now(); await deps.launch(rebuild); return deps.healthy(since, rebuild); };
  let wrong;
  try { wrong = await tryLive(true); } catch (e) { wrong = String(e?.message || e); }
  if (!wrong) {
    save({ live: sha, known: state.ready.known, ready: undefined, later: undefined, failed: undefined, said: undefined });
    for (const f of OWN_FILES) {                                  // the next round runs the updater of the live version
      const from = path.join(cfg.live, 'scripts', f);
      if (fs.existsSync(from)) fs.copyFileSync(from, path.join(cfg.home, 'bin', f));
    }
    await sendBack();
    return end('live', SAY.done(sha, folder));
  }

  deps.log(`not healthy: ${wrong}; putting ${short(state.live)} back`);
  save({ failed: { sha, why: wrong }, ready: undefined });
  let still;
  try {
    // Build the old version again from its own files. The branch keeps its place, so no commit is lost.
    git('checkout', '--quiet', '--detach', state.live);
    try { still = await tryLive(true); } finally { git('checkout', '--quiet', branch); }
  } catch (e) { still = String(e?.message || e); }
  if (still) try { await deps.restoreBuild(state.live); still = await tryLive(false); } catch (e) { still = String(e?.message || e); }
  return still ? end('down', SAY.down(`${wrong}\n${still}`, deps.logFile)) : end('put back', SAY.back(sha, wrong));
}

// ---------------------------------------------------------------- the heavy work on this PC

function killTree(child) {
  if (!child.pid || child.exitCode !== null) return;
  try { if (WIN) execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); else process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ }
}

const priority = level => { try { os.setPriority(level); } catch { /* not allowed here; only speed is lost */ } };

export function realDeps(cfg) {
  const work = path.join(cfg.home, 'work'), logs = path.join(cfg.home, 'logs'), previous = path.join(cfg.home, 'previous');
  fs.mkdirSync(logs, { recursive: true });
  const logFile = path.join(logs, 'updater.log');
  if (fs.existsSync(logFile) && fs.statSync(logFile).size > 5e6) fs.renameSync(logFile, `${logFile}.old`);
  const log = text => { const line = `[${new Date().toISOString()}] ${text}`; fs.appendFileSync(logFile, `${line}\n`); console.log(line); };
  const need = createRequire(path.join(cfg.live, 'package.json'));
  const liveEnv = () => { try { return parseEnv(fs.readFileSync(path.join(cfg.live, '.env.local'), 'utf8')); } catch { return {}; } };

  /** Runs a program with its output in a file (a server it starts may keep the file open, but not us). */
  const start = (cmd, args, { cwd, env, name }) => {
    const out = fs.openSync(path.join(logs, `${name}.log`), 'w');
    const child = spawn(cmd, args, { cwd, env, windowsHide: true, detached: !WIN, stdio: ['ignore', out, out] });
    fs.closeSync(out);
    return child;
  };
  const run = (cmd, args, opts) => new Promise(done => {
    const child = start(cmd, args, opts);
    const timer = setTimeout(() => { killTree(child); done(-1); }, opts.timeout || 30 * MIN);
    child.on('error', e => { clearTimeout(timer); log(`${opts.name}: ${e.message}`); done(-2); });
    child.on('exit', code => { clearTimeout(timer); done(code ?? -3); });
  });
  const tail = name => { try { return fs.readFileSync(path.join(logs, `${name}.log`), 'utf8').replace(/\x1b\[[0-9;]*m/g, '').trim().split(/\r?\n/).slice(-6).join('\n').slice(-600); } catch { return ''; } };
  const get = async (url, headers) => { try { const r = await fetch(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(20_000) }); return { code: r.status, body: await r.text() }; } catch { return { code: 0, body: '' }; } };

  const rows = async file => {
    const SQL = await need('sql.js')();
    const db = new SQL.Database(fs.readFileSync(file));
    try {
      const names = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")[0]?.values.map(r => r[0]) || [];
      const ok = db.exec('PRAGMA integrity_check')[0].values[0][0] === 'ok';
      const user = names.includes('erp_users') ? db.exec("SELECT username FROM erp_users WHERE status = 'Active' LIMIT 1")[0]?.values[0][0] : null;
      return { ok, user, counts: Object.fromEntries(names.map(n => [n, db.exec(`SELECT COUNT(*) FROM "${n.replaceAll('"', '""')}"`)[0].values[0][0]])) };
    } finally { db.close(); }
  };

  const prepare = async sha => {
    const git = gitIn(cfg.live);
    if (!fs.existsSync(path.join(work, '.git'))) { git('worktree', 'prune'); git('worktree', 'add', '--detach', '--force', work, sha); }
    const inWork = gitIn(work);
    inWork('checkout', '--quiet', '--force', '--detach', sha);
    inWork('clean', '-fdq', '--', 'src', 'public', 'scripts');
    // Tests copy this one again for every run; the live file is only ever read.
    fs.mkdirSync(path.join(work, 'data'), { recursive: true });
    fs.copyFileSync(path.join(cfg.live, 'data', 'erp.db'), path.join(work, 'data', 'erp.db'));
    const env = checkEnv(process.env, liveEnv());
    // The very packages the live ERP runs with. A version that needs others is stopped before it gets here.
    const packages = dir => path.join(dir, 'node_modules'), id = path.join(packages(cfg.live), '.package-lock.json');
    const mark = path.join(packages(work), '.erp-updater'), hash = crypto.createHash('sha256').update(fs.readFileSync(id)).digest('hex');
    if (!fs.existsSync(mark) || fs.readFileSync(mark, 'utf8') !== hash) {
      log('copying the packages');
      fs.rmSync(packages(work), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
      fs.cpSync(packages(cfg.live), packages(work), { recursive: true, verbatimSymlinks: true });
      fs.writeFileSync(mark, hash);
    }
    return env;
  };

  const test = async (env, only = []) => {
    const out = path.join(logs, 'tests.json');
    fs.rmSync(out, { force: true });
    await run(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--reporter=json', `--outputFile=${out}`, ...only], { cwd: work, env, name: 'tests', timeout: 150 * MIN });
    if (!fs.existsSync(out)) throw new Error(`Tests did not finish\n${tail('tests')}`);
    return failedTests(JSON.parse(fs.readFileSync(out, 'utf8')), fs.realpathSync(work));
  };
  const testFiles = () => fs.readdirSync(path.join(work, 'src', '__tests__'), { recursive: true }).filter(f => /\.(test|spec)\.tsx?$/.test(f)).length;
  const allTests = async env => {
    const first = await test(env);
    // Vitest can skip whole files when the PC is busy and still finish.
    if (first.files < testFiles()) throw new Error(`Tests: ${first.files} / ${testFiles()} files`);
    return first.failed;
  };

  const fileOf = t => t.split(' > ')[0];
  /** A busy PC can fail a test once; a real fault fails again. */
  const twice = async (env, failed) => {
    if (!failed.length) return failed;
    const again = new Set((await test(env, [...new Set(failed.map(fileOf))])).failed);
    return failed.filter(t => again.has(t));
  };

  const tryCopy = async env => {
    const copy = path.join(cfg.home, 'copy'), base = `http://127.0.0.1:${cfg.checkPort}`;
    fs.rmSync(copy, { recursive: true, force: true });
    fs.mkdirSync(copy, { recursive: true });
    const file = path.join(copy, 'erp.db');
    fs.copyFileSync(path.join(work, 'data', 'erp.db'), file);
    const before = await rows(file);
    if ((await get(`${base}/api/health`)).code) throw new Error(`Port ${cfg.checkPort} is in use`);
    const server = start(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(cfg.checkPort)], { cwd: work, env: { ...env, ERP_DATA_DIR: copy }, name: 'copy' });
    server.on('error', () => {});
    try {
      let health = { code: 0, body: '' };
      for (const stop = Date.now() + 3 * MIN; Date.now() < stop && health.code !== 200; await sleep(1000)) {
        if (server.exitCode !== null) break;
        health = await get(`${base}/api/health`);
      }
      if (health.code !== 200) return `ERP copy did not open\n${tail('copy')}`;
      const sign = `${before.user}:${Date.now() + 15 * MIN}:${crypto.randomBytes(12).toString('hex')}`;
      const token = Buffer.from(`${sign}:${crypto.createHmac('sha256', env.TOKEN_SECRET).update(sign).digest('hex')}`).toString('base64');
      for (const [url, codes, headers] of [['/', [200]], ['/api/projects/finance', [401, 403]], ['/api/data?table=employees', [200], { Authorization: `Bearer ${token}` }]]) {
        const { code } = await get(base + url, headers);
        if (!codes.includes(code)) return `${url} > ${code}`;
      }
      await sleep(cfg.waitMs);                                    // the daily jobs start within the first five minutes
      if ((await get(`${base}/api/health`)).code !== 200) return `ERP copy stopped\n${tail('copy')}`;
      const after = await rows(file);
      const lost = rowProblems(before.counts, after.counts);
      return !after.ok ? 'Database copy: integrity' : lost.length ? `Database copy:\n${lost.join('\n')}` : '';
    } finally {
      killTree(server);
      await sleep(1500);
      fs.rmSync(copy, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
    }
  };

  const check = async (sha, state) => {
    priority(os.constants.priority.PRIORITY_BELOW_NORMAL);        // staff keep working on the live ERP meanwhile
    try {
      const env = await prepare(sha);
      const node = (file, args, name) => run(process.execPath, [file, ...args], { cwd: work, env, name });
      if (await node('node_modules/typescript/bin/tsc', ['--noEmit'], 'types')) return { problem: `Type check\n${tail('types')}` };
      if (await node('node_modules/next/dist/bin/next', ['build'], 'build')) return { problem: `Build\n${tail('build')}` };
      const known = new Set(state.known || []);
      const failed = await allTests(env);
      let fresh = await twice(env, failed.filter(t => !known.has(t)));
      if (fresh.length) {
        // Some tests read the records, and records change every day: a test that fails in the live version too is not the update's fault.
        gitIn(work)('checkout', '--quiet', '--force', '--detach', state.live);
        const files = [...new Set(fresh.map(fileOf))].filter(f => fs.existsSync(path.join(work, f)));
        for (const t of files.length ? (await test(env, files)).failed : []) known.add(t);
        gitIn(work)('checkout', '--quiet', '--force', '--detach', sha);
        fresh = fresh.filter(t => !known.has(t));
      }
      if (fresh.length) return { problem: `Tests:\n${fresh.slice(0, 6).join('\n')}${fresh.length > 6 ? `\n… (${fresh.length})` : ''}` };
      const problem = await tryCopy(env);
      const still = failed.filter(t => known.has(t));
      return problem ? { problem } : { tests: `${still.length} പഴയത്`, known: still };
    } finally {
      fs.rmSync(path.join(work, 'data'), { recursive: true, force: true });
      priority(os.constants.priority.PRIORITY_NORMAL);
    }
  };

  /** The words go through a file: commit titles never become part of a command line. */
  const window = async (text, ask) => {
    const file = path.join(cfg.home, 'message.json');
    fs.writeFileSync(file, JSON.stringify({ text, ask, title: 'FAC 360 ERP Updater' }), 'utf8');
    log(ask ? 'asking the owner' : `message: ${text.split('\n')[0]}`);
    return await run(cfg.window[0], [...cfg.window.slice(1), file], { cwd: cfg.home, env: process.env, name: 'window', timeout: 13 * 60 * MIN }) === 6;
  };

  return {
    log, logFile, check,
    ask: text => window(text, true),
    notice: text => window(text, false),
    freeGb: () => { const s = fs.statfsSync(cfg.home); return Math.floor(s.bavail * s.bsize / 1e9); },
    /** False when the live server belongs to another Windows account and could not be stopped by the launcher. */
    rights() {
      if (!WIN) return true;
      try {
        const line = execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8', windowsHide: true }).split('\n').find(l => new RegExp(`:${cfg.livePort}\\s+\\S+\\s+LISTENING`).test(l));
        const pid = Number(line?.trim().split(/\s+/).at(-1));
        if (pid) process.kill(pid, 0);
        return true;
      } catch (e) { return e.code !== 'EPERM'; }
    },
    async backup(liveSha) {
      const root = path.join(cfg.live, 'data', 'backups'), from = path.join(cfg.live, 'data', 'erp.db');
      fs.mkdirSync(root, { recursive: true });
      const d = new Date(), date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const folder = path.join(root, backupName(fs.readdirSync(root), date));
      fs.mkdirSync(folder);
      fs.copyFileSync(from, path.join(folder, 'erp.db'));
      if (!(await rows(path.join(folder, 'erp.db'))).ok) throw new Error('integrity');
      // The running build, for the case that even a rebuild of the old version fails. Only the last one is kept.
      fs.rmSync(previous, { recursive: true, force: true });
      const live = path.join(cfg.live, '.next');
      fs.cpSync(live, path.join(previous, liveSha), { recursive: true, filter: f => !/^(cache|dev)([\\/]|$)/.test(path.relative(live, f)) });
      log(`backup ${folder}`);
      return folder;
    },
    async launch(rebuild) {
      const code = await run(cfg.launcher[0], [...cfg.launcher.slice(1), ...(rebuild ? ['-Rebuild'] : [])], { cwd: cfg.live, env: process.env, name: 'launcher', timeout: 30 * MIN });
      log(`launcher ended with ${code}`);
    },
    async healthy(since, rebuilt) {
      const base = `http://127.0.0.1:${cfg.livePort}`;
      let why = 'no answer';
      for (const stop = Date.now() + cfg.healthMs; Date.now() < stop; await sleep(3000)) {
        const { code, body } = await get(`${base}/api/health`);
        if (code !== 200) { why = code ? `/api/health > ${code}` : 'no answer'; continue; }
        // An old server that was never stopped answers too: only one started after `since` counts.
        if (JSON.parse(body).uptimeSec * 1000 > Date.now() - since + 2000) { why = 'the old server is still running'; continue; }
        if (rebuilt && fs.statSync(path.join(cfg.live, '.next', 'BUILD_ID'), { throwIfNoEntry: false })?.mtimeMs < since) return 'the build is not new';
        for (const [url, codes] of [['/', [200]], ['/api/projects/finance', [401, 403]]]) {
          const r = await get(base + url);
          if (!codes.includes(r.code)) return `${url} > ${r.code}`;
        }
        return '';
      }
      return `${why}\n${tail('launcher')}`;
    },
    async restoreBuild(liveSha) {
      if ((await get(`http://127.0.0.1:${cfg.livePort}/api/health`)).code) throw new Error('port is taken');
      const live = path.join(cfg.live, '.next');
      if (fs.existsSync(live)) fs.renameSync(live, path.join(cfg.live, `.next.stale-${Date.now()}`));
      fs.cpSync(path.join(previous, liveSha), live, { recursive: true });
      log('old build copied back');
    },
    async setup() {
      const sha = gitIn(cfg.live)('rev-parse', 'HEAD').trim();
      log(`learning the known test failures of ${short(sha)}`);
      priority(os.constants.priority.PRIORITY_BELOW_NORMAL);
      const env = await prepare(sha);
      const known = await twice(env, await allTests(env));
      fs.rmSync(path.join(work, 'data'), { recursive: true, force: true });
      saveState(cfg, { live: sha, known });
      log(`ready: live ${short(sha)}, ${known.length} known test failures`);
    },
  };
}

/** One updater at a time. A lock left by a restart of the PC is taken over. */
export function lock(cfg) {
  const file = path.join(cfg.home, 'lock');
  try {
    const pid = Number(fs.readFileSync(file, 'utf8'));
    if (pid && pid !== process.pid) try { process.kill(pid, 0); return null; } catch (e) { if (e.code === 'EPERM') return null; }
  } catch { /* no lock */ }
  fs.writeFileSync(file, String(process.pid));
  return () => fs.rmSync(file, { force: true });
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(self)) {
  const home = path.dirname(path.dirname(self));
  const cfg = { ...JSON.parse(fs.readFileSync(path.join(home, 'config.json'), 'utf8').replace(/^\uFEFF/, '')), home };
  const unlock = lock(cfg);
  const deps = realDeps(cfg);
  if (!unlock) { if (process.argv.includes('--now')) await deps.notice(SAY.busy()); process.exit(0); }
  try {
    if (process.argv.includes('--setup')) await deps.setup();
    else if (!readState(cfg).live) { deps.log('not set up yet: run with --setup'); process.exitCode = 1; }
    else await round(cfg, deps, { now: process.argv.includes('--now') });
  } catch (e) { deps.log(`error: ${e?.stack || e}`); process.exitCode = 1; } finally { unlock(); }
}
