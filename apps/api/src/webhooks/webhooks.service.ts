import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateWebhookDto } from './dto/create-webhook.dto';

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(private readonly prisma: PrismaService) {}

  async ingest(dto: CreateWebhookDto, rawPayload: unknown) {
    try {
      await this.prisma.webhookEvent.create({
        data: {
          eventId: dto.eventId,
          type: dto.type,
          payload: rawPayload as Prisma.InputJsonValue,
          status: 'PENDING',
        },
      });

      this.logger.log({ message: 'webhook accepted', eventId: dto.eventId, duplicate: false });
      return { accepted: true, eventId: dto.eventId, duplicate: false };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        this.logger.log({ message: 'webhook duplicate ignored', eventId: dto.eventId, duplicate: true });
        return { accepted: true, eventId: dto.eventId, duplicate: true };
      }

      this.logger.error({ message: 'webhook ingest failed', eventId: dto.eventId, error: String(error) });
      throw error;
    }
  }
}
