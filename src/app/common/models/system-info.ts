/** An IP address of a local network interface of the shng host. */
export interface InterfaceAddress {
  interface: string;
  address: string;
  /** null when the OS reports no netmask */
  prefixlen: number | null;
}

//
// Datatype for <shng-server>:<port>/api/system/info
//
export interface SystemInfo {
  now: string;
  ostype?: string;
  osflavor?: string;
  sh_vers: string;
  sh_desc: string;
  plg_vers: string;
  plg_desc: string;
  sh_dir: string;
  vers: string;
  node: string;
  arch: string;
  user: string;
  freespace: number;
  rasppi?: string;
  hardware?: string;
  hwspeed?: string;
  uptime: number;
  sh_uptime: number;
  pyversion: string;
  pyvirtual: string;
  pypath: string;
  /** IPv4 address of the default route, '127.0.0.1' without one */
  ip: string;
  /** IPv6 address of the default route, '::1' without one */
  ipv6: string;
  /** IPv4 before IPv6, default-route address first per family; missing on older cores */
  addresses?: InterfaceAddress[];
  pid: string;
}
