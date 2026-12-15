import jwt from 'jsonwebtoken'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { app } from '../app.js'
import { pool } from '../db.js'

vi.mock('../db.js', () => ({ pool: { query: vi.fn() } }))

const secret = 'test-secret'
const tokenFor = (role, id = 1) => `Bearer ${jwt.sign({ sub: id, role }, secret)}`

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', secret)
  vi.mocked(pool.query).mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('PATCH /dossiers/:id/decision', () => {
  it('forbids employees', async () => {
    const response = await request(app).patch('/dossiers/5/decision')
      .set('Authorization', tokenFor('employee'))
      .send({ decision: 'approved' })

    expect(response.status).toBe(403)
    expect(pool.query).not.toHaveBeenCalled()
  })

  it('rejects an invalid decision without querying the database', async () => {
    const response = await request(app).patch('/dossiers/5/decision')
      .set('Authorization', tokenFor('commission'))
      .send({ decision: 'maybe' })

    expect(response.status).toBe(400)
    expect(pool.query).not.toHaveBeenCalled()
  })

  it('returns 404 when the dossier does not exist', async () => {
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [] })

    const response = await request(app).patch('/dossiers/5/decision')
      .set('Authorization', tokenFor('commission'))
      .send({ decision: 'approved' })

    expect(response.status).toBe(404)
    expect(pool.query).toHaveBeenCalledTimes(1)
  })

  it('refuses to decide while the campaign is still open', async () => {
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [{ phase: 'ouverture' }] })

    const response = await request(app).patch('/dossiers/5/decision')
      .set('Authorization', tokenFor('commission'))
      .send({ decision: 'approved' })

    expect(response.status).toBe(409)
    expect(response.body).toEqual({ error: 'La campagne est encore ouverte aux dépôts' })
    expect(pool.query).toHaveBeenCalledTimes(1)
  })

  it('records the decision once the campaign is closed', async () => {
    const dossier = { id: 5, status: 'approved', decided_by: 7 }
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [{ phase: 'fermeture' }] })
      .mockResolvedValueOnce({ rows: [dossier] })

    const response = await request(app).patch('/dossiers/5/decision')
      .set('Authorization', tokenFor('commission', 7))
      .send({ decision: 'approved' })

    expect(response.status).toBe(200)
    expect(response.body).toEqual(dossier)
    expect(pool.query).toHaveBeenNthCalledWith(2, expect.stringContaining('UPDATE dossiers'), [
      'approved', 7, '5',
    ])
  })

  it('returns 409 when the dossier is already decided', async () => {
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [{ phase: 'cloture' }] })
      .mockResolvedValueOnce({ rows: [] })

    const response = await request(app).patch('/dossiers/5/decision')
      .set('Authorization', tokenFor('admin'))
      .send({ decision: 'rejected' })

    expect(response.status).toBe(409)
  })
})

describe('POST /dossiers/:id/comments', () => {
  it('returns 404 when the dossier does not exist', async () => {
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [] })

    const response = await request(app).post('/dossiers/99/comments')
      .set('Authorization', tokenFor('commission'))
      .send({ body: 'Bonjour' })

    expect(response.status).toBe(404)
    expect(pool.query).toHaveBeenCalledTimes(1)
  })

  it('adds a comment to an existing dossier', async () => {
    const comment = { id: 1, dossier_id: 5, author_id: 7, body: 'Bonjour' }
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [{ id: 5 }] })
      .mockResolvedValueOnce({ rows: [comment] })

    const response = await request(app).post('/dossiers/5/comments')
      .set('Authorization', tokenFor('commission', 7))
      .send({ body: 'Bonjour' })

    expect(response.status).toBe(201)
    expect(response.body).toEqual(comment)
  })

  it('rejects an empty comment', async () => {
    const response = await request(app).post('/dossiers/5/comments')
      .set('Authorization', tokenFor('commission'))
      .send({})

    expect(response.status).toBe(400)
    expect(pool.query).not.toHaveBeenCalled()
  })
})