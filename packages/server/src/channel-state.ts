import { getDb } from './db.js'

export function upsertJoined(networkId: number, name: string): void {
  getDb()
    .prepare(
      `INSERT INTO channels (network_id, name, joined) VALUES (?, ?, 1)
       ON CONFLICT(network_id, name) DO UPDATE SET joined = 1`,
    )
    .run(networkId, name)
}

export function markParted(networkId: number, name: string): void {
  getDb().prepare(`UPDATE channels SET joined = 0 WHERE network_id = ? AND name = ?`).run(networkId, name)
}

export function listJoined(networkId: number): string[] {
  const rows = getDb()
    .prepare(`SELECT name FROM channels WHERE network_id = ? AND joined = 1 ORDER BY name`)
    .all(networkId) as { name: string }[]
  return rows.map((r) => r.name)
}
