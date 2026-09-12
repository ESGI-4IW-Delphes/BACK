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

describe('/dossiers/:id/decision', () => {
  it.each(['commission', 'admin'])('records a decision by %s', async (role) => {
    const dossier = { id: 3, status: 'approved', decided_by: 1 }
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [dossier] })

    const response = await request(app).patch('/dossiers/3/decision')
      .set('Authorization', tokenFor(role))
      .send({ decision: 'approved' })

    expect(response.status).toBe(200)
    expect(response.body).toEqual(dossier)
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining("WHERE id = $3 AND status = 'pending'"),
      ['approved', 1, '3']
    )
  })

  it('rejects invalid decisions without querying the database', async () => {
    const response = await request(app).patch('/dossiers/3/decision')
      .set('Authorization', tokenFor('admin'))
      .send({ decision: 'pending' })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Décision invalide' })
    expect(pool.query).not.toHaveBeenCalled()
  })

  it('returns a conflict for a missing or already decided dossier', async () => {
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [] })

    const response = await request(app).patch('/dossiers/3/decision')
      .set('Authorization', tokenFor('admin'))
      .send({ decision: 'rejected' })

    expect(response.status).toBe(409)
    expect(response.body).toEqual({ error: 'Dossier introuvable ou déjà traité' })
  })
})

describe('/dossiers/:id/comments', () => {
  it.each(['commission', 'admin'])('creates a comment by %s', async (role) => {
    const comment = { id: 4, dossier_id: 3, author_id: 1, body: 'Avis' }
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [comment] })

    const response = await request(app).post('/dossiers/3/comments')
      .set('Authorization', tokenFor(role))
      .send({ body: 'Avis' })

    expect(response.status).toBe(201)
    expect(response.body).toEqual(comment)
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO comments'), [
      '3', 1, 'Avis',
    ])
  })

  it('rejects an empty comment', async () => {
    const response = await request(app).post('/dossiers/3/comments')
      .set('Authorization', tokenFor('admin'))
      .send({ body: '' })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Commentaire vide' })
    expect(pool.query).not.toHaveBeenCalled()
  })

  it('lists comments for an authenticated employee', async () => {
    const comments = [{ id: 4, dossier_id: 3, body: 'Avis' }]
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: comments })

    const response = await request(app).get('/dossiers/3/comments')
      .set('Authorization', tokenFor('employee'))

    expect(response.status).toBe(200)
    expect(response.body).toEqual(comments)
    expect(pool.query).toHaveBeenCalledWith(
      'SELECT * FROM comments WHERE dossier_id = $1 ORDER BY created_at', ['3']
    )
  })
})

describe('authorization', () => {
  it.each([
    ['patch', '/dossiers/3/decision', { decision: 'approved' }],
    ['post', '/dossiers/3/comments', { body: 'Avis' }],
  ])('rejects %s without an authorized role', async (method, url, body) => {
    const anonymous = await request(app)[method](url).send(body)
    const employee = await request(app)[method](url)
      .set('Authorization', tokenFor('employee'))
      .send(body)

    expect(anonymous.status).toBe(401)
    expect(employee.status).toBe(403)
    expect(pool.query).not.toHaveBeenCalled()
  })

  it('requires authentication to list comments', async () => {
    const response = await request(app).get('/dossiers/3/comments')

    expect(response.status).toBe(401)
    expect(pool.query).not.toHaveBeenCalled()
  })
})
