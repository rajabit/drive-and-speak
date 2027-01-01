import { randomBytes } from 'node:crypto'
import { type Context, Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { AccountsFault, type Lingua } from './lingua'
import { localPath, withFailure } from './returnPath'

/** Holds the learner's token, where scripts cannot read it. */
const ACCOUNT_COOKIE = { name: 'ds_account', path: '/api' }
/** As long as the token itself lasts. */
const ACCOUNT_SECONDS = 30 * 24 * 60 * 60
/** Ties the way back from the website to the browser that set out. */
const SIGN_IN_COOKIE = { name: 'ds_sign_in', path: '/api/auth' }
/** Enough to register for an account on the way. */
const SIGN_IN_SECONDS = 15 * 60

export const tokenOf = (c: Context) => getCookie(c, ACCOUNT_COOKIE.name)
export const forgetToken = (c: Context) =>
  deleteCookie(c, ACCOUNT_COOKIE.name, { path: ACCOUNT_COOKIE.path })

/** Signing in with a LinguaCulture account, by a visit to the website and back. */
export function signInRoutes(lingua: Lingua) {
  const { publicUrl, secureCookie: secure } = lingua.config
  const app = new Hono()

  app.get('/start', (c) => {
    const state = randomBytes(24).toString('base64url')
    setCookie(c, SIGN_IN_COOKIE.name, `${state}.${localPath(c.req.query('return'))}`, {
      path: SIGN_IN_COOKIE.path,
      httpOnly: true,
      // The learner comes back by following a link from the website, which Strict would not allow.
      sameSite: 'Lax',
      secure,
      maxAge: SIGN_IN_SECONDS,
    })
    return c.redirect(`${publicUrl}/connect/drive?state=${state}`)
  })

  app.get('/callback', async (c) => {
    const [, state, path] = getCookie(c, SIGN_IN_COOKIE.name)?.match(/^([\w-]+)\.(.*)$/) ?? []
    deleteCookie(c, SIGN_IN_COOKIE.name, { path: SIGN_IN_COOKIE.path })
    // Checked again: another site under the same domain could have set this cookie.
    const back = localPath(path)
    const code = c.req.query('code')
    if (!state || c.req.query('state') !== state || !code) return c.redirect(withFailure(back))

    const token = await lingua.signIn(code).catch((error) => {
      if (!(error instanceof AccountsFault)) throw error
      console.error(error.message)
      return null
    })
    if (!token) return c.redirect(withFailure(back))
    setCookie(c, ACCOUNT_COOKIE.name, token, {
      path: ACCOUNT_COOKIE.path,
      httpOnly: true,
      sameSite: 'Strict',
      secure,
      maxAge: ACCOUNT_SECONDS,
    })
    return c.redirect(back)
  })

  app.post('/sign-out', (c) => {
    const token = tokenOf(c)
    if (token) lingua.signOut(token)
    forgetToken(c)
    return c.body(null, 204)
  })

  return app
}
