export function getSimulateValue(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const data = (payload as any).data;
  if (!data || typeof data !== 'object') return undefined;
  const simulate = (data as any).simulate;
  return typeof simulate === 'string' ? simulate : undefined;
}

export async function applySimulation(simulate: string | undefined, attemptNumber: number): Promise<void> {
  if (!simulate || simulate === 'ok') {
    return;
  }

  if (simulate === 'always_fail') {
    throw new Error('Simulated failure (always_fail)');
  }

  const failThenSucceed = /^fail_then_succeed:(\d+)$/.exec(simulate);
  if (failThenSucceed) {
    const n = Number(failThenSucceed[1]);
    if (attemptNumber <= n) {
      throw new Error(`Simulated failure (fail_then_succeed:${n}, attempt ${attemptNumber})`);
    }
    return;
  }

  const slow = /^slow:(\d+)$/.exec(simulate);
  if (slow) {
    const seconds = Number(slow[1]);
    await sleep(seconds * 1000);
    return;
  }

  // Should not happen because ingestion validates, but keep worker safe.
  throw new Error(`Unsupported simulate value: ${simulate}`);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
