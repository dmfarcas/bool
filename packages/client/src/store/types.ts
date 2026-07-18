import type { StoredMsg } from '@bool/shared'

export interface PreviewResult {
  type: 'preview:result'
  url: string
  ok: true
  title?: string
  description?: string
  image?: string
  siteName?: string
}

export type ConnectionState = 'connecting' | 'open' | 'closed'

export type TargetKind = 'channel' | 'pm' | 'status'

export interface NameEntry {
  nick: string
  modes: string[]
  /** Client-side only: set from presence:away, not present on the wire from chan:names. */
  away?: boolean
}

export interface TargetState {
  networkId: number
  target: string
  kind: TargetKind
  unread: number
  names?: NameEntry[]
  topic?: string
  /** Count of unread messages that mention our nick (subset of `unread`). */
  mentions?: number
}

export type NetworkConnState = 'connecting' | 'registered' | 'reconnecting' | 'closed'

export interface NetworkState {
  id: number
  name: string
  host: string
  nick: string
  /** Derived: state === 'registered'. Kept for existing consumers. */
  connected: boolean
  state: NetworkConnState
  /** Negotiated IRCv3 caps, set from net:state on registration. */
  caps?: string[]
}

export interface SearchResults {
  query: string
  results: StoredMsg[]
}

export interface ChatState {
  connection: ConnectionState
  networks: Record<number, NetworkState>
  targets: Record<string, TargetState>
  messages: Record<string, StoredMsg[]>
  readMarkers: Record<string, number>
  selected: string | null
  searchResults: SearchResults | null
  lastError: { networkId: number; message: string } | null
  /** targetKey → nick → last-active timestamp (Date.now()) */
  typing: Record<string, Record<string, number>>
  /** msgid → emoji → nicks[] */
  reactions: Record<string, Record<string, string[]>>
  /** The msgid of the message currently being replied to, or null */
  replyingTo: string | null
  /** url → PreviewResult (only ok:true results stored) */
  previews: Record<string, PreviewResult>
  /** Accumulated /LIST results for the channel browser, or null before a listChannels() call. */
  channelList: { networkId: number; channels: Array<{ name: string; users: number; topic: string }>; done: boolean } | null
}

export interface ChatActions {
  init(socketFactory?: (url: string) => import('../ws-client.js').WebSocketLike): void
  addNetwork(input: {
    name: string
    host: string
    port: number
    tls: boolean
    nick: string
    username?: string
    realname?: string
    saslAccount?: string
    saslPassword?: string
  }): void
  removeNetwork(id: number): void
  connectNetwork(id: number): void
  join(networkId: number, channel: string): void
  part(networkId: number, channel: string): void
  select(targetKey: string): void
  send(text: string): void
  search(query: string): void
  loadHistory(targetKey: string): void
  markRead(targetKey: string, ts: number): void
  /** Send typing:set for a target (parsed from targetKey). Does not display own typing locally. */
  setTyping(targetKey: string, state: 'active' | 'done'): void
  /** Find the message by msgid and send react:add or react:remove. */
  react(msgid: string, emoji: string, add: boolean): void
  /** Send chat:send with replyTo set to replyToMsgid, using the currently selected target. */
  sendReply(text: string, replyToMsgid: string): void
  /** Set the msgid of the message being replied to (null to clear). */
  setReplyTarget(msgid: string | null): void
  /** Upload a file to /api/upload and return the media URL, or null on failure. */
  uploadFile(file: File): Promise<string | null>
  sendAction(text: string): void
  setNick(networkId: number, nick: string): void
  setTopic(networkId: number, channel: string, topic: string): void
  whois(networkId: number, nick: string): void
  kick(networkId: number, channel: string, nick: string, reason?: string): void
  setMode(networkId: number, target: string, modes: string, args?: string): void
  listChannels(networkId: number, filter?: string): void
  /** Create/select a PM with `nick` on `networkId` and send `text`. */
  messageUser(networkId: number, nick: string, text: string): void
  /** Create the PM target with `nick` on `networkId` if missing and select it. Sends nothing. */
  openDm(networkId: number, nick: string): void
  /** Send a NOTICE to `target` (uses chat:send with notice flag). */
  notice(networkId: number, target: string, text: string): void
  /** Set away status with an optional message (omit message to clear). */
  setAway(networkId: number, message?: string): void
  /** Invite `nick` to `channel` on `networkId`. */
  invite(networkId: number, nick: string, channel: string): void
  /** Request the member list for `channel` on `networkId`. */
  names(networkId: number, channel: string): void
}

export type ChatStore = ChatState & ChatActions
