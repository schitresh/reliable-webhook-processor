import { Module } from '@nestjs/common';
import { EventsModule } from './events/events.module';
import { HealthController } from './health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { WebhooksModule } from './webhooks/webhooks.module';

@Module({
  imports: [PrismaModule, WebhooksModule, EventsModule],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
