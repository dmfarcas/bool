// packages/client/src/palette-commands.ts
import type { useChat } from './store/chat-store.js'

export interface PaletteRunContext {
  networkId: number | null
  target: string | null
  isChannel: boolean
  store: ReturnType<typeof useChat.getState>
  prefill: (text: string) => void // put "/cmd " into the input so the user completes args
  close: () => void
}

export interface PaletteCommand {
  id: string
  name: string          // "/topic"
  syntax: string        // "/topic <text>"  (inline arg hint, shown as the row subtitle)
  scope: 'Commands'
  keywords: string[]
  run: (ctx: PaletteRunContext) => void
}

// Commands that need free-form arguments prefill the input (teaching the syntax);
// argument-free / channel-context commands dispatch immediately and close.
const prefillCmd = (text: string) => (c: PaletteRunContext) => c.prefill(text)

export const PALETTE_COMMANDS: PaletteCommand[] = [
  { id: 'cmd-join', name: '/join', syntax: '/join <#channel>', scope: 'Commands',
    keywords: ['join', 'channel', 'enter'], run: prefillCmd('/join #') },
  { id: 'cmd-part', name: '/part', syntax: '/part [reason]', scope: 'Commands',
    keywords: ['part', 'leave', 'close'],
    run: (c) => { if (c.networkId && c.target) c.store.part(c.networkId, c.target); c.close() } },
  { id: 'cmd-msg', name: '/msg', syntax: '/msg <nick> <text>', scope: 'Commands',
    keywords: ['msg', 'message', 'dm', 'pm'], run: prefillCmd('/msg ') },
  { id: 'cmd-me', name: '/me', syntax: '/me <action>', scope: 'Commands',
    keywords: ['me', 'action', 'emote'], run: prefillCmd('/me ') },
  { id: 'cmd-nick', name: '/nick', syntax: '/nick <newnick>', scope: 'Commands',
    keywords: ['nick', 'rename', 'name'], run: prefillCmd('/nick ') },
  { id: 'cmd-topic', name: '/topic', syntax: '/topic <text>', scope: 'Commands',
    keywords: ['topic', 'subject'], run: prefillCmd('/topic ') },
  { id: 'cmd-whois', name: '/whois', syntax: '/whois <nick>', scope: 'Commands',
    keywords: ['whois', 'info', 'user'], run: prefillCmd('/whois ') },
  { id: 'cmd-kick', name: '/kick', syntax: '/kick <nick> [reason]', scope: 'Commands',
    keywords: ['kick', 'remove'], run: prefillCmd('/kick ') },
  { id: 'cmd-ban', name: '/ban', syntax: '/ban <mask>', scope: 'Commands',
    keywords: ['ban', 'block'], run: prefillCmd('/ban ') },
  { id: 'cmd-unban', name: '/unban', syntax: '/unban <mask>', scope: 'Commands',
    keywords: ['unban', 'allow'], run: prefillCmd('/unban ') },
  { id: 'cmd-mode', name: '/mode', syntax: '/mode <target> <flags>', scope: 'Commands',
    keywords: ['mode', 'flags'], run: prefillCmd('/mode ') },
  { id: 'cmd-query', name: '/query', syntax: '/query <nick> <text>', scope: 'Commands',
    keywords: ['query', 'dm', 'pm', 'message'], run: prefillCmd('/query ') },
  { id: 'cmd-notice', name: '/notice', syntax: '/notice <target> <text>', scope: 'Commands',
    keywords: ['notice'], run: prefillCmd('/notice ') },
  { id: 'cmd-away', name: '/away', syntax: '/away [message]', scope: 'Commands',
    keywords: ['away', 'afk'], run: prefillCmd('/away ') },
  { id: 'cmd-back', name: '/back', syntax: '/back — clear away status', scope: 'Commands',
    keywords: ['back', 'here', 'return'],
    run: (c) => { if (c.networkId) c.store.setAway(c.networkId); c.close() } },
  { id: 'cmd-invite', name: '/invite', syntax: '/invite <nick> [#channel]', scope: 'Commands',
    keywords: ['invite'], run: prefillCmd('/invite ') },
  { id: 'cmd-list', name: '/list', syntax: '/list [filter]', scope: 'Commands',
    keywords: ['list', 'channels', 'browse'],
    run: (c) => { if (c.networkId) c.store.listChannels(c.networkId); c.close() } },
  { id: 'cmd-names', name: '/names', syntax: '/names [#channel]', scope: 'Commands',
    keywords: ['names', 'members', 'users'],
    run: (c) => { if (c.networkId && c.target) c.store.names(c.networkId, c.target); c.close() } },
  { id: 'cmd-op', name: '/op', syntax: '/op <nick>', scope: 'Commands',
    keywords: ['op', 'operator'], run: prefillCmd('/op ') },
  { id: 'cmd-deop', name: '/deop', syntax: '/deop <nick>', scope: 'Commands',
    keywords: ['deop'], run: prefillCmd('/deop ') },
  { id: 'cmd-voice', name: '/voice', syntax: '/voice <nick>', scope: 'Commands',
    keywords: ['voice'], run: prefillCmd('/voice ') },
  { id: 'cmd-devoice', name: '/devoice', syntax: '/devoice <nick>', scope: 'Commands',
    keywords: ['devoice'], run: prefillCmd('/devoice ') },
]
