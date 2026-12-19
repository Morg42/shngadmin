import { ConfigParameter } from '../../common/models/interfaces';
import { parameterRecords } from './logic-parameter-records';

const parameter = (name: string, value: unknown, type = 'str'): ConfigParameter => ({
  name,
  value,
  type,
  plugin: 'knx',
});

describe('parameterRecords', () => {
  it('lists set parameters first and keeps the order otherwise', () => {
    const records = parameterRecords([
      parameter('a', null),
      parameter('b', 'x'),
      parameter('c', ''),
      parameter('d', false, 'bool'),
      parameter('e', 0, 'int'),
    ]);
    expect(records.map((r) => r.id)).toEqual(['b', 'd', 'e', 'a', 'c']);
  });

  it('shows the value and the plugin; parameters without a value are greyed out', () => {
    const [set, unset] = parameterRecords([parameter('a', false, 'bool'), parameter('b', null)]);
    expect(set).toMatchObject({ name: 'a', note: 'knx', value: 'false', muted: false });
    expect(unset).toMatchObject({ name: 'b', note: 'knx', value: undefined, muted: true });
  });

  it.each(['password', 'hide-str', 'hide-int'])('does not show the value of type %s', (type) => {
    expect(parameterRecords([parameter('a', 'secret', type)])[0].value).toBe('••••');
  });
});
