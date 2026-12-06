import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { WorkerService } from './worker.service';

@Module({
  imports: [PrismaModule],
  providers: [WorkerService],
})
export class WorkerModule {}
