// packages/client/src/dev-seed.ts
import { useChat } from './store/chat-store.js'
import type { NetworkState, TargetState } from './store/types.js'
import type { StoredMsg } from '@bool/shared'

export const DEMO_FIXTURE: {
  networks: Record<number, NetworkState>
  targets: Record<string, TargetState>
  selected: string
  messages: Record<string, StoredMsg[]>
} = {
  networks: {
    1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'you', connected: true, state: 'registered' },
  },
  targets: {
    '1:#bool': { networkId: 1, target: '#bool', kind: 'channel', unread: 0,
                 names: [{ nick: 'ada', modes: ['@'] }, { nick: 'lin', modes: ['+'] }, { nick: 'kai', modes: [] }] },
    '1:#general': { networkId: 1, target: '#general', kind: 'channel', unread: 3,
                    names: [{ nick: 'ada', modes: [] }, { nick: 'kai', modes: [] }] },
    '1:ada': { networkId: 1, target: 'ada', kind: 'pm', unread: 0, names: [] },
  },
  selected: '1:#bool',
  messages: {
    '1:#bool': [
      {
        id: 1,
        networkId: 1,
        target: '#bool',
        sender: 'ada',
        kind: 'privmsg',
        body: 'Welcome to #bool — the open-source IRC client!',
        ts: 1_700_000_000_000,
      },
      {
        id: 2,
        networkId: 1,
        target: '#bool',
        sender: 'lin',
        kind: 'privmsg',
        body: 'Hey all! Just pushed the new theme switcher.',
        ts: 1_700_000_060_000,
      },
      {
        id: 3,
        networkId: 1,
        target: '#bool',
        sender: 'you',
        kind: 'privmsg',
        body: 'Looks great. Dark mode is chef\'s kiss.',
        ts: 1_700_000_120_000,
      },
    ],
  },
}

export function seedDemo(): void {
  useChat.setState({
    networks: structuredClone(DEMO_FIXTURE.networks) as Record<number, NetworkState>,
    targets: structuredClone(DEMO_FIXTURE.targets) as Record<string, TargetState>,
    selected: DEMO_FIXTURE.selected,
    messages: structuredClone(DEMO_FIXTURE.messages) as Record<string, StoredMsg[]>,
  })
}
