function readInt(name: string, fallback: number): number {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid integer for ${name}: ${value}`);
  }
  return parsed;
}

export const appConfig = {
  port: readInt('API_PORT', 3001),
  databaseUrl: process.env.DATABASE_URL ?? '',
  worker: {
    maxAttempts: readInt('MAX_ATTEMPTS', 5),
    leaseMs: readInt('LEASE_MS', 30000),
    pollIntervalMs: readInt('POLL_INTERVAL_MS', 1000),
    baseBackoffMs: readInt('BASE_BACKOFF_MS', 1000),
    maxBackoffMs: readInt('MAX_BACKOFF_MS', 30000),
  },
};
