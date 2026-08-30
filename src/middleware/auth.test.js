import express from 'express'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { app } from '../app.js'
import { pool } from '../db.js'
import { requireAuth, requireRole } from './auth.js'

vi.mock('../db.js', () => ({ pool: { query: vi.fn() } }))

const secret = 'test-secret'

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', secret)
  vi.mocked(pool.query).mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('GET /auth/me', () => {
  it('returns the authenticated user', async () => {
    const user = { id: 1, email: 'employee@example.com', first_name: 'Ada', last_name: 'Lovelace', role: 'employee' }
    const token = jwt.sign({ sub: user.id, role: user.role }, secret)
    vi.mocked(pool.query).mockResolvedValue({ rows: [user] })

    const response = await request(app).get('/auth/me').set('Authorization', `Bearer ${token}`)

    expect(response.status).toBe(200)
    expect(response.body).toEqual(user)
    expect(pool.query).toHaveBeenCalledWith(
      'SELECT id, email, first_name, last_name, role FROM users WHERE id = $1',
      [user.id]
    )
  })

  it.each([undefined, 'Basic abc', 'Bearer '])('rejects missing bearer credentials', async (header) => {
    const call = request(app).get('/auth/me')
    if (header !== undefined) call.set('Authorization', header)

    const response = await call

    expect(response.status).toBe(401)
    expect(response.body).toEqual({ error: 'Token manquant' })
    expect(pool.query).not.toHaveBeenCalled()
  })

  it.each([
    'invalid-token',
    jwt.sign({ sub: 1, role: 'employee' }, secret, { expiresIn: -1 }),
  ])('rejects an invalid or expired token', async (token) => {
    const response = await request(app).get('/auth/me').set('Authorization', `Bearer ${token}`)

    expect(response.status).toBe(401)
    expect(response.body).toEqual({ error: 'Token invalide ou expiré' })
    expect(pool.query).not.toHaveBeenCalled()
  })
})

describe('requireRole', () => {
  const protectedApp = express()
  protectedApp.get('/', requireAuth, requireRole('manager', 'admin'), (req, res) => {
    res.json(req.user)
  })

  it.each([
    ['manager', 200],
    ['admin', 200],
    ['employee', 403],
  ])('allows only configured roles: %s', async (role, status) => {
    const token = jwt.sign({ sub: 1, role }, secret)
    const response = await request(protectedApp).get('/').set('Authorization', `Bearer ${token}`)

    expect(response.status).toBe(status)
    expect(response.body).toEqual(
      status === 200 ? { id: 1, role } : { error: 'Accès interdit' }
    )
  })
})
