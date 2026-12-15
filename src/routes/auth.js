import { Router } from 'express'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { pool } from '../db.js'
import { requireAuth } from '../middleware/auth.js'

export const authRouter = Router()

// Règle appliquée côté serveur : le contrôle du front peut être contourné
const MIN_PASSWORD_LENGTH = 8
const isValidPassword = (password) =>
  typeof password === 'string' && password.length >= MIN_PASSWORD_LENGTH
const PASSWORD_ERROR = `Le mot de passe doit faire au moins ${MIN_PASSWORD_LENGTH} caractères`

authRouter.post('/register', async (req, res) => {
  const { email, password, firstName, lastName } = req.body
  if (!email || !password || !firstName || !lastName) {
    return res.status(400).json({ error: 'Champs manquants' })
  }
  if (!isValidPassword(password)) {
    return res.status(400).json({ error: PASSWORD_ERROR })
  }
  const hash = await bcrypt.hash(password, 10)
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash, first_name, last_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, first_name, last_name, role`,
      [email, hash, firstName, lastName]
    )
    res.status(201).json(rows[0])
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email déjà utilisé' })
    }
    throw err
  }
})

authRouter.post('/login', async (req, res) => {
  const { email, password } = req.body
  const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email])
  const user = rows[0]
  const ok = user && user.password_hash && (await bcrypt.compare(password, user.password_hash))
  if (!ok || user.status !== 'active') {
    return res.status(401).json({ error: 'Identifiants invalides' })
  }
  const token = jwt.sign(
    { sub: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '8h' }
  )
  res.json({ token, user: { id: user.id, email: user.email, role: user.role } })
})

authRouter.get('/me', requireAuth, async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, email, first_name, last_name, role FROM users WHERE id = $1',
    [req.user.id]
  )
  res.json(rows[0])
})

authRouter.post('/accept-invite', async (req, res) => {
  const { token, password } = req.body
  if (!token || !password) {
    return res.status(400).json({ error: 'Champs manquants' })
  }
  if (!isValidPassword(password)) {
    return res.status(400).json({ error: PASSWORD_ERROR })
  }
  const hash = await bcrypt.hash(password, 10)
  const { rows } = await pool.query(
    `UPDATE users
     SET password_hash = $1, status = 'active', invite_token = NULL
     WHERE invite_token = $2 AND status = 'invited'
     RETURNING id, email, role`,
    [hash, token]
  )
  if (!rows[0]) {
    return res.status(400).json({ error: 'Invitation invalide' })
  }
  res.json(rows[0])
})
