import { Router } from 'express'
import { pool } from '../db.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

export const decisionsRouter = Router()

decisionsRouter.use(requireAuth)

decisionsRouter.patch('/:id/decision', requireRole('commission', 'admin'), async (req, res) => {
  const { decision } = req.body
  if (!['approved', 'rejected'].includes(decision)) {
    return res.status(400).json({ error: 'Décision invalide' })
  }
  // On ne décide pas tant que la campagne est encore ouverte aux dépôts
  const campaign = await pool.query(
    `SELECT c.phase
     FROM dossiers d
     JOIN campaigns c ON c.id = d.campaign_id
     WHERE d.id = $1`,
    [req.params.id]
  )
  if (!campaign.rows[0]) {
    return res.status(404).json({ error: 'Dossier introuvable' })
  }
  if (campaign.rows[0].phase === 'ouverture') {
    return res.status(409).json({ error: 'La campagne est encore ouverte aux dépôts' })
  }
  const { rows } = await pool.query(
    `UPDATE dossiers
     SET status = $1, decided_by = $2, decided_at = now()
     WHERE id = $3 AND status = 'pending'
     RETURNING *`,
    [decision, req.user.id, req.params.id]
  )
  if (!rows[0]) {
    return res.status(409).json({ error: 'Dossier introuvable ou déjà traité' })
  }
  res.json(rows[0])
})

decisionsRouter.post('/:id/comments', requireRole('commission', 'admin'), async (req, res) => {
  const { body } = req.body
  if (!body) {
    return res.status(400).json({ error: 'Commentaire vide' })
  }
  const dossier = await pool.query('SELECT id FROM dossiers WHERE id = $1', [req.params.id])
  if (!dossier.rows[0]) {
    return res.status(404).json({ error: 'Dossier introuvable' })
  }
  const { rows } = await pool.query(
    `INSERT INTO comments (dossier_id, author_id, body)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [req.params.id, req.user.id, body]
  )
  res.status(201).json(rows[0])
})

decisionsRouter.get('/:id/comments', async (req, res) => {
  const dossier = await pool.query('SELECT author_id FROM dossiers WHERE id = $1', [req.params.id])
  if (!dossier.rows[0]) {
    return res.status(404).json({ error: 'Dossier introuvable' })
  }
  const canSeeAll = ['commission', 'admin'].includes(req.user.role)
  if (!canSeeAll && dossier.rows[0].author_id !== req.user.id) {
    return res.status(403).json({ error: 'Accès interdit' })
  }
  const { rows } = await pool.query(
    'SELECT * FROM comments WHERE dossier_id = $1 ORDER BY created_at',
    [req.params.id]
  )
  res.json(rows)
})