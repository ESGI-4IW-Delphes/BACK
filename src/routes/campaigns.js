import { Router } from 'express'
import { pool } from '../db.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

export const campaignsRouter = Router()

campaignsRouter.use(requireAuth)

campaignsRouter.get('/', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM campaigns ORDER BY created_at DESC')
  res.json(rows)
})

campaignsRouter.post('/', requireRole('admin'), async (req, res) => {
  const { name, description, budgetTotal, startsAt, endsAt } = req.body
  if (!name) {
    return res.status(400).json({ error: 'Nom manquant' })
  }
  const { rows } = await pool.query(
    `INSERT INTO campaigns (name, description, budget_total, starts_at, ends_at, created_by)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [name, description, budgetTotal ?? 0, startsAt, endsAt, req.user.id]
  )
  res.status(201).json(rows[0])
})

campaignsRouter.patch('/:id/phase', requireRole('admin'), async (req, res) => {
  const { phase } = req.body
  if (!['ouverture', 'fermeture', 'cloture'].includes(phase)) {
    return res.status(400).json({ error: 'Phase invalide' })
  }
  const { rows } = await pool.query(
    'UPDATE campaigns SET phase = $1 WHERE id = $2 RETURNING *',
    [phase, req.params.id]
  )
  if (!rows[0]) {
    return res.status(404).json({ error: 'Campagne introuvable' })
  }
  res.json(rows[0])
})