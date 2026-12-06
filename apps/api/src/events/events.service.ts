import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const events = await this.prisma.webhookEvent.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        attempts: {
          orderBy: { attemptNumber: 'desc' },
          take: 1,
        },
      },
    });

    const processed = await this.prisma.processedOrder.findMany({
      where: { eventId: { in: events.map((e) => e.eventId) } },
    });
    const processedByEventId = new Map(processed.map((p) => [p.eventId, p]));

    return events.map((event) => ({
      eventId: event.eventId,
      type: event.type,
      status: event.status,
      attemptCount: event.attemptCount,
      budgetAttempts: event.budgetAttempts,
      lastError: event.lastError,
      createdAt: event.createdAt,
      updatedAt: event.updatedAt,
      nextAttemptAt: event.nextAttemptAt,
      processedOrder: processedByEventId.get(event.eventId)
        ? {
            orderId: processedByEventId.get(event.eventId)!.orderId,
            processedAt: processedByEventId.get(event.eventId)!.processedAt,
          }
        : null,
    }));
  }

  async get(eventId: string) {
    const event = await this.prisma.webhookEvent.findUnique({
      where: { eventId },
      include: {
        attempts: { orderBy: { attemptNumber: 'asc' } },
      },
    });

    if (!event) throw new NotFoundException('Event not found');

    const processedOrder = await this.prisma.processedOrder.findUnique({ where: { eventId } });

    return {
      eventId: event.eventId,
      type: event.type,
      payload: event.payload,
      status: event.status,
      attemptCount: event.attemptCount,
      budgetAttempts: event.budgetAttempts,
      lastError: event.lastError,
      nextAttemptAt: event.nextAttemptAt,
      lockedBy: event.lockedBy,
      lockedAt: event.lockedAt,
      leaseExpiresAt: event.leaseExpiresAt,
      createdAt: event.createdAt,
      updatedAt: event.updatedAt,
      processedOrder: processedOrder
        ? { orderId: processedOrder.orderId, processedAt: processedOrder.processedAt }
        : null,
      attempts: event.attempts.map((a) => ({
        attemptNumber: a.attemptNumber,
        workerId: a.workerId,
        startedAt: a.startedAt,
        finishedAt: a.finishedAt,
        result: a.result,
        error: a.error,
      })),
    };
  }

  async retry(eventId: string) {
    const event = await this.prisma.webhookEvent.findUnique({ where: { eventId } });
    if (!event) throw new NotFoundException('Event not found');
    if (event.status !== 'FAILED') {
      throw new ConflictException('Only failed events can be retried');
    }

    const updated = await this.prisma.webhookEvent.update({
      where: { eventId },
      data: {
        status: 'PENDING',
        budgetAttempts: 0,
        nextAttemptAt: new Date(),
        lockedBy: null,
        lockedAt: null,
        leaseExpiresAt: null,
        lastError: null,
      },
    });

    return { accepted: true, eventId: updated.eventId, status: updated.status };
  }
}
