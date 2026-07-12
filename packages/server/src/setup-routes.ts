import type { FastifyInstance } from 'fastify'
import { getDb } from './db.js'
import { ensureAppSchema } from './schema.js'
import { getSessionFromHeaders } from './auth-routes.js'
import { isAdmin } from './bootstrap-admin.js'
import { issueInvite, validateInvite } from './invites.js'

function userCount(): number {
  // Better Auth owns the `user` table (created by `better-auth migrate`). Guard the
  // query so setup-status still works before migrations have run in a fresh test DB.
  try {
    const row = getDb().prepare('SELECT COUNT(*) AS cnt FROM user').get() as { cnt: number }
    return row.cnt
  } catch {
    return 0
  }
}

export async function registerSetup(app: FastifyInstance): Promise<void> {
  ensureAppSchema(getDb())

  app.get('/api/setup-status', async () => ({ needsSetup: userCount() === 0 }))

  app.get<{ Params: { code: string } }>('/api/invites/:code', async (request) => ({
    valid: validateInvite(request.params.code),
  }))

  app.post('/api/invites', async (request, reply) => {
    const session = await getSessionFromHeaders(request.headers)
    if (!session || !isAdmin(session)) return reply.status(401).send({ error: 'unauthorized' })
    return reply.send(issueInvite(session.user.id))
  })
}
