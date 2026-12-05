// server/db.ts
// Database connection - SAFE: Handles errors gracefully

import { Pool, neonConfig } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import ws from "ws";
import * as schema from "../shared/schema";

neonConfig.webSocketConstructor = ws;

// Check for DATABASE_URL - but don't crash immediately
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error("❌ FATAL: DATABASE_URL environment variable is not set.");
  console.error("   The server cannot start without a database connection.");
  console.error("   Please set DATABASE_URL in your environment variables.");
  // We throw here because we truly cannot proceed without a database
  throw new Error("DATABASE_URL must be set. Cannot start server without database.");
}

// Warn about pooler URL
if (!databaseUrl.includes("-pooler") && !databaseUrl.includes("https://shirur-express.onrender.com")) {
  console.warn("⚠️ WARNING: DATABASE_URL doesn't appear to use Neon pooler. Consider using the pooled connection for production stability.");
}

export const pool = new Pool({
  connectionString: databaseUrl,
  connectionTimeoutMillis: 10000, // 10 seconds timeout
  max: 10, // Reduced from 20 — Neon has a 20 conn limit per branch, leaving headroom
  idleTimeoutMillis: 30000,
});

export const db = drizzle({ client: pool, schema });

// Retry Strategy for Database Connection
const MAX_RETRIES = 5;
const RETRY_DELAY = 3000; // 3 seconds

