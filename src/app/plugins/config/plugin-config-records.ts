import { ListRecord, RecordField, RecordStatus } from '../../common/models/record-list';
import { Translate } from '../../common/utils/translate.utils';
import type { ConfiguredPlugin } from './plugin-config.component';

/** Meaning of the first character of ConfiguredPlugin.plugin. */
const STATE_KEYS: Record<string, string | undefined> = {
  '+': 'PLUGIN.DEPRECATED',
  '!': 'PLUGIN.DEFUNCT',
  d: 'PLUGIN.DEVELOP',
};

function configStatus(plugin: ConfiguredPlugin, translate: Translate): RecordStatus {
  if (plugin.enabled === 'false') {
    return { tone: 'neutral', icon: 'far fa-circle', text: translate('PLUGIN.DISABLED') };
  }
  return plugin.running
    ? { tone: 'ok', icon: 'fas fa-circle', text: translate('PLUGIN.RUNNING') }
    : { tone: 'error', icon: 'fas fa-circle', text: translate('PLUGIN.STOPPED') };
}

/** Text of a description, which the table shows as HTML. */
function plainText(html: string): string {
  return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
}

/**
 * Builds the record of a plugin section in the configuration.
 *
 * @param plugin row of the configuration table
 * @param translate translation function
 */
export function pluginConfigRecord(plugin: ConfiguredPlugin, translate: Translate): ListRecord {
  const name = plugin.plugin.slice(1);
  const stateKey = STATE_KEYS[plugin.plugin.charAt(0)];
  const field = (key: string, value: string, tone?: RecordField['tone']): RecordField[] =>
    value ? [{ label: translate(key), value, tone }] : [];
  return {
    id: plugin.confname,
    name: plugin.confname,
    note: name === plugin.confname ? undefined : name,
    muted: !plugin.loaded,
    status: configStatus(plugin, translate),
    fields: [
      ...field('SYSTEM.STATE', stateKey ? translate(stateKey) : '', 'warning'),
      ...field('PLUGIN.PLUGINNAME', name),
      ...field('PLUGIN.INSTANCE', plugin.instance),
      ...field('PLUGIN.DESCRIPTION', plainText(plugin.desc)),
    ],
  };
}
