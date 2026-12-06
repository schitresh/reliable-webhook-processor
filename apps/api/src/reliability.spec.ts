import { PrismaClient } from '@prisma/client';
import { WebhooksService } from './webhooks/webhooks.service';
import { WorkerService } from './worker/worker.service';

const databaseUrl = process.env.DATABASE_URL;

(databaseUrl ? describe : describe.skip)('Reliability (real DB)', () => {
  const prisma = new PrismaClient();
  const webhooks = new WebhooksService(prisma as any);
  const worker = new WorkerService(prisma as any);

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    process.env.MAX_ATTEMPTS = '5';
    process.env.BASE_BACKOFF_MS = '1000';
    process.env.MAX_BACKOFF_MS = '30000';
    process.env.LEASE_MS = '30000';
    await prisma.processingAttempt.deleteMany();
    await prisma.processedOrder.deleteMany();
    await prisma.webhookEvent.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('concurrent duplicate ingestion creates one event and one processed order', async () => {
    const dto = {
      eventId: 'evt_concurrent',
      type: 'order.created',
      data: { orderId: 'ORD-CONCURRENT', simulate: 'ok' },
    };

    await Promise.all(Array.from({ length: 20 }, () => webhooks.ingest(dto as any, dto)));

    // process until no work
    for (let i = 0; i < 10; i++) {
      const did = await (worker as any).processOnce();
      if (!did) break;
    }

    const events = await prisma.webhookEvent.findMany({ where: { eventId: 'evt_concurrent' } });
    const orders = await prisma.processedOrder.findMany({ where: { eventId: 'evt_concurrent' } });
    const attempts = await prisma.processingAttempt.findMany({ where: { eventId: 'evt_concurrent' } });

    expect(events).toHaveLength(1);
    expect(orders).toHaveLength(1);
    expect(events[0].status).toBe('COMPLETED');
    expect(attempts.length).toBeGreaterThanOrEqual(1);
  });

  it('retries then succeeds, and always_fail becomes permanently failed', async () => {
    process.env.MAX_ATTEMPTS = '3';
    process.env.BASE_BACKOFF_MS = '0';
    process.env.MAX_BACKOFF_MS = '0';

    // fail_then_succeed:2 should succeed on 3rd attempt
    await webhooks.ingest(
      { eventId: 'evt_retry', type: 'order.created', data: { orderId: 'ORD-RETRY', simulate: 'fail_then_succeed:2' } } as any,
      { eventId: 'evt_retry', type: 'order.created', data: { orderId: 'ORD-RETRY', simulate: 'fail_then_succeed:2' } },
    );

    for (let i = 0; i < 5; i++) {
      const event = await prisma.webhookEvent.findUnique({ where: { eventId: 'evt_retry' } });
      if (!event || event.status !== 'PENDING') {
        if (event?.status === 'COMPLETED' || event?.status === 'FAILED') break;
      }
      await (worker as any).processOnce();
    }

    const retryEvent = await prisma.webhookEvent.findUnique({ where: { eventId: 'evt_retry' } });
    const retryAttempts = await prisma.processingAttempt.findMany({ where: { eventId: 'evt_retry' }, orderBy: { attemptNumber: 'asc' } });
    expect(retryEvent?.status).toBe('COMPLETED');
    expect(retryAttempts.map((a) => a.result)).toEqual(['FAILED', 'FAILED', 'SUCCEEDED']);

    // always_fail should become permanently failed at max attempts
    await webhooks.ingest(
      { eventId: 'evt_fail', type: 'order.created', data: { orderId: 'ORD-FAIL', simulate: 'always_fail' } } as any,
      { eventId: 'evt_fail', type: 'order.created', data: { orderId: 'ORD-FAIL', simulate: 'always_fail' } },
    );

    for (let i = 0; i < 5; i++) {
      const event = await prisma.webhookEvent.findUnique({ where: { eventId: 'evt_fail' } });
      if (event?.status === 'FAILED' || event?.status === 'COMPLETED') break;
      await (worker as any).processOnce();
    }

    const failEvent = await prisma.webhookEvent.findUnique({ where: { eventId: 'evt_fail' } });
    const failAttempts = await prisma.processingAttempt.findMany({ where: { eventId: 'evt_fail' }, orderBy: { attemptNumber: 'asc' } });
    expect(failEvent?.status).toBe('FAILED');
    expect(failEvent?.attemptCount).toBe(3);
    expect(failAttempts).toHaveLength(3);
    expect(failAttempts.every((a) => a.result === 'FAILED')).toBe(true);
  }, 15000);
});
