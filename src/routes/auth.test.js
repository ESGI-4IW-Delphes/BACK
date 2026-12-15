import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { app } from '../app.js'
import { pool } from '../db.js'

vi.mock('../db.js', () => ({ pool: { query: vi.fn() } }))
vi.mock('bcrypt', () => ({ default: { hash: vi.fn(), compare: vi.fn() } }))
vi.mock('jsonwebtoken', () => ({ default: { sign: vi.fn() } }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('JWT_SECRET', 'test-secret')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('POST /auth/register', () => {
  const input = {
    email: 'employee@example.com',
    password: 'password',
    firstName: 'Ada',
    lastName: 'Lovelace',
  }

  it('creates an employee with a hashed password', async () => {
    const user = { id: 1, email: input.email, first_name: 'Ada', last_name: 'Lovelace', role: 'employee' }
    vi.mocked(bcrypt.hash).mockResolvedValue('password-hash')
    vi.mocked(pool.query).mockResolvedValue({ rows: [user] })

    const response = await request(app).post('/auth/register').send(input)

    expect(response.status).toBe(201)
    expect(response.body).toEqual(user)
    expect(bcrypt.hash).toHaveBeenCalledWith(input.password, 10)
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO users'), [
      input.email, 'password-hash', input.firstName, input.lastName,
    ])
  })

  it('rejects missing fields', async () => {
    const response = await request(app).post('/auth/register').send({ email: input.email })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Champs manquants' })
    expect(pool.query).not.toHaveBeenCalled()
  })

  it('rejects a duplicate email', async () => {
    vi.mocked(bcrypt.hash).mockResolvedValue('password-hash')
    vi.mocked(pool.query).mockRejectedValue({ code: '23505' })

    const response = await request(app).post('/auth/register').send(input)

    expect(response.status).toBe(409)
    expect(response.body).toEqual({ error: 'Email déjà utilisé' })
  })
})

describe.each([
  ['/auth/register', { email: 'employee@example.com', firstName: 'Ada', lastName: 'Lovelace' }],
  ['/auth/accept-invite', { token: 'invite-token' }],
])('password validation for POST %s', (path, fields) => {
  it.each(['1234567', 12345678, { value: 'password' }])(
    'rejects invalid password %j before hashing or querying',
    async (password) => {
      const response = await request(app).post(path).send({ ...fields, password })

      expect(response.status).toBe(400)
      expect(response.body).toEqual({ error: 'Le mot de passe doit faire au moins 8 caractères' })
      expect(bcrypt.hash).not.toHaveBeenCalled()
      expect(pool.query).not.toHaveBeenCalled()
    }
  )

  it('accepts a password of exactly eight characters', async () => {
    vi.mocked(bcrypt.hash).mockResolvedValue('password-hash')
    vi.mocked(pool.query).mockResolvedValue({ rows: [{ id: 1 }] })

    const response = await request(app).post(path).send({ ...fields, password: '12345678' })

    expect(response.status).toBe(path === '/auth/register' ? 201 : 200)
    expect(bcrypt.hash).toHaveBeenCalledWith('12345678', 10)
    expect(pool.query).toHaveBeenCalled()
  })

  it('preserves the missing-fields error for an empty password', async () => {
    const response = await request(app).post(path).send({ ...fields, password: '' })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Champs manquants' })
    expect(bcrypt.hash).not.toHaveBeenCalled()
    expect(pool.query).not.toHaveBeenCalled()
  })
})

describe('POST /auth/login', () => {
  const input = { email: 'employee@example.com', password: 'password' }
  const user = {
    id: 1,
    email: input.email,
    password_hash: 'password-hash',
    role: 'employee',
    status: 'active',
  }

  it('returns a token and public user details for an active user', async () => {
    vi.mocked(pool.query).mockResolvedValue({ rows: [user] })
    vi.mocked(bcrypt.compare).mockResolvedValue(true)
    vi.mocked(jwt.sign).mockReturnValue('signed-token')

    const response = await request(app).post('/auth/login').send(input)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      token: 'signed-token',
      user: { id: user.id, email: user.email, role: user.role },
    })
    expect(bcrypt.compare).toHaveBeenCalledWith(input.password, user.password_hash)
    expect(jwt.sign).toHaveBeenCalledWith(
      { sub: user.id, role: user.role },
      'test-secret',
      { expiresIn: '8h' }
    )
  })

  it.each([
    ['unknown user', [], false],
    ['incorrect password', [user], false],
    ['inactive user', [{ ...user, status: 'suspended' }], true],
  ])('rejects an %s', async (_label, rows, passwordMatches) => {
    vi.mocked(pool.query).mockResolvedValue({ rows })
    vi.mocked(bcrypt.compare).mockResolvedValue(passwordMatches)

    const response = await request(app).post('/auth/login').send(input)

    expect(response.status).toBe(401)
    expect(response.body).toEqual({ error: 'Identifiants invalides' })
    expect(jwt.sign).not.toHaveBeenCalled()
  })
})
