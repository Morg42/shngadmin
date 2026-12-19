/**
 * On-demand before/after comparison of the pages per display mode.
 *
 *   npm run test:visual -- [--base <ref>] [--head <ref>] [playwright options]
 *
 * --base  "before" side, any git ref, default `develop`
 * --head  "after" side, any git ref, default the working tree with uncommitted changes
 *
 * Further options go to Playwright, e.g. `--grep items`. Both sides run today's
 * spec, mock and fixtures; only the app code comes from the refs. Images and the
 * HTML report are written to visual-results/.
 *
 * Exit code: 0 no differences, 1 differences or pages not comparable, 2 error.
 */
import { execFileSync, spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { MODES, type Outcome, type Side, type VisualEnv } from '../e2e/visual/contract.mts';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'visual-results');
const VERSION_FILE = 'src/app/git-version.auto.ts';
const SIDES: readonly Side[] = ['before', 'after'];
/** Set to compare identical app code, to check that rendering is stable. */
const ALLOW_IDENTICAL = process.env['VISUAL_ALLOW_IDENTICAL'] === '1';
const SERVER_TIMEOUT_MS = 300_000;

/** App code of one side, materialized in its own directory. */
interface Source {
  side: Side;
  dir: string;
  /** Commit shown in the report. */
  label: string;
}

const children = new Set<ChildProcess>();
const worktrees: string[] = [];
let work: string | undefined;
let interrupted = false;

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

/** Short hash, date and subject of a commit. */
function describe(ref: string): string {
  return git('log', '-1', '--date=format:%Y-%m-%d %H:%M', '--format=%h  %ad  %s', ref, '--');
}

/** Splits the arguments into the two refs and the rest, which is passed to Playwright. */
function parseArgs(args: string[]): { base: string; head?: string; rest: string[] } {
  const refs: { base: string; head?: string } = { base: 'develop' };
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const [option, inline] = args[i].split(/=(.*)/s);
    if (option !== '--base' && option !== '--head') {
      rest.push(args[i]);
      continue;
    }
    const value = inline ?? args[++i];
    if (!value) {
      throw new Error(`${option} needs a git ref`);
    }
    refs[option === '--base' ? 'base' : 'head'] = value;
  }
  return { ...refs, rest };
}

/** Puts the app code of a ref, or of the working tree if undefined, into a directory. */
function materialize(side: Side, dir: string, ref: string | undefined): Source {
  if (ref !== undefined) {
    const commit = git('rev-parse', '--verify', `${ref}^{commit}`);
    git('worktree', 'add', '--detach', dir, commit);
    worktrees.push(dir);
    return { side, dir, label: describe(commit) };
  }
  for (const file of git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split(
    '\0',
  )) {
    if (file && existsSync(join(ROOT, file))) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      copyFileSync(join(ROOT, file), join(dir, file));
    }
  }
  const dirty = git('status', '--porcelain') ? ' plus uncommitted changes' : '';
  return { side, dir, label: `working tree on ${describe('HEAD')}${dirty}` };
}

