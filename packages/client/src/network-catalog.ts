/** A curated, well-known IRC network the directory can one-click connect to. */
export interface CatalogNetwork {
  /** Stable slug used as a React key and for lookups. */
  id: string
  /** Display name (also passed as the network `name` to addNetwork). */
  name: string
  /** One-line description shown under the name. */
  description: string
  /** TLS hostname. */
  host: string
  /** TLS port (6697 by convention). */
  port: number
  /** Always TLS for curated entries. */
  tls: true
  /** Short tag/mark shown as a pill. */
  tag: string
}

/**
 * Curated directory of well-known IRC networks. Deterministic pure data —
 * no Date/random, safe to snapshot. All entries use TLS on 6697.
 */
export const NETWORK_CATALOG: readonly CatalogNetwork[] = [
  {
    id: 'libera',
    name: 'Libera.Chat',
    description: 'Home of free/open-source software projects',
    host: 'irc.libera.chat',
    port: 6697,
    tls: true,
    tag: 'FOSS',
  },
  {
    id: 'oftc',
    name: 'OFTC',
    description: 'Open and Free Technology Community',
    host: 'irc.oftc.net',
    port: 6697,
    tls: true,
    tag: 'FOSS',
  },
  {
    id: 'efnet',
    name: 'EFNet',
    description: 'One of the oldest original IRC networks',
    host: 'irc.efnet.org',
    port: 6697,
    tls: true,
    tag: 'Classic',
  },
  {
    id: 'undernet',
    name: 'Undernet',
    description: 'Large long-running general-purpose network',
    host: 'irc.undernet.org',
    port: 6697,
    tls: true,
    tag: 'General',
  },
  {
    id: 'rizon',
    name: 'Rizon',
    description: 'General chat, anime and gaming communities',
    host: 'irc.rizon.net',
    port: 6697,
    tls: true,
    tag: 'Community',
  },
  {
    id: 'quakenet',
    name: 'QuakeNet',
    description: 'Gaming-focused network from the Quake community',
    host: 'irc.quakenet.org',
    port: 6697,
    tls: true,
    tag: 'Gaming',
  },
  {
    id: 'dalnet',
    name: 'DALnet',
    description: 'Established network known for its services',
    host: 'irc.dal.net',
    port: 6697,
    tls: true,
    tag: 'General',
  },
  {
    id: 'snoonet',
    name: 'Snoonet',
    description: 'Reddit-affiliated general-purpose network',
    host: 'irc.snoonet.org',
    port: 6697,
    tls: true,
    tag: 'Community',
  },
] as const
