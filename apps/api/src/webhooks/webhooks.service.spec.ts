import { Prisma } from '@prisma/client';
import { WebhooksService } from './webhooks.service';

describe('WebhooksService', () => {
  const prisma = {
    webhookEvent: {
      create: jest.fn(),
    },
  };

  let service: WebhooksService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new WebhooksService(prisma as any);
  });

  it('stores a new event and returns 202-style duplicate=false result', async () => {
    prisma.webhookEvent.create.mockResolvedValue({ id: '1' });

    const dto = { eventId: 'evt_1', type: 'order.created', data: { orderId: 'ORD-1' } };
    const result = await service.ingest(dto as any, dto);

    expect(prisma.webhookEvent.create).toHaveBeenCalledWith({
      data: {
        eventId: 'evt_1',
        type: 'order.created',
        payload: dto,
        status: 'PENDING',
      },
    });
    expect(result).toEqual({ accepted: true, eventId: 'evt_1', duplicate: false });
  });

  it('returns duplicate=true when eventId already exists', async () => {
    prisma.webhookEvent.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      } as any),
    );

    const dto = { eventId: 'evt_1', type: 'order.created', data: { orderId: 'ORD-1' } };
    const result = await service.ingest(dto as any, dto);

    expect(result).toEqual({ accepted: true, eventId: 'evt_1', duplicate: true });
  });
});
