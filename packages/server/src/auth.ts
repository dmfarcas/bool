import { betterAuth } from 'better-auth'
import { username, admin } from 'better-auth/plugins'
import { APIError } from 'better-auth/api'
import { getDb } from './db.js'
import { userCount } from './bootstrap-admin.js'
import { validateInvite, consumeInvite } from './invites.js'

const adminUserIds = (process.env.BOOL_ADMIN_IDS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

const trustedOrigins = (process.env.BOOL_TRUSTED_ORIGINS ?? 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

/** Pull the invite code out of the sign-up request body, if present. */
function inviteCodeFromContext(ctx: unknown): string | null {
  const body = (ctx as { body?: Record<string, unknown> } | null | undefined)?.body
  const raw = body?.inviteCode
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null
}

export const auth = betterAuth({
  database: getDb(),
  emailAndPassword: { enabled: true },
  trustedOrigins,
  databaseHooks: {
    user: {
      create: {
        // SERVER-SIDE enforcement of the invite gate + first-user→admin bootstrap.
        // This fires for EVERY user creation, including direct POSTs to
        // `/api/auth/sign-up/email`, so it cannot be bypassed from the client.
        before: async (user, ctx) => {
          // (a) The very first account bootstraps the admin. Re-checked here at
          // creation time against the real user table (not the UI, not a probe).
          if (userCount() === 0) {
            return { data: { ...user, role: 'admin' } }
          }
          // The invite gate only governs PUBLIC self-registration. Users created
          // by an authenticated admin (POST /api/auth/admin/create-user) are
          // already authorized and must not require an invite.
          const path = (ctx as { path?: string } | null | undefined)?.path
          if (path !== '/sign-up/email') {
            return { data: user }
          }
          // (b) Every subsequent public registration MUST present a valid,
          // unused invite — enforced here so it cannot be bypassed by calling
          // /api/auth/sign-up/email directly.
          const code = inviteCodeFromContext(ctx)
          if (!code || !validateInvite(code)) {
            throw new APIError('FORBIDDEN', {
              message: 'A valid invite code is required to register.',
            })
          }
          return { data: user }
        },
        // Mark the invite used atomically once the user row is committed. The
        // before-hook already guaranteed the code is valid+unused; consumeInvite
        // is a single-row conditional UPDATE so it is safe under races.
        after: async (user, ctx) => {
          const code = inviteCodeFromContext(ctx)
          if (code) consumeInvite(code, (user as { id: string }).id)
        },
      },
    },
  },
  plugins: [username(), admin({ defaultRole: 'user', adminRoles: ['admin'], adminUserIds })],
})
