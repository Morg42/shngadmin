import { PlugininfoType } from '../../common/models/plugin-info';
import {
  ListRecord,
  RecordField,
  RecordSection,
  RecordStatus,
} from '../../common/models/record-list';
import { Translate } from '../../common/utils/translate.utils';

/** Plugin states worth a warning, with their translation keys. */
const STATE_KEYS: Record<string, string | undefined> = {
  deprecated: 'PLUGIN.DEPRECATED',
  develop: 'PLUGIN.DEVELOP',
};

function runStatus(plugin: PlugininfoType, translate: Translate): RecordStatus {
  return plugin.stopped
    ? { tone: 'error', icon: 'fas fa-pause-circle', text: translate('PLUGIN.STOPPED') }
    : { tone: 'ok', icon: 'fas fa-play-circle', text: translate('PLUGIN.RUNNING') };
}

/** Link to a web address; any other text stays text. */
function linkField(text: string, target: string): RecordField {
  return target.startsWith('http') ? { value: text, href: target } : { value: target };
}

/** Links to the web interface and the documentation, as far as the plugin has them. */
function links(plugin: PlugininfoType, translate: Translate): RecordField[] {
  const entries: [string, string | undefined][] = [
    ['PLUGIN.OPEN_WEBIF', plugin.webif_url],
    ['PLUGIN.OPEN_DOC', plugin.documentation_user_doc],
    ['PLUGIN.OPEN_CONFIGINFO', plugin.documentation_config_doc],
    ['PLUGIN.OPEN_ADDITIONAL', plugin.metadata.documentation],
    ['PLUGIN.OPEN_SUPPORT_THREAD', plugin.metadata.support],
    ['PLUGIN.OPEN_BLOGS', plugin.blog_url],
  ];
  return entries.flatMap(([key, target]) => (target ? [linkField(translate(key), target)] : []));
}

/** What the list shows below the name: the plugin and its instance, unless the name says it. */
function note(plugin: PlugininfoType): string | undefined {
  const parts = [plugin.pluginname, plugin.instancename].filter(
    (part) => part && part !== plugin.configname,
  );
  return parts.join(' · ') || undefined;
}

function sections(plugin: PlugininfoType, translate: Translate): RecordSection[] {
  const { metadata } = plugin;
  const about: [string, string | undefined][] = [
    ['PLUGIN.DESCRIPTION', metadata.description_long || metadata.description],
    ['PLUGIN.KEYWORDS', metadata.keywords],
    ['PLUGIN.MAINTAINER', metadata.maintainer],
    ['PLUGIN.TESTER', metadata.tester],
  ];
  return [
    {
      heading: translate('PLUGIN.PARAMETERS'),
      fields: (plugin.parameters ?? []).map((p) => ({
        label: `${p.name} (${p.type})`,
        value: `${p.value}${p.value === p.default ? ' [default]' : ''}`,
      })),
    },
    {
      heading: translate('PLUGIN.ITEM ATTRIBUTES'),
      fields: (plugin.attributes ?? []).map((a) => ({ label: a.name, value: String(a.type) })),
    },
    {
      heading: translate('PLUGIN.PLUGIN METADATA'),
      fields: about.flatMap(([label, value]) =>
        value ? [{ label: translate(label), value }] : [],
      ),
    },
  ].filter((section) => section.fields.length > 0);
}

/**
 * Builds the record of a configured plugin.
 *
 * @param plugin entry of /api/plugins/info
 * @param translate translation function
 */
export function pluginRecord(plugin: PlugininfoType, translate: Translate): ListRecord {
  const stateKey = STATE_KEYS[plugin.metadata.state?.toLowerCase() ?? ''];
  return {
    id: plugin.configname,
    name: plugin.configname,
    note: note(plugin),
    status: runStatus(plugin, translate),
    value: plugin.version,
    fields: [
      ...(stateKey
        ? [
            {
              label: translate('SYSTEM.STATE'),
              value: translate(stateKey),
              tone: 'warning' as const,
            },
          ]
        : []),
      { label: translate('PLUGIN.PLUGINNAME'), value: plugin.pluginname },
      ...(plugin.instancename
        ? [{ label: translate('PLUGIN.INSTANCE'), value: plugin.instancename }]
        : []),
      { label: translate('PLUGIN.VERSION'), value: plugin.version },
      ...links(plugin, translate),
      ...(plugin.triggers?.length
        ? [
            {
              label: translate('PLUGIN.UPDATES TRIGGERED BY', { count: plugin.triggers.length }),
              value: plugin.triggers.join(', '),
            },
          ]
        : []),
    ],
    sections: sections(plugin, translate),
  };
}
