import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { app } from './app.js'
import { pool } from './db.js'

vi.mock('./db.js', () => ({
  pool: { query: vi.fn() },
}))

afterEach(() => {
  vi.restoreAllMocks()
})

describe('GET /health', () => {
  it('reports the database as up when the query succeeds', async () => {
    vi.mocked(pool.query).mockResolvedValueOnce({})

    const response = await request(app).get('/health')

    expect(pool.query).toHaveBeenCalledWith('SELECT 1')
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'ok', db: 'up' })
  })

  it('reports the database as down when the query fails', async () => {
    const error = new Error('database unavailable')
    vi.mocked(pool.query).mockRejectedValueOnce(error)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await request(app).get('/health')

    expect(response.status).toBe(500)
    expect(response.body).toEqual({ status: 'error', db: 'down' })
    expect(log).toHaveBeenCalledWith('Health check database query failed:', error)
  })
})
