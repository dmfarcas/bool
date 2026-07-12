// packages/client/src/dev-seed.ts
import { useChat } from './store/chat-store.js'
import type { NetworkState, TargetState } from './store/types.js'

export const DEMO_FIXTURE: {
  networks: Record<number, NetworkState>
  targets: Record<string, TargetState>
  selected: string
} = {
  networks: {
    1: { id: 1, name: 'Libera.Chat', host: 'irc.libera.chat', nick: 'you', connected: true },
  },
  targets: {
    '1:#bool': { networkId: 1, target: '#bool', kind: 'channel', unread: 0,
                 names: [{ nick: 'ada', modes: ['@'] }, { nick: 'lin', modes: ['+'] }, { nick: 'kai', modes: [] }] },
    '1:#general': { networkId: 1, target: '#general', kind: 'channel', unread: 3,
                    names: [{ nick: 'ada', modes: [] }, { nick: 'kai', modes: [] }] },
    '1:ada': { networkId: 1, target: 'ada', kind: 'pm', unread: 0, names: [] },
  },
  selected: '1:#bool',
}

export function seedDemo(): void {
  useChat.setState({
    networks: structuredClone(DEMO_FIXTURE.networks) as Record<number, NetworkState>,
    targets: structuredClone(DEMO_FIXTURE.targets) as Record<string, TargetState>,
    selected: DEMO_FIXTURE.selected,
  })
}
