import { InterfaceAddress } from '../models/system-info';

/** Addresses of one interface, formatted as `address/prefixlen`. */
export interface InterfaceAddressGroup {
  interface: string;
  /** every IPv4 address and the first IPv6 address */
  shown: string[];
  /** the further IPv6 addresses */
  hidden: string[];
}

/**
 * Groups interface addresses per interface.
 *
 * Interfaces appear in the order of their first address, addresses keep their input order.
 * Only the first IPv6 address of an interface is shown, the others go to `hidden`.
 */
export function groupAddressesByInterface(entries: InterfaceAddress[]): InterfaceAddressGroup[] {
  const groups = new Map<string, InterfaceAddressGroup>();
  for (const entry of entries) {
    const formatted =
      entry.prefixlen === null ? entry.address : `${entry.address}/${entry.prefixlen}`;
    let group = groups.get(entry.interface);
    if (!group) {
      group = { interface: entry.interface, shown: [], hidden: [] };
      groups.set(entry.interface, group);
    }
    const isIpv6 = entry.address.includes(':');
    if (isIpv6 && group.shown.some((address) => address.includes(':'))) {
      group.hidden.push(formatted);
    } else {
      group.shown.push(formatted);
    }
  }
  return [...groups.values()];
}

/** All addresses of a group, one per line; a blank line separates the shown from the hidden ones. */
export function addressListText(group: InterfaceAddressGroup): string {
  return [group.shown.join('\n'), group.hidden.join('\n')].filter(Boolean).join('\n\n');
}

/** Interface names created by Docker: the default bridge, user-defined networks and Compose bridges. */
const DOCKER_INTERFACE = /^(docker0|docker-.*|br-[0-9a-f]{12})$/i;

/** Whether an interface name belongs to Docker rather than to the host's own network. */
export function isDockerInterface(name: string): boolean {
  return DOCKER_INTERFACE.test(name);
}

/** Interface groups separated into host and Docker interfaces, each keeping its input order. */
export function splitDockerGroups(groups: InterfaceAddressGroup[]): {
  host: InterfaceAddressGroup[];
  docker: InterfaceAddressGroup[];
} {
  return {
    host: groups.filter((group) => !isDockerInterface(group.interface)),
    docker: groups.filter((group) => isDockerInterface(group.interface)),
  };
}
