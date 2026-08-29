import express from 'express'
import { pool } from './db.js'

export const app = express()

app.use(express.json())

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1')
    res.json({ status: 'ok', db: 'up' })
  } catch (err) {
    console.error('Health check database query failed:', err)
    res.status(500).json({ status: 'error', db: 'down' })
  }
})
