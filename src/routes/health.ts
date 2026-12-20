import { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { db } from '../db/index.js';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/health', async () => {
    try {
      await db.execute(sql`SELECT 1`);
      return { status: 'ok', service: 'imme-api', db: 'connected' };
    } catch {
      return {
        status: 'ok',
        service: 'imme-api',
        db: 'not_connected (configure backend/.env with NeonDB DATABASE_URL)',
      };
    }
  });
}
