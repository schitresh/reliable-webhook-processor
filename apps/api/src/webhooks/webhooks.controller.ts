import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { CreateWebhookDto } from './dto/create-webhook.dto';
import { WebhooksService } from './webhooks.service';

@Controller()
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Post('webhooks')
  @HttpCode(202)
  async create(@Body() dto: CreateWebhookDto, @Req() req: Request) {
    return this.webhooksService.ingest(dto, req.body as unknown);
  }
}
