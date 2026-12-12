import cors from 'cors'
import express from 'express'
import * as Sentry from '@sentry/node'
import { pool } from './db.js'
import { authRouter } from './routes/auth.js'
import { campaignsRouter } from './routes/campaigns.js'
import { dossiersRouter } from './routes/dossiers.js'
import { decisionsRouter } from './routes/decisions.js'
import { usersRouter } from './routes/users.js'
import { requireAuth, requireRole } from './middleware/auth.js'

export const app = express()

app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }))
app.use(express.json())
app.use('/auth', authRouter)
app.use('/campaigns', campaignsRouter)
app.use('/dossiers', dossiersRouter)
app.use('/dossiers', decisionsRouter)
app.use('/users', usersRouter)

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1')
    res.json({ status: 'ok', db: 'up' })
  } catch (err) {
    console.error('Health check database query failed:', err)
    res.status(500).json({ status: 'error', db: 'down' })
  }
})

// Route de démonstration : provoque volontairement une erreur 500 pour vérifier Sentry (admin uniquement)
app.get('/debug-sentry', requireAuth, requireRole('admin'), () => {
  throw new Error('Test Sentry back Kairos (production)')
})

Sentry.setupExpressErrorHandler(app)
