import { pluginConfigRecord } from './plugin-config-records';
import type { ConfiguredPlugin } from './plugin-config.component';

const key = (k: string): string => k;

const plugin: ConfiguredPlugin = {
  confname: 'fritz',
  plugin: '-avm',
  instance: '',
  desc: 'talks to a <b><mark>router</mark></b> &amp; more',
  loaded: true,
  running: true,
  enabled: 'true',
  reloadPending: false,
};

const record = (changes: Partial<ConfiguredPlugin> = {}) =>
  pluginConfigRecord({ ...plugin, ...changes }, key);

describe('pluginConfigRecord()', () => {
  it('names the plugin below the name of the section, unless they are the same', () => {
    expect(record().note).toBe('avm');
    expect(record({ confname: 'avm' }).note).toBeUndefined();
  });

  it('tells disabled, running and stopped plugins apart', () => {
    expect(record().status?.text).toBe('PLUGIN.RUNNING');
    expect(record({ running: false }).status?.text).toBe('PLUGIN.STOPPED');
    expect(record({ running: false, enabled: 'false' }).status?.text).toBe('PLUGIN.DISABLED');
  });

  it('greys out plugins that are not loaded', () => {
    expect(record({ loaded: false }).muted).toBe(true);
  });

  it('warns about the state that the first character of the plugin stands for', () => {
    expect(record({ plugin: '!avm' }).fields[0]).toEqual({
      label: 'SYSTEM.STATE',
      value: 'PLUGIN.DEFUNCT',
      tone: 'warning',
    });
    expect(record().fields[0].label).toBe('PLUGIN.PLUGINNAME');
  });

  it('shows the description without markup', () => {
    expect(record().fields.at(-1)?.value).toBe('talks to a router & more');
  });
});
