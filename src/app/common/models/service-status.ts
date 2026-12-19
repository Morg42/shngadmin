//
// Datatype for the entries of GET <shng-server>:<port>/api/server/services
//
/** `running` on the server's host, `reachable` elsewhere, or needed but not answering. */
export type ServiceState = 'running' | 'reachable' | 'inactive';

/** A helper program (KNX daemon, MQTT broker, ...) used on or by the server. */
export interface ServiceStatus {
  id: string;
  /** Translation key of the service's name */
  label: string;
  state: ServiceState;
  /** Program and version, only for `running` */
  detail: string;
  /** `host:port` for `reachable` and `inactive`, empty if unknown */
  address: string;
}
