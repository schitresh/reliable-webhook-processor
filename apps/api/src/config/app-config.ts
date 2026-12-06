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
  get port() {
    return readInt('API_PORT', 3001);
  },
  get databaseUrl() {
    return process.env.DATABASE_URL ?? '';
  },
  worker: {
    get maxAttempts() {
      return readInt('MAX_ATTEMPTS', 5);
    },
    get leaseMs() {
      return readInt('LEASE_MS', 30000);
    },
    get pollIntervalMs() {
      return readInt('POLL_INTERVAL_MS', 1000);
    },
    get baseBackoffMs() {
      return readInt('BASE_BACKOFF_MS', 1000);
    },
    get maxBackoffMs() {
      return readInt('MAX_BACKOFF_MS', 30000);
    },
  },
};
