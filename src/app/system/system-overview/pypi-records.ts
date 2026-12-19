import { PypiInfo } from '../../common/models/pypi-info';
import { ListRecord, RecordGroup, RecordStatus } from '../../common/models/record-list';
import { Translate } from '../../common/utils/translate.utils';

/** Value of `pypi_version` until the server has asked PyPI. */
const VERSION_PENDING = '--';

function isInstalled(info: PypiInfo): boolean {
  return info.vers_installed !== '-';
}

function packageStatus(info: PypiInfo, translate: Translate): RecordStatus {
  if (info.vers_ok) {
    return info.vers_recent
      ? { tone: 'ok', icon: 'fas fa-check-circle', text: translate('SYSTEM.VERS_OK_RECENT') }
      : {
          tone: 'neutral',
          icon: 'far fa-check-circle',
          text: translate('SYSTEM.VERS_OK_NOT_RECENT'),
        };
  }
  return {
    tone: 'error',
    icon: 'fas fa-times-circle',
    text: translate(isInstalled(info) ? 'SYSTEM.VERS_NOT_OK' : 'SYSTEM.VERS_MISSING'),
  };
}

function packageRecord(info: PypiInfo, required: boolean, translate: Translate): ListRecord {
  const installed = isInstalled(info) ? info.vers_installed : translate('SYSTEM.MISSING');
  const unsuitable = !info.pypi_version_ok && info.pypi_version !== VERSION_PENDING;
  return {
    id: info.name,
    name: info.name,
    status: required ? packageStatus(info, translate) : undefined,
    value: installed,
    fields: [
      { label: translate('SYSTEM.INSTALLED VERSION'), value: installed },
      { label: translate('SYSTEM.MINIMUM VERSION'), value: info.vers_req_min || '*' },
      { label: translate('SYSTEM.MAXIMUM VERSION'), value: info.vers_req_max || '*' },
      {
        label: translate('SYSTEM.NEWEST VERSION'),
        value: info.pypi_version || translate('SYSTEM.UNKNOWN'),
        tone: required && unsuitable ? 'error' : undefined,
      },
      ...(info.pypi_doc_url
        ? [{ label: 'PyPI', value: info.pypi_doc_url, href: info.pypi_doc_url }]
        : []),
    ],
  };
}

/**
 * Groups the packages by what requires them, in the order of the PyPI table.
 * A package that several parts require is listed only in the first of them.
 *
 * @param packages answer of /api/server/pypi
 * @param translate translation function
 * @returns the non-empty groups
 */
export function pypiRecordGroups(packages: PypiInfo[], translate: Translate): RecordGroup[] {
  const sections: { heading: string; required: boolean; has: (p: PypiInfo) => boolean }[] = [
    { heading: 'SYSTEM.PACKAGES_REQ_CORE', required: true, has: (p) => p.is_required },
    {
      heading: 'SYSTEM.PACKAGES_REQ_PLUGINS',
      required: true,
      has: (p) => p.is_required_for_plugins,
    },
    {
      heading: 'SYSTEM.PACKAGES_REQ_DOCUMENTATION',
      required: true,
      has: (p) => p.is_required_for_docbuild,
    },
    {
      heading: 'SYSTEM.PACKAGES_REQ_TESTSUITE',
      required: true,
      has: (p) => p.is_required_for_testsuite,
    },
    { heading: 'SYSTEM.PACKAGES_WO_REQ', required: false, has: () => true },
  ];
  let remaining = packages;
  return sections
    .map(({ heading, required, has }) => {
      const matching = remaining.filter(has);
      remaining = remaining.filter((p) => !has(p));
      return {
        heading: translate(heading),
        records: matching.map((p) => packageRecord(p, required, translate)),
      };
    })
    .filter((group) => group.records.length > 0);
}
