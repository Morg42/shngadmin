/**
 * Pre-build script: injects git version info into src/app/git-version.auto.ts.
 *
 * The version is a calendar version YYYY.M.N (N = number of the deployment in that month). It is set by the
 * deployment only. Builds in between show the number of commits since then:
 *   v{version}+[{commits}.]{short-hash}.{branch}
 * plus separate ref and path constants for the detail display.
 *
 * Run automatically via the `prebuild` and `prestart` npm hooks.
 * The generated file is committed with placeholder values so fresh clones
 * compile without running this script first.
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function git(cmd) {
  try {
    return execSync(`git ${cmd}`, { cwd: __dirname + '/..', encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

const pkg        = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
const appVersion = pkg.version || '0.0.0';
// commits since the version was set, not counting the release merges; empty for the deployed version itself
// and without git history
const versionCommit = git(`log -1 --format=%h -G'^  "version":' -- package.json`);
const commitCount = versionCommit ? git(`rev-list --count --no-merges ${versionCommit}..HEAD`) : '';
const distance = commitCount === '0' ? '' : commitCount;
const shortHash = git('rev-parse --short HEAD') || 'unknown';
const branch    = git('rev-parse --abbrev-ref HEAD') || 'unknown';
// symbolic-ref gives e.g. "refs/heads/work"; strip "refs/" → "heads/work"
const fullRef   = (git('symbolic-ref HEAD') || '').replace(/^refs\//, '') || branch;

const output = `\
// Auto-generated at build time by scripts/generate-version.js — do not edit.
// Committed with placeholder values so fresh clones compile without a build step.
export const APP_VERSION = '${appVersion}';
export const GIT_DISTANCE = '${distance}';
export const GIT_COMMIT = '${shortHash}';
export const GIT_BRANCH = '${branch}';
export const GIT_REF    = '${fullRef}';   // e.g. "heads/work"
`;

const dest = path.join(__dirname, '..', 'src', 'app', 'git-version.auto.ts');
fs.writeFileSync(dest, output, 'utf8');
console.log(`[generate-version] v${appVersion}  ${distance && distance + '.'}${shortHash}.${branch}  (${fullRef})`);
