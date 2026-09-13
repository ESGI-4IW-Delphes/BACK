import jwt from 'jsonwebtoken'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { app } from '../app.js'
import { pool } from '../db.js'

vi.mock('../db.js', () => ({ pool: { query: vi.fn() } }))

const secret = 'test-secret'
const tokenFor = (role) => `Bearer ${jwt.sign({ sub: 1, role }, secret)}`

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', secret)
  vi.mocked(pool.query).mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('/users', () => {
  it('requires an authenticated administrator', async () => {
    const anonymous = await request(app).get('/users')
    const employee = await request(app).get('/users').set('Authorization', tokenFor('employee'))

    expect(anonymous.status).toBe(401)
    expect(employee.status).toBe(403)
    expect(pool.query).not.toHaveBeenCalled()
  })

  it('lists public user fields', async () => {
    const users = [{ id: 2, email: 'user@example.com', role: 'employee', status: 'active' }]
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: users })

    const response = await request(app).get('/users').set('Authorization', tokenFor('admin'))

    expect(response.status).toBe(200)
    expect(response.body).toEqual(users)
    expect(pool.query).toHaveBeenCalledWith(
      'SELECT id, email, first_name, last_name, role, status FROM users ORDER BY id'
    )
  })

  it.each([
    ['role', 'commission'],
    ['status', 'suspended'],
  ])('updates a user %s', async (field, value) => {
    const user = { id: 2, email: 'user@example.com', [field]: value }
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [user] })

    const response = await request(app).patch(`/users/2/${field}`)
      .set('Authorization', tokenFor('admin'))
      .send({ [field]: value })

    expect(response.status).toBe(200)
    expect(response.body).toEqual(user)
    expect(pool.query).toHaveBeenCalledWith(
      `UPDATE users SET ${field} = $1 WHERE id = $2 RETURNING id, email, role, status`,
      [value, '2']
    )
  })

  it.each([
    ['role', 'owner', 'Rôle invalide'],
    ['status', 'invited', 'Statut invalide'],
  ])('rejects an invalid %s', async (field, value, error) => {
    const response = await request(app).patch(`/users/2/${field}`)
      .set('Authorization', tokenFor('admin'))
      .send({ [field]: value })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error })
    expect(pool.query).not.toHaveBeenCalled()
  })

  it.each(['1', '01'])('prevents changing the administrator’s own status with id %s', async (id) => {
    const response = await request(app).patch(`/users/${id}/status`)
      .set('Authorization', tokenFor('admin'))
      .send({ status: 'suspended' })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Vous ne pouvez pas modifier votre propre statut' })
    expect(pool.query).not.toHaveBeenCalled()
  })

  it.each([
    ['role', 'employee'],
    ['status', 'active'],
  ])('returns 404 when updating a missing user %s', async (field, value) => {
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [] })

    const response = await request(app).patch(`/users/2/${field}`)
      .set('Authorization', tokenFor('admin'))
      .send({ [field]: value })

    expect(response.status).toBe(404)
    expect(response.body).toEqual({ error: 'Utilisateur introuvable' })
  })
})
