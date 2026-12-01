import pg, { type PoolClient } from 'pg'

export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 3000, statement_timeout: 8000 })

export async function transaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const result = await run(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export class Failure extends Error {
  constructor(public status: number, public code: string) { super(code) }
}

