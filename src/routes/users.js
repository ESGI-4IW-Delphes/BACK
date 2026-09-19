import crypto from 'node:crypto'
import { Router } from 'express'
import { pool } from '../db.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

export const usersRouter = Router()

usersRouter.use(requireAuth, requireRole('admin'))

usersRouter.post('/invite', async (req, res) => {
  const { email, firstName, lastName, role } = req.body
  if (!email || !firstName || !lastName) {
    return res.status(400).json({ error: 'Champs manquants' })
  }
  const userRole = role ?? 'employee'
  if (!['employee', 'manager', 'commission', 'admin'].includes(userRole)) {
    return res.status(400).json({ error: 'Rôle invalide' })
  }
  const inviteToken = crypto.randomBytes(24).toString('hex')
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (email, first_name, last_name, role, status, invite_token)
       VALUES ($1, $2, $3, $4, 'invited', $5)
       RETURNING id, email, role, status`,
      [email, firstName, lastName, userRole, inviteToken]
    )
    res.status(201).json({ ...rows[0], inviteToken })
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email déjà utilisé' })
    }
    throw err
  }
})

usersRouter.get('/', async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, email, first_name, last_name, role, status FROM users ORDER BY id'
  )
  res.json(rows)
})

usersRouter.patch('/:id/role', async (req, res) => {
  const { role } = req.body
  if (!['employee', 'manager', 'commission', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Rôle invalide' })
  }
  const { rows } = await pool.query(
    'UPDATE users SET role = $1 WHERE id = $2 RETURNING id, email, role, status',
    [role, req.params.id]
  )
  if (!rows[0]) {
    return res.status(404).json({ error: 'Utilisateur introuvable' })
  }
  res.json(rows[0])
})

usersRouter.patch('/:id/status', async (req, res) => {
  const { status } = req.body
  if (!['active', 'suspended'].includes(status)) {
    return res.status(400).json({ error: 'Statut invalide' })
  }
  if (Number(req.user.id) === Number(req.params.id)) {
    return res.status(400).json({ error: 'Vous ne pouvez pas modifier votre propre statut' })
  }
  const { rows } = await pool.query(
    'UPDATE users SET status = $1 WHERE id = $2 RETURNING id, email, role, status',
    [status, req.params.id]
  )
  if (!rows[0]) {
    return res.status(404).json({ error: 'Utilisateur introuvable' })
  }
  res.json(rows[0])
})