/** Hash over everything that goes into the app build. */
function appHash(dir: string): string {
  const hash = createHash('sha256');
  const files = readdirSync(join(dir, 'src'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .filter((file) => !/^src\/testing\/|\.spec\.ts$|git-version\.auto\.ts$/.test(file));
  for (const file of [...files, 'angular.json', 'package-lock.json', 'tsconfig.json'].sort()) {
    hash.update(`${file}\0`).update(readFileSync(join(dir, file)));
  }
  return hash.digest('hex');
}

/** Runs a child in its own process group, so that cleanup can stop it with its children. */
function start(command: string, args: string[], options: SpawnOptions): ChildProcess {
  if (interrupted) {
    throw new Error('interrupted');
  }
  const child = spawn(command, args, { ...options, detached: true });
  children.add(child);
  child.on('exit', () => children.delete(child));
  return child;
}

function finished(child: ChildProcess): Promise<number> {
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

/** Uses the installed packages if the side has the same lock file, else installs its own. */
async function installPackages({ side, dir }: Source): Promise<void> {
  const lock = 'package-lock.json';
  if (readFileSync(join(dir, lock)).equals(readFileSync(join(ROOT, lock)))) {
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'), 'dir');
    return;
  }
  console.log(`${side}: ${lock} differs, running npm ci`);
  const args = ['ci', '--ignore-scripts', '--no-audit', '--no-fund'];
  if ((await finished(start('npm', args, { cwd: dir, stdio: 'inherit' }))) !== 0) {
    throw new Error(`npm ci failed for the ${side} side`);
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer().on('error', reject);
    server.listen(0, 'localhost', () => {
      const address = server.address();
      server.close(() =>
        typeof address === 'object' && address
          ? resolve(address.port)
          : reject(new Error('no port')),
      );
    });
  });
}

/** Starts a dev server for a side and returns its address once the first build is served. */
async function serve({ side, dir }: Source): Promise<string> {
  const port = await freePort();
  const url = `http://localhost:${port}`;
  const ng = join(dir, 'node_modules/@angular/cli/bin/ng.js');
  const args = [ng, 'serve', '--port', String(port), '--no-live-reload', '--no-hmr'];
  const server = start(process.execPath, args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  const collect = (chunk: Buffer): void => {
    log += chunk.toString();
  };
  server.stdout?.on('data', collect);
  server.stderr?.on('data', collect);
  for (const end = Date.now() + SERVER_TIMEOUT_MS; Date.now() < end && server.exitCode === null; ) {
    const response = await fetch(url).catch(() => undefined);
    if (response?.ok) {
      return url;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`dev server of the ${side} side did not come up:\n${log}`);
}

/** Renders all selected pages of one side; page results are read from the outcome files. */
async function playwright(side: Side, url: string, rest: string[]): Promise<void> {
  const env: VisualEnv = { VISUAL_OUT: OUT, VISUAL_SIDE: side, VISUAL_URL: url };
  const args = [
    join(ROOT, 'node_modules/@playwright/test/cli.js'),
    'test',
    '--config=playwright.visual.config.ts',
    ...(side === 'before' ? ['--update-snapshots=all'] : []),
    ...rest,
  ];
  const run = start(process.execPath, args, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: 'inherit',
  });
  await finished(run);
}

function outcomes(side: Side): Map<string, Outcome> {
  const dir = join(OUT, 'outcomes', side);
  const files = existsSync(dir) ? readdirSync(dir, { recursive: true, encoding: 'utf8' }) : [];
  return new Map(
    files
      .filter((file) => file.endsWith('.json'))
      .map((file) => [file, JSON.parse(readFileSync(join(dir, file), 'utf8')) as Outcome]),
  );
}

/** Prints the results grouped by mode and returns the exit code. */
function summarize(sources: Source[]): number {
  const before = outcomes('before');
  const after = outcomes('after');
  const results = [...before].map(([key, first]): Outcome => {
    const second = after.get(key);
    if (first.status === 'not-comparable') {
      return first;
    }
    return second ?? { ...first, status: 'not-comparable', detail: 'after side did not finish' };
  });
  if (results.length === 0) {
    throw new Error('no page was rendered, check the page filter and the output above');
  }
  const lines = sources.map(({ side, label }) => `${side.padEnd(6)}  ${label}`);
  for (const mode of MODES) {
    lines.push('', mode);
    for (const { path, status, detail } of results.filter((result) => result.mode === mode)) {
      lines.push(`  ${status.padEnd(14)}  ${path}`);
      if (detail) {
        lines.push(`      ${detail}`);
      }
    }
  }
  lines.push('', `report: ${join(OUT, 'report/after/index.html')}`);
  const text = lines.join('\n');
  writeFileSync(join(OUT, 'summary.txt'), `${text}\n`);
  console.log(`\n${text}`);
  return results.every((result) => result.status === 'same') ? 0 : 1;
}

/** Stops the processes started here and removes the temporary directories and worktrees. */
function cleanup(): void {
  for (const child of children) {
    try {
      if (child.pid) {
        process.kill(-child.pid, 'SIGTERM');
      }
    } catch {
      // the process group is already gone
    }
  }
  children.clear();
  for (const dir of worktrees.splice(0)) {
    try {
      const modules = join(dir, 'node_modules');
      // unlinked first, so that removing the worktree never follows the link
      if (lstatSync(modules, { throwIfNoEntry: false })?.isSymbolicLink()) {
        unlinkSync(modules);
      }
      git('worktree', 'remove', '--force', dir);
    } catch (error) {
      console.error(`could not remove the worktree ${dir}: ${String(error)}`);
    }
  }
  if (work) {
    rmSync(work, { recursive: true, force: true, maxRetries: 5 });
    work = undefined;
  }
}

/** Seconds since the previous call, for the timing lines. */
function stopwatch(): () => string {
  let last = Date.now();
  return () => {
    const seconds = ((Date.now() - last) / 1000).toFixed(1);
    last = Date.now();
    return `${seconds} s`;
  };
}

async function main(): Promise<number> {
  const { base, head, rest } = parseArgs(process.argv.slice(2));
  const lap = stopwatch();
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  work = realpathSync(mkdtempSync(join(tmpdir(), 'shngadmin-visual-')));

  const refs: Record<Side, string | undefined> = { before: base, after: head };
  const sources = SIDES.map((side) => materialize(side, join(work!, side), refs[side]));
  if (!ALLOW_IDENTICAL && appHash(sources[0].dir) === appHash(sources[1].dir)) {
    throw new Error('the app code of both sides is identical, pass another --base');
  }
  for (const { side, label } of sources) {
    console.log(`${side.padEnd(6)}  ${label}`);
  }

  if (!existsSync(join(ROOT, VERSION_FILE))) {
    execFileSync(process.execPath, [join(ROOT, 'scripts/generate-version.js')]);
  }
  for (const source of sources) {
    // the same version on both sides, so that it never shows up as a difference
    copyFileSync(join(ROOT, VERSION_FILE), join(source.dir, VERSION_FILE));
    await installPackages(source);
  }
  console.log(`time: sources and packages ${lap()}`);
  const urls = await Promise.all(sources.map(serve));
  console.log(`time: builds ${lap()}`);
  for (const [i, { side }] of sources.entries()) {
    await playwright(side, urls[i], rest);
    console.log(`time: screenshots ${side} ${lap()}`);
  }
  return summarize(sources);
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(signal, () => {
    interrupted = true;
    cleanup();
    process.exit(130);
  });
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 2;
} finally {
  cleanup();
}
