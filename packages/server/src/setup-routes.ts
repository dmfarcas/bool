import type { FastifyInstance } from 'fastify'
import { getDb } from './db.js'
import { ensureAppSchema } from './schema.js'
import { auth } from './auth.js'
import { getSessionFromHeaders } from './auth-routes.js'
import { isAdmin, userCount } from './bootstrap-admin.js'
import { issueInvite, validateInvite } from './invites.js'

interface SetupBody {
  email?: string
  password?: string
  name?: string
  username?: string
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

  // Server-gated first-admin bootstrap. This is the only endpoint that may create
  // an account WITHOUT an invite, and it is gated on `userCount() === 0`
  // re-checked at creation time. If any user already exists it returns 409 — it
  // never falls back to the UI branch or the setup-status probe. The account it
  // creates is promoted to admin by the `user.create.before` hook in auth.ts.
  app.post<{ Body: SetupBody }>('/api/setup', async (request, reply) => {
    if (userCount() !== 0) {
      return reply.status(409).send({ error: 'setup_already_completed' })
    }
    const { email, password, name, username } = request.body ?? {}
    if (!email || !password || !username) {
      return reply.status(400).send({ error: 'missing_fields' })
    }
    try {
      await auth.api.signUpEmail({
        body: { email, password, name: name ?? username, username },
      })
    } catch (err) {
      const status =
        typeof err === 'object' && err && 'statusCode' in err
          ? Number((err as { statusCode: unknown }).statusCode) || 400
          : 400
      const message =
        typeof err === 'object' && err && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Could not create the admin account'
      return reply.status(status).send({ error: message })
    }
    return reply.send({ ok: true })
  })
}
