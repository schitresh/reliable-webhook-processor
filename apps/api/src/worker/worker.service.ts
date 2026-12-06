import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { appConfig } from '../config/app-config';
import { PrismaService } from '../prisma/prisma.service';
import { applySimulation, getSimulateValue, sleep } from './simulate';

type ClaimedEvent = {
  id: string;
  eventId: string;
  payload: any;
  attemptCount: number;
  budgetAttempts: number;
};

@Injectable()
export class WorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WorkerService.name);
  private readonly workerId = process.env.WORKER_ID || `worker-${randomUUID().slice(0, 8)}`;
  private running = false;
  private loopPromise: Promise<void> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.running = true;
    this.loopPromise = this.loop();
    this.logger.log({ message: 'worker started', workerId: this.workerId });
  }

  async onModuleDestroy() {
    this.running = false;
    await this.loopPromise;
    this.logger.log({ message: 'worker stopped', workerId: this.workerId });
  }

  private async loop() {
    while (this.running) {
      try {
        const processed = await this.processOnce();
        if (!processed) {
          await sleep(appConfig.worker.pollIntervalMs);
        }
      } catch (error) {
        this.logger.error({ message: 'worker loop error', workerId: this.workerId, error: String(error) });
        await sleep(appConfig.worker.pollIntervalMs);
      }
    }
  }

  async processOnce(): Promise<boolean> {
    const claimed = await this.claimNextEvent();
    if (!claimed) return false;
    await this.processClaimedEvent(claimed);
    return true;
  }

  private async claimNextEvent(): Promise<ClaimedEvent | null> {
    return this.prisma.$transaction(async (tx) => {
      const candidates = await tx.$queryRaw<Array<{
        id: string;
        eventId: string;
        payload: unknown;
        status: 'PENDING' | 'PROCESSING';
        attemptCount: number;
        budgetAttempts: number;
      }>>(Prisma.sql`
        SELECT "id", "eventId", "payload", "status", "attemptCount", "budgetAttempts"
        FROM "WebhookEvent"
        WHERE ("status" = 'PENDING' AND "nextAttemptAt" <= NOW())
           OR ("status" = 'PROCESSING' AND "leaseExpiresAt" <= NOW())
        ORDER BY "nextAttemptAt" ASC, "createdAt" ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `);

      const event = candidates[0];
      if (!event) return null;

      if (event.status === 'PROCESSING') {
        await tx.$executeRaw(Prisma.sql`
          UPDATE "ProcessingAttempt"
          SET "result" = 'INTERRUPTED',
              "finishedAt" = NOW(),
              "error" = COALESCE("error", 'lease expired / worker lost')
          WHERE "eventId" = ${event.eventId}
            AND "result" = 'RUNNING'
        `);
      }

      const newAttemptCount = event.attemptCount + 1;
      const newBudgetAttempts = event.budgetAttempts + 1;
      const leaseMs = appConfig.worker.leaseMs;

      await tx.$executeRaw(Prisma.sql`
        UPDATE "WebhookEvent"
        SET "status" = 'PROCESSING',
            "lockedBy" = ${this.workerId},
            "lockedAt" = NOW(),
            "leaseExpiresAt" = NOW() + (${leaseMs} * INTERVAL '1 millisecond'),
            "attemptCount" = ${newAttemptCount},
            "budgetAttempts" = ${newBudgetAttempts},
            "updatedAt" = NOW()
        WHERE "id" = ${event.id}::uuid
      `);

      await tx.$executeRaw(Prisma.sql`
        INSERT INTO "ProcessingAttempt" (
          "id", "eventId", "attemptNumber", "workerId", "startedAt", "result"
        ) VALUES (
          ${randomUUID()}::uuid,
          ${event.eventId},
          ${newAttemptCount},
          ${this.workerId},
          NOW(),
          'RUNNING'
        )
      `);

      this.logger.log({
        message: event.status === 'PROCESSING' ? 'event reclaimed' : 'event claimed',
        workerId: this.workerId,
        eventId: event.eventId,
        attemptNumber: newAttemptCount,
      });

      return {
        id: event.id,
        eventId: event.eventId,
        payload: event.payload,
        attemptCount: newAttemptCount,
        budgetAttempts: newBudgetAttempts,
      };
    });
  }

  private async processClaimedEvent(claimed: ClaimedEvent) {
    const simulate = getSimulateValue(claimed.payload);
    const heartbeat = this.startHeartbeat(claimed.id);

    try {
      await applySimulation(simulate, claimed.attemptCount);
      await heartbeat.stop();
      await this.markSuccess(claimed);
    } catch (error) {
      await heartbeat.stop();
      await this.markFailure(claimed, error);
    }
  }

  private startHeartbeat(eventRowId: string) {
    const intervalMs = Math.max(1000, Math.floor(appConfig.worker.leaseMs / 3));
    let lostOwnership = false;

    const timer = setInterval(async () => {
      try {
        const updated = await this.prisma.$executeRaw(Prisma.sql`
          UPDATE "WebhookEvent"
          SET "leaseExpiresAt" = NOW() + (${appConfig.worker.leaseMs} * INTERVAL '1 millisecond'),
              "updatedAt" = NOW()
          WHERE "id" = ${eventRowId}::uuid
            AND "status" = 'PROCESSING'
            AND "lockedBy" = ${this.workerId}
        `);
        if (updated === 0) {
          lostOwnership = true;
          this.logger.warn({ message: 'heartbeat lost ownership', workerId: this.workerId, eventRowId });
        }
      } catch (error) {
        this.logger.warn({ message: 'heartbeat error', workerId: this.workerId, eventRowId, error: String(error) });
      }
    }, intervalMs);

    return {
      stop: async () => {
        clearInterval(timer);
      },
      lostOwnership: () => lostOwnership,
    };
  }

  private async markSuccess(claimed: ClaimedEvent) {
    const orderId = claimed.payload?.data?.orderId;
    if (typeof orderId !== 'string' || !orderId) {
      throw new Error('Missing orderId in payload.data.orderId');
    }

    const committed = await this.prisma.$transaction(async (tx) => {
      const owned = await tx.$executeRaw(Prisma.sql`
        UPDATE "WebhookEvent"
        SET "status" = 'COMPLETED',
            "lockedBy" = NULL,
            "lockedAt" = NULL,
            "leaseExpiresAt" = NULL,
            "lastError" = NULL,
            "updatedAt" = NOW()
        WHERE "id" = ${claimed.id}::uuid
          AND "status" = 'PROCESSING'
          AND "lockedBy" = ${this.workerId}
      `);

      if (Number(owned) === 0) {
        return false;
      }

      await tx.$executeRaw(Prisma.sql`
        INSERT INTO "ProcessedOrder" ("id", "orderId", "eventId", "processedAt")
        VALUES (${randomUUID()}::uuid, ${orderId}, ${claimed.eventId}, NOW())
        ON CONFLICT ("eventId") DO NOTHING
      `);

      await tx.$executeRaw(Prisma.sql`
        UPDATE "ProcessingAttempt"
        SET "result" = 'SUCCEEDED',
            "finishedAt" = NOW(),
            "error" = NULL
        WHERE "eventId" = ${claimed.eventId}
          AND "attemptNumber" = ${claimed.attemptCount}
          AND "workerId" = ${this.workerId}
      `);

      return true;
    });

    if (!committed) {
      this.logger.warn({ message: 'success skipped, ownership lost', workerId: this.workerId, eventId: claimed.eventId });
      return;
    }

    this.logger.log({ message: 'event completed', workerId: this.workerId, eventId: claimed.eventId, attemptNumber: claimed.attemptCount });
  }

  private async markFailure(claimed: ClaimedEvent, error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    const maxAttempts = appConfig.worker.maxAttempts;
    const shouldFailPermanently = claimed.budgetAttempts >= maxAttempts;
    const backoffMs = Math.min(
      appConfig.worker.maxBackoffMs,
      appConfig.worker.baseBackoffMs * Math.pow(2, Math.max(0, claimed.budgetAttempts - 1)),
    );

    const committed = await this.prisma.$transaction(async (tx) => {
      const owned = await tx.$executeRaw(Prisma.sql`
        UPDATE "WebhookEvent"
        SET "status" = ${shouldFailPermanently ? 'FAILED' : 'PENDING'}::"WebhookEventStatus",
            "lockedBy" = NULL,
            "lockedAt" = NULL,
            "leaseExpiresAt" = NULL,
            "lastError" = ${message},
            "nextAttemptAt" = ${shouldFailPermanently ? Prisma.sql`"nextAttemptAt"` : Prisma.sql`NOW() + (${backoffMs} * INTERVAL '1 millisecond')`},
            "updatedAt" = NOW()
        WHERE "id" = ${claimed.id}::uuid
          AND "status" = 'PROCESSING'
          AND "lockedBy" = ${this.workerId}
      `);

      if (Number(owned) === 0) {
        return false;
      }

      await tx.$executeRaw(Prisma.sql`
        UPDATE "ProcessingAttempt"
        SET "result" = 'FAILED',
            "finishedAt" = NOW(),
            "error" = ${message}
        WHERE "eventId" = ${claimed.eventId}
          AND "attemptNumber" = ${claimed.attemptCount}
          AND "workerId" = ${this.workerId}
      `);

      return true;
    });

    if (!committed) {
      this.logger.warn({ message: 'failure skipped, ownership lost', workerId: this.workerId, eventId: claimed.eventId });
      return;
    }

    this.logger.warn({
      message: shouldFailPermanently ? 'event permanently failed' : 'event failed, will retry',
      workerId: this.workerId,
      eventId: claimed.eventId,
      attemptNumber: claimed.attemptCount,
      budgetAttempts: claimed.budgetAttempts,
      maxAttempts,
      error: message,
    });
  }
}
