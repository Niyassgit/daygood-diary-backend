import { Test, TestingModule } from '@nestjs/testing';
import { Delivery, DeliveryStatus } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from 'src/prisma/prisma.service';
import { DeliveryService } from 'src/delivery/delivery/delivery.service';
import { CustomerDeliveryQueryDto } from 'src/delivery/dto/customer-delivery-query.dto';

function makeDelivery(overrides: Partial<Delivery> = {}): Delivery {
  return {
    id: 'del-1',
    subscriptionId: 'sub-1',
    date: new Date('2026-12-16T00:00:00.000Z'),
    quantity: 2,
    productName: 'Farm Fresh Cow Milk',
    status: DeliveryStatus.PENDING,
    deliveredAt: null,
    notes: null,
    addressId: 'addr-1',
    addressLine1: '123 Palm Grove',
    addressLine2: 'Apartment 4B',
    addressCity: 'Kochi',
    addressState: 'Kerala',
    addressPincode: '682001',
    addressLatitude: 9.9312,
    addressLongitude: 76.2673,
    createdAt: new Date('2026-12-15T12:00:00.000Z'),
    updatedAt: new Date('2026-12-15T12:00:00.000Z'),
    ...overrides,
  };
}

describe('DeliveryService', () => {
  let service: DeliveryService;
  let prisma: {
    $transaction: jest.Mock;
    delivery: {
      findMany: jest.Mock;
      count: jest.Mock;
    };
  };

  const mockPrismaService = {
    $transaction: jest.fn((queries: Promise<unknown>[]) =>
      Promise.all(queries),
    ),
    delivery: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeliveryService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<DeliveryService>(DeliveryService);
    prisma = module.get(PrismaService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getUpcomingDeliveries', () => {
    it('should filter by subscription.userId, today Kolkata UTC midnight >=, PENDING/OUT_FOR_DELIVERY, and sort ascending', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T12:00:00.000Z'));

      const pendingToday = makeDelivery({
        id: 'del-1',
        subscriptionId: 'sub-1',
        date: new Date('2026-12-15T00:00:00.000Z'),
        status: DeliveryStatus.OUT_FOR_DELIVERY,
        notes: 'Leave at gate',
      });
      const pendingTomorrow = makeDelivery({
        id: 'del-2',
        subscriptionId: 'sub-2',
        date: new Date('2026-12-16T00:00:00.000Z'),
        status: DeliveryStatus.PENDING,
        productName: 'A2 Desi Ghee',
      });

      prisma.delivery.findMany.mockResolvedValue([
        pendingToday,
        pendingTomorrow,
      ]);
      prisma.delivery.count.mockResolvedValue(2);

      const result = await service.getUpcomingDeliveries('user-123');

      const expectedWhere = {
        subscription: { userId: 'user-123' },
        date: { gte: new Date('2026-12-15T00:00:00.000Z') },
        status: {
          in: [DeliveryStatus.PENDING, DeliveryStatus.OUT_FOR_DELIVERY],
        },
      };

      expect(prisma.delivery.findMany).toHaveBeenCalledWith({
        where: expectedWhere,
        skip: 0,
        take: 10,
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      });
      expect(prisma.delivery.count).toHaveBeenCalledWith({
        where: expectedWhere,
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);

      expect(result).toEqual({
        data: [
          {
            id: 'del-1',
            subscriptionId: 'sub-1',
            date: '2026-12-15',
            productName: 'Farm Fresh Cow Milk',
            quantity: 2,
            status: DeliveryStatus.OUT_FOR_DELIVERY,
            notes: 'Leave at gate',
            address: {
              addressId: 'addr-1',
              line1: '123 Palm Grove',
              line2: 'Apartment 4B',
              city: 'Kochi',
              state: 'Kerala',
              pincode: '682001',
              latitude: 9.9312,
              longitude: 76.2673,
            },
            deliveredAt: null,
            createdAt: pendingToday.createdAt,
            updatedAt: pendingToday.updatedAt,
          },
          {
            id: 'del-2',
            subscriptionId: 'sub-2',
            date: '2026-12-16',
            productName: 'A2 Desi Ghee',
            quantity: 2,
            status: DeliveryStatus.PENDING,
            notes: null,
            address: {
              addressId: 'addr-1',
              line1: '123 Palm Grove',
              line2: 'Apartment 4B',
              city: 'Kochi',
              state: 'Kerala',
              pincode: '682001',
              latitude: 9.9312,
              longitude: 76.2673,
            },
            deliveredAt: null,
            createdAt: pendingTomorrow.createdAt,
            updatedAt: pendingTomorrow.updatedAt,
          },
        ],
        meta: {
          page: 1,
          limit: 10,
          total: 2,
          totalPages: 1,
        },
      });
    });

    it('should return empty data and zero totals when customer has no upcoming deliveries', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T12:00:00.000Z'));
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      const result = await service.getUpcomingDeliveries('user-999');

      expect(result).toEqual({
        data: [],
        meta: {
          page: 1,
          limit: 10,
          total: 0,
          totalPages: 0,
        },
      });
    });

    it('should apply custom pagination parameters', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T12:00:00.000Z'));
      prisma.delivery.findMany.mockResolvedValue([makeDelivery()]);
      prisma.delivery.count.mockResolvedValue(12);

      const result = await service.getUpcomingDeliveries('user-123', {
        page: 2,
        limit: 5,
      });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 5,
          take: 5,
        }),
      );
      expect(result.meta).toEqual({
        page: 2,
        limit: 5,
        total: 12,
        totalPages: 3,
      });
    });

    it('should map nullable address snapshot fields as null without fetching current address', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T12:00:00.000Z'));
      const deliveryWithNullableSnapshot = makeDelivery({
        addressId: null,
        addressLine1: null,
        addressLine2: null,
        addressCity: null,
        addressState: null,
        addressPincode: null,
        addressLatitude: null,
        addressLongitude: null,
      });

      prisma.delivery.findMany.mockResolvedValue([
        deliveryWithNullableSnapshot,
      ]);
      prisma.delivery.count.mockResolvedValue(1);

      const result = await service.getUpcomingDeliveries('user-123');

      expect(result.data[0].address).toEqual({
        addressId: null,
        line1: null,
        line2: null,
        city: null,
        state: null,
        pincode: null,
        latitude: null,
        longitude: null,
      });
    });
  });

  describe('getPreviousDeliveries', () => {
    it('should filter by subscription.userId, OR (date < today Kolkata, terminal statuses), and sort descending', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T12:00:00.000Z'));

      const deliveredToday = makeDelivery({
        id: 'del-today-done',
        subscriptionId: 'sub-active',
        date: new Date('2026-12-15T00:00:00.000Z'),
        status: DeliveryStatus.DELIVERED,
        deliveredAt: new Date('2026-12-15T01:30:00.000Z'),
      });
      const cancelledFromCancelledSub = makeDelivery({
        id: 'del-cancelled',
        subscriptionId: 'sub-cancelled',
        date: new Date('2026-12-16T00:00:00.000Z'),
        status: DeliveryStatus.CANCELLED,
      });
      const missedYesterday = makeDelivery({
        id: 'del-missed',
        subscriptionId: 'sub-active',
        date: new Date('2026-12-14T00:00:00.000Z'),
        status: DeliveryStatus.MISSED,
      });
      const pastPending = makeDelivery({
        id: 'del-past-pending',
        subscriptionId: 'sub-2',
        date: new Date('2026-12-13T00:00:00.000Z'),
        status: DeliveryStatus.PENDING,
      });
      const pastOutForDelivery = makeDelivery({
        id: 'del-past-ofd',
        subscriptionId: 'sub-2',
        date: new Date('2026-12-12T00:00:00.000Z'),
        status: DeliveryStatus.OUT_FOR_DELIVERY,
      });

      prisma.delivery.findMany.mockResolvedValue([
        cancelledFromCancelledSub,
        deliveredToday,
        missedYesterday,
        pastPending,
        pastOutForDelivery,
      ]);
      prisma.delivery.count.mockResolvedValue(5);

      const result = await service.getPreviousDeliveries('user-123', {
        page: 1,
        limit: 10,
      });

      const expectedWhere = {
        subscription: { userId: 'user-123' },
        OR: [
          {
            date: { lt: new Date('2026-12-15T00:00:00.000Z') },
          },
          {
            status: {
              in: [
                DeliveryStatus.DELIVERED,
                DeliveryStatus.MISSED,
                DeliveryStatus.CANCELLED,
              ],
            },
          },
        ],
      };

      expect(prisma.delivery.findMany).toHaveBeenCalledWith({
        where: expectedWhere,
        skip: 0,
        take: 10,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      });
      expect(prisma.delivery.count).toHaveBeenCalledWith({
        where: expectedWhere,
      });
      expect(result.data.map((item) => item.status)).toEqual([
        DeliveryStatus.CANCELLED,
        DeliveryStatus.DELIVERED,
        DeliveryStatus.MISSED,
        DeliveryStatus.PENDING,
        DeliveryStatus.OUT_FOR_DELIVERY,
      ]);
      expect(result.data[1].deliveredAt).toEqual(
        new Date('2026-12-15T01:30:00.000Z'),
      );
      expect(result.meta).toEqual({
        page: 1,
        limit: 10,
        total: 5,
        totalPages: 1,
      });
    });

    it('should isolate queries to the authenticated userId across multiple subscriptions without filtering subscription status', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T12:00:00.000Z'));
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getPreviousDeliveries('user-isolated');

      const [findManyArgs] = prisma.delivery.findMany.mock.calls[0] as [
        { where: { subscription: { userId: string } } },
      ];
      expect(findManyArgs.where.subscription).toEqual({
        userId: 'user-isolated',
      });
    });
  });

  describe('Asia/Kolkata midnight boundary handling', () => {
    it('should use 2026-12-15 UTC midnight at 2026-12-15T18:15:00.000Z (23:45 IST on Dec 15)', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T18:15:00.000Z'));
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getUpcomingDeliveries('user-123');
      await service.getPreviousDeliveries('user-123');

      const [upcomingArgs] = prisma.delivery.findMany.mock.calls[0] as [
        { where: { date: { gte: Date } } },
      ];
      const [previousArgs] = prisma.delivery.findMany.mock.calls[1] as [
        { where: { OR: Array<{ date?: { lt: Date } }> } },
      ];

      expect(upcomingArgs.where.date).toEqual({
        gte: new Date('2026-12-15T00:00:00.000Z'),
      });
      expect(previousArgs.where.OR).toContainEqual({
        date: { lt: new Date('2026-12-15T00:00:00.000Z') },
      });
    });

    it('should roll over to 2026-12-16 UTC midnight at 2026-12-15T18:45:00.000Z (00:15 IST on Dec 16)', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T18:45:00.000Z'));
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getUpcomingDeliveries('user-123');
      await service.getPreviousDeliveries('user-123');

      const [upcomingArgs] = prisma.delivery.findMany.mock.calls[0] as [
        { where: { date: { gte: Date } } },
      ];
      const [previousArgs] = prisma.delivery.findMany.mock.calls[1] as [
        { where: { OR: Array<{ date?: { lt: Date } }> } },
      ];

      expect(upcomingArgs.where.date).toEqual({
        gte: new Date('2026-12-16T00:00:00.000Z'),
      });
      expect(previousArgs.where.OR).toContainEqual({
        date: { lt: new Date('2026-12-16T00:00:00.000Z') },
      });
    });
  });

  describe('CustomerDeliveryQueryDto validation and transformation', () => {
    it('should apply default page=1 and limit=10 when omitted', async () => {
      const dto = plainToInstance(CustomerDeliveryQueryDto, {});
      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
      expect(dto.page).toBe(1);
      expect(dto.limit).toBe(10);
    });

    it('should transform numeric query strings to numbers and pass validation', async () => {
      const dto = plainToInstance(CustomerDeliveryQueryDto, {
        page: '3',
        limit: '25',
      });
      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
      expect(dto.page).toBe(3);
      expect(dto.limit).toBe(25);
    });

    it('should fail validation when page < 1 or limit < 1 or limit > 100 or non-integer', async () => {
      const invalidPage = plainToInstance(CustomerDeliveryQueryDto, {
        page: '0',
      });
      expect(await validate(invalidPage)).toHaveLength(1);

      const invalidLimitLow = plainToInstance(CustomerDeliveryQueryDto, {
        limit: '0',
      });
      expect(await validate(invalidLimitLow)).toHaveLength(1);

      const invalidLimitHigh = plainToInstance(CustomerDeliveryQueryDto, {
        limit: '101',
      });
      expect(await validate(invalidLimitHigh)).toHaveLength(1);

      const nonInteger = plainToInstance(CustomerDeliveryQueryDto, {
        page: '1.5',
        limit: 'abc',
      });
      expect(await validate(nonInteger)).toHaveLength(2);
    });
  });
});
