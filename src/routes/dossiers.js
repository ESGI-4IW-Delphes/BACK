import { Router } from 'express'
import { pool } from '../db.js'
import { requireAuth } from '../middleware/auth.js'

export const dossiersRouter = Router()

dossiersRouter.use(requireAuth)

// Dossier + nom de l'auteur et de la campagne, pour que le front n'ait pas à les rechercher
const DOSSIER_SELECT = `
  SELECT d.*,
         u.first_name AS author_first_name,
         u.last_name  AS author_last_name,
         u.email      AS author_email,
         c.name       AS campaign_name
  FROM dossiers d
  JOIN users u ON u.id = d.author_id
  JOIN campaigns c ON c.id = d.campaign_id`

dossiersRouter.post('/', async (req, res) => {
  const { campaignId, title, content, budgetRequested } = req.body
  if (!campaignId || !title) {
    return res.status(400).json({ error: 'Champs manquants' })
  }
  const campaign = await pool.query('SELECT phase FROM campaigns WHERE id = $1', [campaignId])
  if (!campaign.rows[0]) {
    return res.status(404).json({ error: 'Campagne introuvable' })
  }
  if (campaign.rows[0].phase !== 'ouverture') {
    return res.status(409).json({ error: "La campagne n'accepte plus de dossiers" })
  }
  const { rows } = await pool.query(
    `INSERT INTO dossiers (campaign_id, author_id, title, content, budget_requested)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [campaignId, req.user.id, title, content ?? {}, budgetRequested ?? 0]
  )
  res.status(201).json(rows[0])
})

dossiersRouter.get('/', async (req, res) => {
  const canSeeAll = ['commission', 'admin'].includes(req.user.role)
  const { rows } = canSeeAll
    ? await pool.query(`${DOSSIER_SELECT} ORDER BY d.created_at DESC`)
    : await pool.query(
        `${DOSSIER_SELECT} WHERE d.author_id = $1 ORDER BY d.created_at DESC`,
        [req.user.id]
      )
  res.json(rows)
})

dossiersRouter.get('/:id', async (req, res) => {
  const { rows } = await pool.query(`${DOSSIER_SELECT} WHERE d.id = $1`, [req.params.id])
  const dossier = rows[0]
  if (!dossier) {
    return res.status(404).json({ error: 'Dossier introuvable' })
  }
  const canSeeAll = ['commission', 'admin'].includes(req.user.role)
  if (!canSeeAll && dossier.author_id !== req.user.id) {
    return res.status(403).json({ error: 'Accès interdit' })
  }
  res.json(dossier)
})