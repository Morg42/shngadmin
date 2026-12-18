import {
  addressListText,
  groupAddressesByInterface,
  isDockerInterface,
  splitDockerGroups,
} from './address.utils';

describe('groupAddressesByInterface', () => {
  it('groups addresses per interface in order of first appearance', () => {
    expect(
      groupAddressesByInterface([
        { interface: 'en7', address: '192.168.2.2', prefixlen: 24 },
        { interface: 'en0', address: '192.168.2.12', prefixlen: 24 },
        { interface: 'en0', address: '2003::1', prefixlen: 64 },
        { interface: 'en7', address: '2003::2', prefixlen: 64 },
      ]),
    ).toEqual([
      { interface: 'en7', shown: ['192.168.2.2/24', '2003::2/64'], hidden: [] },
      { interface: 'en0', shown: ['192.168.2.12/24', '2003::1/64'], hidden: [] },
    ]);
  });

  it('shows every IPv4 address but only the first IPv6 address', () => {
    expect(
      groupAddressesByInterface([
        { interface: 'eth1', address: '10.0.0.1', prefixlen: 24 },
        { interface: 'eth1', address: '2003::1', prefixlen: 64 },
        { interface: 'eth1', address: '10.0.0.2', prefixlen: 24 },
        { interface: 'eth1', address: 'fdd7::1', prefixlen: 64 },
        { interface: 'eth1', address: 'fdd7::2', prefixlen: 64 },
      ]),
    ).toEqual([
      {
        interface: 'eth1',
        shown: ['10.0.0.1/24', '2003::1/64', '10.0.0.2/24'],
        hidden: ['fdd7::1/64', 'fdd7::2/64'],
      },
    ]);
  });

  it('shows the bare address without a prefix length', () => {
    expect(
      groupAddressesByInterface([{ interface: 'eth0', address: '10.0.0.1', prefixlen: null }]),
    ).toEqual([{ interface: 'eth0', shown: ['10.0.0.1'], hidden: [] }]);
  });

  it('returns nothing for no addresses', () => {
    expect(groupAddressesByInterface([])).toEqual([]);
  });
});

describe('addressListText', () => {
  it('lists shown, then hidden addresses one per line, separated by a blank line', () => {
    expect(
      addressListText({
        interface: 'eth1',
        shown: ['10.0.0.1/24', '2003::1/64'],
        hidden: ['fdd7::1/64', 'fdd7::2/64'],
      }),
    ).toBe('10.0.0.1/24\n2003::1/64\n\nfdd7::1/64\nfdd7::2/64');
  });
});

describe('isDockerInterface', () => {
  it.each(['docker0', 'docker-123', 'br-0123456789ab', 'BR-0123456789AB'])(
    '%s is a Docker interface',
    (name) => {
      expect(isDockerInterface(name)).toBe(true);
    },
  );

  it.each([
    'eth0',
    'bond0',
    'dockerbridge',
    'br-0123456789a',
    'br-0123456789abc',
    'br-0123456789xy',
    'br0',
  ])('%s is a host interface', (name) => {
    expect(isDockerInterface(name)).toBe(false);
  });
});

describe('splitDockerGroups', () => {
  it('separates Docker interfaces from host interfaces and keeps the order', () => {
    const group = (name: string) => ({ interface: name, shown: ['10.0.0.1/24'], hidden: [] });
    expect(
      splitDockerGroups([
        group('docker0'),
        group('eth0'),
        group('br-0123456789ab'),
        group('wlan0'),
      ]),
    ).toEqual({
      host: [group('eth0'), group('wlan0')],
      docker: [group('docker0'), group('br-0123456789ab')],
    });
  });

  it('returns empty lists for no groups', () => {
    expect(splitDockerGroups([])).toEqual({ host: [], docker: [] });
  });
});
