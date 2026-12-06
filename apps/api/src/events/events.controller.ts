import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { EventsService } from './events.service';

@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get()
  async list() {
    return this.eventsService.list();
  }

  @Get(':eventId')
  async get(@Param('eventId') eventId: string) {
    return this.eventsService.get(eventId);
  }

  @Post(':eventId/retry')
  @HttpCode(202)
  async retry(@Param('eventId') eventId: string) {
    return this.eventsService.retry(eventId);
  }
}
