import { app } from './app.js'
import { db } from './db.js'
const port = Number(process.env.PORT ?? 4000)
const server = app.listen(port, process.env.HOST ?? '0.0.0.0', () => console.log('FinCore API listening', port))
for (const signal of ['SIGTERM','SIGINT'] as const) {
  process.once(signal, () => server.close(() => { void db.end() }))
}

