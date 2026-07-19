import type { FastifyInstance } from 'fastify'
import { userCount } from '../src/bootstrap-admin.js'
import { issueInvite } from '../src/invites.js'

/**
 * Test helper: register a user through the REAL sign-up endpoint while respecting
 * the production invite gate. The first user in a fresh test DB is created without
 * an invite (and is promoted to admin by the sign-up hook); every subsequent user
 * is given a freshly-issued single-use invite so the server-side enforcement path
 * is exercised exactly as in production. Returns the raw inject result.
 */
export async function signUpUser(
  app: FastifyInstance,
  name: string,
  opts: { password?: string } = {},
) {
  const password = opts.password ?? 'password1234'
  const inviteCode = userCount() === 0 ? undefined : issueInvite('test-seed').code
  return app.inject({
    method: 'POST',
    url: '/api/auth/sign-up/email',
    payload: {
      email: `${name}@example.test`,
      password,
      name,
      username: name,
      ...(inviteCode ? { inviteCode } : {}),
    },
  })
}
