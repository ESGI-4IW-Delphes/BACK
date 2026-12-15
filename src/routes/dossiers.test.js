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

describe('/dossiers', () => {
  it('requires authentication', async () => {
    const response = await request(app).get('/dossiers')
    expect(response.status).toBe(401)
    expect(pool.query).not.toHaveBeenCalled()
  })

  it('creates a dossier in an open campaign with default content and budget', async () => {
    const dossier = { id: 3, campaign_id: 2, author_id: 1, title: 'Projet' }
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [{ phase: 'ouverture' }] })
      .mockResolvedValueOnce({ rows: [dossier] })

    const response = await request(app).post('/dossiers')
      .set('Authorization', tokenFor('employee'))
      .send({ campaignId: 2, title: 'Projet' })

    expect(response.status).toBe(201)
    expect(response.body).toEqual(dossier)
    expect(pool.query).toHaveBeenNthCalledWith(2, expect.stringContaining('INSERT INTO dossiers'), [
      2, 1, 'Projet', {}, 0,
    ])
  })

  it('rejects missing creation fields without querying the database', async () => {
    const response = await request(app).post('/dossiers')
      .set('Authorization', tokenFor('employee'))
      .send({ campaignId: 2 })

    expect(response.status).toBe(400)
    expect(pool.query).not.toHaveBeenCalled()
  })

  it.each([
    [[], 404, 'Campagne introuvable'],
    [[{ phase: 'fermeture' }], 409, "La campagne n'accepte plus de dossiers"],
  ])('rejects creation when the campaign is unavailable', async (rows, status, error) => {
    vi.mocked(pool.query).mockResolvedValueOnce({ rows })

    const response = await request(app).post('/dossiers')
      .set('Authorization', tokenFor('employee'))
      .send({ campaignId: 2, title: 'Projet' })

    expect(response.status).toBe(status)
    expect(response.body).toEqual({ error })
    expect(pool.query).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['employee', false],
    ['manager', false],
    ['commission', true],
    ['admin', true],
  ])('scopes the dossier list for %s', async (role, canSeeAll) => {
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [{ id: 3 }] })

    const response = await request(app).get('/dossiers')
      .set('Authorization', tokenFor(role))

    expect(response.status).toBe(200)
    expect(response.body).toEqual([{ id: 3 }])
    if (canSeeAll) {
      expect(pool.query).toHaveBeenCalledWith(expect.stringContaining('ORDER BY d.created_at DESC'))
    } else {
      expect(pool.query).toHaveBeenCalledWith(
        expect.stringContaining('WHERE d.author_id = $1'), [1]
      )
    }
  })

  it.each([
    ['employee', 1, 200],
    ['employee', 2, 403],
    ['commission', 2, 200],
    ['admin', 2, 200],
  ])('checks access to an individual dossier for %s', async (role, authorId, status) => {
    const dossier = { id: 3, author_id: authorId }
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [dossier] })

    const response = await request(app).get('/dossiers/3')
      .set('Authorization', tokenFor(role))

    expect(response.status).toBe(status)
    expect(response.body).toEqual(status === 200 ? dossier : { error: 'Accès interdit' })
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining('WHERE d.id = $1'), ['3'])
  })

  it('returns 404 for an unknown dossier', async () => {
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [] })

    const response = await request(app).get('/dossiers/99')
      .set('Authorization', tokenFor('admin'))

    expect(response.status).toBe(404)
    expect(response.body).toEqual({ error: 'Dossier introuvable' })
  })

  it.each([
    ['employee', 1],
    ['commission', 2],
    ['admin', 2],
  ])('allows %s to read authorized dossier comments', async (role, authorId) => {
    const comments = [{ id: 4, dossier_id: 3, body: 'Avis' }]
    vi.mocked(pool.query)
      .mockResolvedValueOnce({ rows: [{ author_id: authorId }] })
      .mockResolvedValueOnce({ rows: comments })

    const response = await request(app).get('/dossiers/3/comments')
      .set('Authorization', tokenFor(role))

    expect(response.status).toBe(200)
    expect(response.body).toEqual(comments)
    expect(pool.query).toHaveBeenNthCalledWith(
      2, 'SELECT * FROM comments WHERE dossier_id = $1 ORDER BY created_at', ['3']
    )
  })

  it('denies access to comments on another user’s dossier', async () => {
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [{ author_id: 2 }] })

    const response = await request(app).get('/dossiers/3/comments')
      .set('Authorization', tokenFor('employee'))

    expect(response.status).toBe(403)
    expect(response.body).toEqual({ error: 'Accès interdit' })
    expect(pool.query).toHaveBeenCalledTimes(1)
  })

  it('returns 404 for comments on an unknown dossier', async () => {
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [] })

    const response = await request(app).get('/dossiers/99/comments')
      .set('Authorization', tokenFor('admin'))

    expect(response.status).toBe(404)
    expect(response.body).toEqual({ error: 'Dossier introuvable' })
    expect(pool.query).toHaveBeenCalledTimes(1)
  })
})

describe('GET /dossiers/stats', () => {
  it('forbids employees', async () => {
    const response = await request(app).get('/dossiers/stats')
      .set('Authorization', tokenFor('employee'))

    expect(response.status).toBe(403)
    expect(pool.query).not.toHaveBeenCalled()
  })

  it('returns counts and budgets by status, with zeros for missing statuses', async () => {
    vi.mocked(pool.query).mockResolvedValueOnce({
      rows: [
        { status: 'pending', count: 2, budget: 15000 },
        { status: 'approved', count: 1, budget: 8000 },
      ],
    })

    const response = await request(app).get('/dossiers/stats')
      .set('Authorization', tokenFor('commission'))

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      total: 3,
      byStatus: {
        pending: { count: 2, budget: 15000 },
        approved: { count: 1, budget: 8000 },
        rejected: { count: 0, budget: 0 },
      },
    })
  })
})
