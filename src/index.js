import './instrument.js'
import { app } from './app.js'

const port = process.env.PORT || 3000

app.listen(port, () => console.log(`kairos-back sur le port ${port}`))
