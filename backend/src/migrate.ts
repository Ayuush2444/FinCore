import { readdir, readFile } from 'node:fs/promises'
import { db, transaction } from './db.js'

try {
  const directory = new URL('../migrations/', import.meta.url)
  for (const file of (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()) {
    await transaction(async client => {
      await client.query("SELECT pg_advisory_xact_lock(829304352)")
      await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)')
      const existing = await client.query('SELECT name FROM schema_migrations WHERE name=$1', [file])
      if (existing.rowCount) return
      await client.query(await readFile(new URL(file, directory), 'utf8'))
      await client.query('INSERT INTO schema_migrations VALUES ($1)', [file])
      console.log('Applied', file)
    })
  }
} finally { await db.end() }