export async function checkDatabaseConnection(): Promise<boolean> {
  let retries = 0;

  while (retries < MAX_RETRIES) {
    try {
      console.log(`[DB] Attempting connection (Try ${retries + 1}/${MAX_RETRIES})...`);
      const client = await pool.connect();

      // Quick test query
      await client.query('SELECT 1');
      
      // Enable pg_trgm extension for fuzzy/elastic search
      try {
        await client.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
        await client.query("SET pg_trgm.similarity_threshold = 0.15");
        console.log("✅ [DB] pg_trgm extension enabled for fuzzy search.");
        // Auto-create analytics tables if not already present
        await client.query(`
          CREATE TABLE IF NOT EXISTS user_analytics_events (
            id TEXT PRIMARY KEY,
            user_id VARCHAR,
            session_id TEXT NOT NULL,
            event_type TEXT NOT NULL,
            page TEXT NOT NULL,
            referrer TEXT,
            metadata JSONB,
            duration_seconds INTEGER,
            device_type TEXT,
            user_agent TEXT,
            created_at TIMESTAMP DEFAULT NOW()
          );

          CREATE TABLE IF NOT EXISTS user_sessions (
            id TEXT PRIMARY KEY,
            user_id VARCHAR,
            session_id TEXT NOT NULL UNIQUE,
            started_at TIMESTAMP DEFAULT NOW(),
            ended_at TIMESTAMP,
            total_pages INTEGER DEFAULT 0,
            entry_page TEXT,
            exit_page TEXT,
            device_type TEXT,
            user_agent TEXT
          );

          CREATE INDEX IF NOT EXISTS idx_analytics_created_at ON user_analytics_events(created_at);
          CREATE INDEX IF NOT EXISTS idx_analytics_event_type ON user_analytics_events(event_type);
          CREATE INDEX IF NOT EXISTS idx_analytics_page ON user_analytics_events(page);
          CREATE INDEX IF NOT EXISTS idx_analytics_session_id ON user_analytics_events(session_id);

          CREATE TABLE IF NOT EXISTS delivery_bills (
            id TEXT PRIMARY KEY,
            bill_number SERIAL NOT NULL UNIQUE,
            order_ref TEXT,
            customer_name TEXT,
            customer_phone TEXT,
            customer_address TEXT,
            items JSONB NOT NULL,
            subtotal DECIMAL(10,2) NOT NULL,
            delivery_charge DECIMAL(10,2) NOT NULL DEFAULT 0,
            discount DECIMAL(10,2) NOT NULL DEFAULT 0,
            total DECIMAL(10,2) NOT NULL,
            payment_mode TEXT NOT NULL DEFAULT 'cash',
            note TEXT,
            created_by_user_id VARCHAR NOT NULL,
            created_by_name TEXT,
            created_by_role TEXT NOT NULL,
            print_count INTEGER NOT NULL DEFAULT 0,
            created_at TIMESTAMP DEFAULT NOW()
          );

          CREATE INDEX IF NOT EXISTS idx_delivery_bills_created_at ON delivery_bills(created_at);
          CREATE INDEX IF NOT EXISTS idx_delivery_bills_created_by ON delivery_bills(created_by_user_id);

          ALTER TABLE delivery_bills ADD COLUMN IF NOT EXISTS source_type TEXT;
          ALTER TABLE delivery_bills ADD COLUMN IF NOT EXISTS source_id TEXT;
          ALTER TABLE delivery_bills ADD COLUMN IF NOT EXISTS details JSONB;
          ALTER TABLE service_providers ADD COLUMN IF NOT EXISTS avg_cost_per_person INTEGER;
          CREATE TABLE IF NOT EXISTS qr_scans (
            id SERIAL PRIMARY KEY,
            code VARCHAR(12) NOT NULL,
            device_id VARCHAR(64) NOT NULL,
            platform VARCHAR(10),
            event VARCHAR(10) NOT NULL,
            created_at TIMESTAMP DEFAULT NOW()
          );
          CREATE INDEX IF NOT EXISTS qr_scans_code_idx ON qr_scans (code, created_at);
          CREATE TABLE IF NOT EXISTS qr_agents (
            code VARCHAR(12) PRIMARY KEY,
            name TEXT NOT NULL,
            phone VARCHAR(15) NOT NULL,
            place TEXT,
            created_at TIMESTAMP DEFAULT NOW()
          );
          CREATE TABLE IF NOT EXISTS snap_shares (
            order_id TEXT PRIMARY KEY,
            user_id VARCHAR NOT NULL,
            shared_at TIMESTAMP DEFAULT NOW()
          );
          CREATE TABLE IF NOT EXISTS menu_item_restaurant_prices (
            id SERIAL PRIMARY KEY,
            item_id TEXT NOT NULL,
            restaurant_price DECIMAL(10,2) NOT NULL,
            effective_from TIMESTAMP NOT NULL DEFAULT NOW()
          );
          CREATE INDEX IF NOT EXISTS idx_menu_item_restaurant_prices_item
            ON menu_item_restaurant_prices(item_id, effective_from);
          UPDATE service_providers SET address = 'Shirur' WHERE address = 'Added via Admin Panel';
          CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_bills_source
            ON delivery_bills(source_type, source_id) WHERE source_id IS NOT NULL;
        `);
        console.log("✅ [DB] User analytics tables ensured.");
      } catch (trgmErr: any) {
        console.warn("⚠️ [DB] DB schema setup notice:", trgmErr.message);
      }
      
      client.release();

      console.log("✅ [DB] Database connected successfully.");
      return true;

    } catch (err: any) {
      retries++;
      const errorCode = err.code || 'UNKNOWN';
      const errorMessage = err.message || 'Unknown error';

      console.error(`[DB] Connection failed (Attempt ${retries}/${MAX_RETRIES}): [${errorCode}] ${errorMessage}`);

      // Specific error handling
      if (errorCode === 'ENOTFOUND' || errorCode === 'EAI_AGAIN') {
        console.error("   → DNS/Network Error: Cannot resolve database host.");
      } else if (errorCode === '28P01' || errorCode === '28000') {
        console.error("   → Authentication Error: Invalid credentials.");
        // Don't retry auth errors - they won't fix themselves
        throw new Error(`Database authentication failed: ${errorMessage}`);
      } else if (errorCode === '3D000') {
        console.error("   → Database does not exist.");
        throw new Error(`Database not found: ${errorMessage}`);
      } else if (errorCode === 'ETIMEDOUT' || errorCode === 'ECONNREFUSED') {
        console.error("   → Connection timeout/refused. Database may be sleeping or unreachable.");
      }

      if (retries >= MAX_RETRIES) {
        console.error("❌ [DB] Max retries reached. Database connection failed.");
        throw new Error(`Database connection failed after ${MAX_RETRIES} attempts: ${errorMessage}`);
      }

      console.log(`[DB] Waiting ${RETRY_DELAY}ms before retry...`);
      await new Promise(res => setTimeout(res, RETRY_DELAY));
    }
  }

  return false;
}

// Handle pool errors gracefully
pool.on('error', (err) => {
  console.error('[DB Pool] Unexpected error on idle client:', err.message);
  // Don't crash - just log and let the pool handle reconnection
});
