import { PlugininfoType } from '../../common/models/plugin-info';
import { pluginRecord } from './plugin-records';

const key = (k: string): string => k;

function plugin(changes: Partial<PlugininfoType> = {}): PlugininfoType {
  return {
    pluginname: 'avm',
    configname: 'fritz',
    version: '1.2.3',
    state: '',
    multiinstance: true,
    configuration_needed: true,
    instancename: '',
    webif_url: '',
    blog_url: '',
    parameters: [],
    arttibutes: [],
    metadata: {
      type: 'interface',
      description: 'short',
      description_long: '',
      documentation: '',
      support: '',
      keywords: '',
      maintainer: 'someone',
      tester: '',
      classpath: '',
      classname: '',
      sh_minversion: '',
      sh_maxversion: '',
    },
    documentation_config_doc: '',
    documentation_user_doc: '',
    stoppable: true,
    stopped: false,
    triggers: [],
    ...changes,
  };
}

const record = (changes: Partial<PlugininfoType> = {}) => pluginRecord(plugin(changes), key);

describe('pluginRecord()', () => {
  it('shows plugin, instance, version and run state in the list', () => {
    expect(record({ instancename: 'cellar' })).toMatchObject({
      name: 'fritz',
      note: 'avm · cellar',
      value: '1.2.3',
      status: { tone: 'ok', text: 'PLUGIN.RUNNING' },
    });
    expect(record({ stopped: true }).status).toMatchObject({
      tone: 'error',
      text: 'PLUGIN.STOPPED',
    });
  });

  it('does not repeat the name of the configuration below it', () => {
    expect(record({ configname: 'avm' }).note).toBeUndefined();
    expect(record({ configname: 'cellar', instancename: 'cellar' }).note).toBe('avm');
  });

  it('warns about deprecated plugins, whatever the case of the state', () => {
    const { metadata } = plugin();
    const { fields } = record({ metadata: { ...metadata, state: 'Deprecated' } });
    expect(fields).toContainEqual(
      expect.objectContaining({ value: 'PLUGIN.DEPRECATED', tone: 'warning' }),
    );
  });

  it('links only to web addresses', () => {
    const { metadata } = plugin();
    const { fields } = record({
      webif_url: 'http://shng/avm',
      metadata: { ...metadata, support: 'ask in the forum' },
    });
    expect(fields).toContainEqual({
      value: 'PLUGIN.OPEN_WEBIF',
      href: 'http://shng/avm',
    });
    expect(fields).toContainEqual({ value: 'ask in the forum' });
  });

  it('marks parameters that have their default value', () => {
    const { sections } = record({
      parameters: [
        { name: 'host', type: 'ip', value: '1.2.3.4', default: '' },
        { name: 'port', type: 'int', value: '80', default: '80' },
      ],
    });
    expect(sections?.[0]).toEqual({
      heading: 'PLUGIN.PARAMETERS',
      fields: [
        { label: 'host (ip)', value: '1.2.3.4' },
        { label: 'port (int)', value: '80 [default]' },
      ],
    });
  });

  it('has no headings without content', () => {
    expect(record().sections?.map((s) => s.heading)).toEqual(['PLUGIN.PLUGIN METADATA']);
  });
});
