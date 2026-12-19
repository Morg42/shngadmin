import pypiFixture from '../../../testing/fixtures/pypi.json';
import { PypiInfo } from '../../common/models/pypi-info';
import { pypiRecordGroups } from './pypi-records';

const packages: PypiInfo[] = pypiFixture.map((info) => ({
  ...info,
  required_group: Number(info.required_group),
  vers_color: '',
}));
const key = (k: string) => k;

/** Record of a package that differs from a suitable, current core package in *changes*. */
function recordOf(changes: Partial<PypiInfo>) {
  const base = packages.find((p) => p.is_required && p.vers_ok && p.vers_recent)!;
  return pypiRecordGroups([{ ...base, ...changes }], key)[0].records[0];
}

describe('pypiRecordGroups', () => {
  it('lists every package exactly once', () => {
    const ids = pypiRecordGroups(packages, key).flatMap((g) => g.records.map((r) => r.id));
    expect([...ids].sort()).toEqual(packages.map((p) => p.name).sort());
  });

  it('lists a package required by core and plugins under core', () => {
    const [info] = packages;
    const both = { ...info, is_required: true, is_required_for_plugins: true };
    expect(pypiRecordGroups([both], key).map((g) => g.heading)).toEqual([
      'SYSTEM.PACKAGES_REQ_CORE',
    ]);
  });

  it('tells current, outdated, unsuitable and missing packages apart', () => {
    const status = (changes: Partial<PypiInfo>) => recordOf(changes).status;
    expect(status({})).toMatchObject({ tone: 'ok', text: 'SYSTEM.VERS_OK_RECENT' });
    expect(status({ vers_recent: false })).toMatchObject({
      tone: 'neutral',
      text: 'SYSTEM.VERS_OK_NOT_RECENT',
    });
    expect(status({ vers_ok: false })).toMatchObject({
      tone: 'error',
      text: 'SYSTEM.VERS_NOT_OK',
    });
    expect(status({ vers_ok: false, vers_installed: '-' })).toMatchObject({
      tone: 'error',
      text: 'SYSTEM.VERS_MISSING',
    });
  });

  it('gives packages that nothing requires no state', () => {
    const record = recordOf({
      is_required: false,
      is_required_for_plugins: false,
      is_required_for_docbuild: false,
      is_required_for_testsuite: false,
      vers_ok: false,
    });
    expect(record.status).toBeUndefined();
  });

  it('marks an unsuitable newest version, but not one that is still pending', () => {
    const newest = (changes: Partial<PypiInfo>) =>
      recordOf(changes).fields.find((f) => f.label === 'SYSTEM.NEWEST VERSION')!.tone;
    expect(newest({ pypi_version_ok: false, pypi_version: '99' })).toBe('error');
    expect(newest({ pypi_version_ok: false, pypi_version: '--' })).toBeUndefined();
  });
});
