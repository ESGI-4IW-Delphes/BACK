import fs from 'node:fs'
import path from 'node:path'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from '../../src/app.js'
import { pool } from '../../src/db.js'

const password = 'Secret123!'
let admin, employee, other, commission
let campaignId, dossierId

async function resetDatabase() {
  const url = new URL(process.env.DATABASE_URL)
  if (url.hostname !== 'localhost' || url.port !== '5433' || url.pathname !== '/kairos_test' || url.search) {
    throw new Error('Refus : ces tests ne tournent que sur la base locale kairos_test')
  }
  const { rows } = await pool.query('SELECT current_database() AS name')
  if (rows[0].name !== 'kairos_test') {
    throw new Error('Refus : la connexion ne pointe pas vers la base kairos_test')
  }
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
  const dir = path.resolve('db')
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
  for (const file of files) {
    await pool.query(fs.readFileSync(path.join(dir, file), 'utf8'))
  }
}

async function register(email) {
  const res = await request(app)
    .post('/auth/register')
    .send({ email, password, firstName: 'Test', lastName: email })
  expect(res.status).toBe(201)
}

async function login(email) {
  const res = await request(app).post('/auth/login').send({ email, password })
  expect(res.status).toBe(200)
  expect(res.body.token).toBeTruthy()
  return `Bearer ${res.body.token}`
}

beforeAll(async () => {
  await resetDatabase()
  await register('admin@test.fr')
  await register('employee@test.fr')
  await register('other@test.fr')
  await pool.query("UPDATE users SET role = 'admin' WHERE email = 'admin@test.fr'")
  admin = await login('admin@test.fr')
  employee = await login('employee@test.fr')
  other = await login('other@test.fr')
})

afterAll(async () => {
  await pool.end()
})

describe('parcours complet', () => {
  it("l'admin invite un membre de la commission qui active son compte", async () => {
    const invite = await request(app)
      .post('/users/invite')
      .set('Authorization', admin)
      .send({ email: 'commission@test.fr', firstName: 'Cora', lastName: 'Mission', role: 'commission' })
    expect(invite.status).toBe(201)

    const accept = await request(app)
      .post('/auth/accept-invite')
      .send({ token: invite.body.inviteToken, password })
    expect(accept.status).toBe(200)

    commission = await login('commission@test.fr')
  })

  it("l'admin crée une campagne ouverte", async () => {
    const res = await request(app)
      .post('/campaigns')
      .set('Authorization', admin)
      .send({ name: 'Campagne 2027', budgetTotal: 50000 })
    expect(res.status).toBe(201)
    expect(res.body.phase).toBe('ouverture')
    campaignId = res.body.id
  })

  it("un employé dépose un dossier pendant l'ouverture", async () => {
    const res = await request(app)
      .post('/dossiers')
      .set('Authorization', employee)
      .send({ campaignId, title: 'Migration cloud', budgetRequested: 12000 })
    expect(res.status).toBe(201)
    expect(res.body.status).toBe('pending')
    dossierId = res.body.id
  })

  it("un autre employé ne peut pas lire ce dossier", async () => {
    const res = await request(app).get(`/dossiers/${dossierId}`).set('Authorization', other)
    expect(res.status).toBe(403)
  })

  it("un employé ne peut pas décider d'un dossier", async () => {
    const res = await request(app)
      .patch(`/dossiers/${dossierId}/decision`)
      .set('Authorization', employee)
      .send({ decision: 'approved' })
    expect(res.status).toBe(403)
  })

  it('le dépôt est refusé quand la campagne est en fermeture', async () => {
    const phase = await request(app)
      .patch(`/campaigns/${campaignId}/phase`)
      .set('Authorization', admin)
      .send({ phase: 'fermeture' })
    expect(phase.status).toBe(200)
    const res = await request(app)
      .post('/dossiers')
      .set('Authorization', employee)
      .send({ campaignId, title: 'Trop tard' })
    expect(res.status).toBe(409)
  })

  it('la commission approuve le dossier, une seule fois', async () => {
    const first = await request(app)
      .patch(`/dossiers/${dossierId}/decision`)
      .set('Authorization', commission)
      .send({ decision: 'approved' })
    expect(first.status).toBe(200)
    expect(first.body.status).toBe('approved')

    const second = await request(app)
      .patch(`/dossiers/${dossierId}/decision`)
      .set('Authorization', commission)
      .send({ decision: 'rejected' })
    expect(second.status).toBe(409)
  })
})
