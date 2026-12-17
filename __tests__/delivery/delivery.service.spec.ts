import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Delivery, DeliveryStatus } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DELIVERY_MESSAGES } from 'src/common/constants/delivery.messages';
import { PrismaService } from 'src/prisma/prisma.service';
import { DeliveryService } from 'src/delivery/delivery/delivery.service';
import { AdminDeliveryQueryDto } from 'src/delivery/dto/admin-delivery-query.dto';
import { BulkUpdateDeliveryStatusDto } from 'src/delivery/dto/bulk-update-delivery-status.dto';
import { CustomerDeliveryQueryDto } from 'src/delivery/dto/customer-delivery-query.dto';
import { DeliverySummaryQueryDto } from 'src/delivery/dto/delivery-summary-query.dto';
import { UpdateDeliveryDto } from 'src/delivery/dto/update-delivery.dto';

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

function makeDeliveryWithCustomer(overrides: Partial<Delivery> = {}) {
  return {
    ...makeDelivery(overrides),
    subscription: {
      user: {
        id: 'user-123',
        name: 'Niyas',
        phone: '+919876543210',
        email: 'niyas@example.com',
      },
    },
  };
}

describe('DeliveryService', () => {
  let service: DeliveryService;
  let prisma: {
    $transaction: jest.Mock;
    delivery: {
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      findUniqueOrThrow: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      groupBy: jest.Mock;
    };
  };

  const mockDeliveryDelegate = {
    findMany: jest.fn(),
    count: jest.fn(),
    findUnique: jest.fn(),
    findUniqueOrThrow: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    groupBy: jest.fn(),
  };

  const mockPrismaService = {
    $transaction: jest.fn(
      (
        input:
          | Promise<unknown>[]
          | ((tx: { delivery: typeof mockDeliveryDelegate }) => unknown),
      ) => {
        if (typeof input === 'function') {
          return input({ delivery: mockDeliveryDelegate });
        }
        return Promise.all(input);
      },
    ),
    delivery: mockDeliveryDelegate,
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

  describe('getAdminDeliveries', () => {
    const expectedAdminInclude = {
      subscription: {
        select: {
          user: {
            select: {
              id: true,
              name: true,
              phone: true,
              email: true,
            },
          },
        },
      },
    };

    it('should list deliveries with default pagination, descending sort, address snapshot, and safe customer summary', async () => {
      const record = makeDeliveryWithCustomer();
      prisma.delivery.findMany.mockResolvedValue([record]);
      prisma.delivery.count.mockResolvedValue(1);

      const result = await service.getAdminDeliveries();

      expect(prisma.delivery.findMany).toHaveBeenCalledWith({
        where: {},
        skip: 0,
        take: 10,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        include: expectedAdminInclude,
      });
      expect(prisma.delivery.count).toHaveBeenCalledWith({ where: {} });
      expect(result).toEqual({
        data: [
          {
            id: 'del-1',
            subscriptionId: 'sub-1',
            date: '2026-12-16',
            productName: 'Farm Fresh Cow Milk',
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
            customer: {
              id: 'user-123',
              name: 'Niyas',
              phone: '+919876543210',
              email: 'niyas@example.com',
            },
            deliveredAt: null,
            createdAt: record.createdAt,
            updatedAt: record.updatedAt,
          },
        ],
        meta: {
          page: 1,
          limit: 10,
          total: 1,
          totalPages: 1,
        },
      });
    });

    it('should filter by date only', async () => {
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getAdminDeliveries({ date: '2026-12-16' });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { date: new Date('2026-12-16T00:00:00.000Z') },
        }),
      );
    });

    it('should filter by status only', async () => {
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getAdminDeliveries({
        status: DeliveryStatus.OUT_FOR_DELIVERY,
      });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: DeliveryStatus.OUT_FOR_DELIVERY },
        }),
      );
    });

    it('should filter by combined date and status with custom pagination', async () => {
      prisma.delivery.findMany.mockResolvedValue([makeDeliveryWithCustomer()]);
      prisma.delivery.count.mockResolvedValue(23);

      const result = await service.getAdminDeliveries({
        page: 3,
        limit: 5,
        date: '2026-12-16',
        status: DeliveryStatus.DELIVERED,
      });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith({
        where: {
          date: new Date('2026-12-16T00:00:00.000Z'),
          status: DeliveryStatus.DELIVERED,
        },
        skip: 10,
        take: 5,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        include: expectedAdminInclude,
      });
      expect(result.meta).toEqual({
        page: 3,
        limit: 5,
        total: 23,
        totalPages: 5,
      });
    });

    it('should return empty data and zero totals when no deliveries match', async () => {
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      const result = await service.getAdminDeliveries({
        date: '2026-12-25',
      });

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

    it('should filter by fromDate only (inclusive)', async () => {
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getAdminDeliveries({ fromDate: '2026-12-01' });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            date: { gte: new Date('2026-12-01T00:00:00.000Z') },
          },
        }),
      );
    });

    it('should filter by toDate only (inclusive)', async () => {
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getAdminDeliveries({ toDate: '2026-12-17' });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            date: { lte: new Date('2026-12-17T00:00:00.000Z') },
          },
        }),
      );
    });

    it('should filter by inclusive date range when both fromDate and toDate are provided (including equal dates)', async () => {
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getAdminDeliveries({
        fromDate: '2026-12-01',
        toDate: '2026-12-17',
      });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            date: {
              gte: new Date('2026-12-01T00:00:00.000Z'),
              lte: new Date('2026-12-17T00:00:00.000Z'),
            },
          },
        }),
      );

      await service.getAdminDeliveries({
        fromDate: '2026-12-16',
        toDate: '2026-12-16',
      });

      expect(prisma.delivery.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            date: {
              gte: new Date('2026-12-16T00:00:00.000Z'),
              lte: new Date('2026-12-16T00:00:00.000Z'),
            },
          },
        }),
      );
    });

    it('should reject invalid date formats and invalid calendar dates for fromDate and toDate', async () => {
      await expect(
        service.getAdminDeliveries({ fromDate: '12-01-2026' }),
      ).rejects.toThrow(
        new BadRequestException(DELIVERY_MESSAGES.INVALID_DATE_FORMAT),
      );

      await expect(
        service.getAdminDeliveries({ toDate: '2026-02-31' }),
      ).rejects.toThrow(
        new BadRequestException(DELIVERY_MESSAGES.INVALID_CALENDAR_DATE),
      );

      expect(prisma.delivery.findMany).not.toHaveBeenCalled();
    });

    it('should reject when fromDate is later than toDate', async () => {
      await expect(
        service.getAdminDeliveries({
          fromDate: '2026-12-18',
          toDate: '2026-12-17',
        }),
      ).rejects.toThrow(
        new BadRequestException(DELIVERY_MESSAGES.INVALID_DATE_RANGE),
      );

      expect(prisma.delivery.findMany).not.toHaveBeenCalled();
    });

    it('should reject combining exact date with fromDate or toDate', async () => {
      await expect(
        service.getAdminDeliveries({
          date: '2026-12-16',
          fromDate: '2026-12-01',
        }),
      ).rejects.toThrow(
        new BadRequestException(DELIVERY_MESSAGES.CONFLICTING_DATE_FILTERS),
      );

      await expect(
        service.getAdminDeliveries({
          date: '2026-12-16',
          toDate: '2026-12-17',
        }),
      ).rejects.toThrow(
        new BadRequestException(DELIVERY_MESSAGES.CONFLICTING_DATE_FILTERS),
      );

      expect(prisma.delivery.findMany).not.toHaveBeenCalled();
    });

    it.each([
      ['customer name', 'Niyas'],
      ['customer phone', '+919876543210'],
      ['customer email', 'niyas@example.com'],
      ['case-insensitive term', '  NIYAS  '],
    ])(
      'should filter across customer name, phone, and email for %s using case-insensitive contains',
      async (_label, searchInput) => {
        prisma.delivery.findMany.mockResolvedValue([
          makeDeliveryWithCustomer(),
        ]);
        prisma.delivery.count.mockResolvedValue(1);

        const result = await service.getAdminDeliveries({
          search: searchInput,
        });

        const expectedTerm = searchInput.trim();
        expect(prisma.delivery.findMany).toHaveBeenCalledWith({
          where: {
            subscription: {
              user: {
                OR: [
                  { name: { contains: expectedTerm, mode: 'insensitive' } },
                  { phone: { contains: expectedTerm, mode: 'insensitive' } },
                  { email: { contains: expectedTerm, mode: 'insensitive' } },
                ],
              },
            },
          },
          skip: 0,
          take: 10,
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          include: expectedAdminInclude,
        });
        expect(result.data[0].customer).toEqual({
          id: 'user-123',
          name: 'Niyas',
          phone: '+919876543210',
          email: 'niyas@example.com',
        });
      },
    );

    it('should ignore whitespace-only search input', async () => {
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getAdminDeliveries({ search: '   ' });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {},
        }),
      );
    });

    it('should filter by customerId', async () => {
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getAdminDeliveries({ customerId: 'user-123' });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            subscription: {
              userId: 'user-123',
            },
          },
        }),
      );
    });

    it('should filter by subscriptionId', async () => {
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getAdminDeliveries({ subscriptionId: 'sub-1' });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            subscriptionId: 'sub-1',
          },
        }),
      );
    });

    it('should combine search with status using AND semantics', async () => {
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getAdminDeliveries({
        search: 'John',
        status: DeliveryStatus.PENDING,
      });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            status: DeliveryStatus.PENDING,
            subscription: {
              user: {
                OR: [
                  { name: { contains: 'John', mode: 'insensitive' } },
                  { phone: { contains: 'John', mode: 'insensitive' } },
                  { email: { contains: 'John', mode: 'insensitive' } },
                ],
              },
            },
          },
        }),
      );
    });

    it('should combine date range with status using AND semantics', async () => {
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getAdminDeliveries({
        fromDate: '2026-12-01',
        toDate: '2026-12-17',
        status: DeliveryStatus.DELIVERED,
      });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            date: {
              gte: new Date('2026-12-01T00:00:00.000Z'),
              lte: new Date('2026-12-17T00:00:00.000Z'),
            },
            status: DeliveryStatus.DELIVERED,
          },
        }),
      );
    });

    it('should combine customerId with subscriptionId using AND semantics', async () => {
      prisma.delivery.findMany.mockResolvedValue([]);
      prisma.delivery.count.mockResolvedValue(0);

      await service.getAdminDeliveries({
        customerId: 'user-123',
        subscriptionId: 'sub-1',
      });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            subscriptionId: 'sub-1',
            subscription: {
              userId: 'user-123',
            },
          },
        }),
      );
    });

    it('should combine date range, status, customerId, subscriptionId, and search using AND semantics', async () => {
      prisma.delivery.findMany.mockResolvedValue([makeDeliveryWithCustomer()]);
      prisma.delivery.count.mockResolvedValue(1);

      const result = await service.getAdminDeliveries({
        page: 2,
        limit: 5,
        fromDate: '2026-12-01',
        toDate: '2026-12-17',
        status: DeliveryStatus.OUT_FOR_DELIVERY,
        customerId: 'user-123',
        subscriptionId: 'sub-1',
        search: 'niyas',
      });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith({
        where: {
          date: {
            gte: new Date('2026-12-01T00:00:00.000Z'),
            lte: new Date('2026-12-17T00:00:00.000Z'),
          },
          status: DeliveryStatus.OUT_FOR_DELIVERY,
          subscriptionId: 'sub-1',
          subscription: {
            userId: 'user-123',
            user: {
              OR: [
                { name: { contains: 'niyas', mode: 'insensitive' } },
                { phone: { contains: 'niyas', mode: 'insensitive' } },
                { email: { contains: 'niyas', mode: 'insensitive' } },
              ],
            },
          },
        },
        skip: 5,
        take: 5,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        include: expectedAdminInclude,
      });
      expect(result.meta).toEqual({
        page: 2,
        limit: 5,
        total: 1,
        totalPages: 1,
      });
    });
  });

  describe('getDeliveryById', () => {
    it('should return mapped delivery with customer summary and address snapshot', async () => {
      const record = makeDeliveryWithCustomer({
        status: DeliveryStatus.DELIVERED,
        deliveredAt: new Date('2026-12-16T02:00:00.000Z'),
        notes: 'Delivered at porch',
      });
      prisma.delivery.findUnique.mockResolvedValue(record);

      const result = await service.getDeliveryById('del-1');

      expect(prisma.delivery.findUnique).toHaveBeenCalledWith({
        where: { id: 'del-1' },
        include: {
          subscription: {
            select: {
              user: {
                select: {
                  id: true,
                  name: true,
                  phone: true,
                  email: true,
                },
              },
            },
          },
        },
      });
      expect(result.customer).toEqual({
        id: 'user-123',
        name: 'Niyas',
        phone: '+919876543210',
        email: 'niyas@example.com',
      });
      expect(result.notes).toBe('Delivered at porch');
    });

    it('should throw NotFoundException when delivery does not exist', async () => {
      prisma.delivery.findUnique.mockResolvedValue(null);

      await expect(service.getDeliveryById('missing-id')).rejects.toThrow(
        new NotFoundException(DELIVERY_MESSAGES.DELIVERY_NOT_FOUND),
      );
    });
  });

  describe('updateDelivery', () => {
    it('should reject an empty update payload before touching Prisma', async () => {
      await expect(service.updateDelivery('del-1', {})).rejects.toThrow(
        new BadRequestException(DELIVERY_MESSAGES.EMPTY_UPDATE_PAYLOAD),
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when delivery does not exist', async () => {
      prisma.delivery.findUnique.mockResolvedValue(null);

      await expect(
        service.updateDelivery('missing-id', {
          status: DeliveryStatus.OUT_FOR_DELIVERY,
        }),
      ).rejects.toThrow(
        new NotFoundException(DELIVERY_MESSAGES.DELIVERY_NOT_FOUND),
      );
    });

    it.each([
      [DeliveryStatus.PENDING, DeliveryStatus.OUT_FOR_DELIVERY, false],
      [DeliveryStatus.PENDING, DeliveryStatus.DELIVERED, true],
      [DeliveryStatus.PENDING, DeliveryStatus.MISSED, false],
      [DeliveryStatus.PENDING, DeliveryStatus.CANCELLED, false],
      [DeliveryStatus.OUT_FOR_DELIVERY, DeliveryStatus.DELIVERED, true],
      [DeliveryStatus.OUT_FOR_DELIVERY, DeliveryStatus.MISSED, false],
      [DeliveryStatus.OUT_FOR_DELIVERY, DeliveryStatus.CANCELLED, false],
    ])(
      'should allow transition %s -> %s and manage deliveredAt properly',
      async (fromStatus, toStatus, shouldSetDeliveredAt) => {
        const fixedNow = new Date('2026-12-16T02:15:00.000Z');
        jest.useFakeTimers().setSystemTime(fixedNow);

        prisma.delivery.findUnique.mockResolvedValue(
          makeDelivery({ status: fromStatus }),
        );
        prisma.delivery.updateMany.mockResolvedValue({ count: 1 });
        prisma.delivery.findUniqueOrThrow.mockResolvedValue(
          makeDeliveryWithCustomer({
            status: toStatus,
            deliveredAt: shouldSetDeliveredAt ? fixedNow : null,
          }),
        );

        const result = await service.updateDelivery('del-1', {
          status: toStatus,
        });

        const [updateArgs] = prisma.delivery.updateMany.mock.calls[0] as [
          {
            where: { id: string; status: DeliveryStatus };
            data: Record<string, unknown>;
          },
        ];

        expect(updateArgs.where).toEqual({
          id: 'del-1',
          status: fromStatus,
        });
        expect(updateArgs.data).toEqual({
          status: toStatus,
          ...(shouldSetDeliveredAt && { deliveredAt: fixedNow }),
        });
        expect(Object.keys(updateArgs.data)).not.toEqual(
          expect.arrayContaining([
            'subscriptionId',
            'date',
            'quantity',
            'productName',
            'addressId',
            'addressLine1',
          ]),
        );
        expect(prisma.delivery.findUniqueOrThrow).toHaveBeenCalledWith({
          where: { id: 'del-1' },
          include: {
            subscription: {
              select: {
                user: {
                  select: {
                    id: true,
                    name: true,
                    phone: true,
                    email: true,
                  },
                },
              },
            },
          },
        });
        expect(prisma.delivery.update).not.toHaveBeenCalled();
        expect(result.status).toBe(toStatus);
        expect(result.deliveredAt).toEqual(
          shouldSetDeliveredAt ? fixedNow : null,
        );
      },
    );

    it('should throw ConflictException when concurrent status update causes updateMany count to be 0', async () => {
      const fixedNow = new Date('2026-12-16T02:15:00.000Z');
      jest.useFakeTimers().setSystemTime(fixedNow);

      prisma.delivery.findUnique.mockResolvedValue(
        makeDelivery({ status: DeliveryStatus.PENDING }),
      );
      prisma.delivery.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.updateDelivery('del-1', {
          status: DeliveryStatus.DELIVERED,
        }),
      ).rejects.toThrow(
        new ConflictException(DELIVERY_MESSAGES.DELIVERY_STATUS_CONFLICT),
      );

      expect(prisma.delivery.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'del-1',
          status: DeliveryStatus.PENDING,
        },
        data: {
          status: DeliveryStatus.DELIVERED,
          deliveredAt: fixedNow,
        },
      });
      expect(prisma.delivery.findUniqueOrThrow).not.toHaveBeenCalled();
      expect(prisma.delivery.update).not.toHaveBeenCalled();
    });

    it('should reject OUT_FOR_DELIVERY -> PENDING as invalid transition', async () => {
      prisma.delivery.findUnique.mockResolvedValue(
        makeDelivery({ status: DeliveryStatus.OUT_FOR_DELIVERY }),
      );

      await expect(
        service.updateDelivery('del-1', { status: DeliveryStatus.PENDING }),
      ).rejects.toThrow(
        new BadRequestException(DELIVERY_MESSAGES.INVALID_STATUS_TRANSITION),
      );
      expect(prisma.delivery.updateMany).not.toHaveBeenCalled();
      expect(prisma.delivery.update).not.toHaveBeenCalled();
    });

    it.each([
      DeliveryStatus.DELIVERED,
      DeliveryStatus.MISSED,
      DeliveryStatus.CANCELLED,
    ])(
      'should reject any status transition out of terminal status %s',
      async (terminalStatus) => {
        prisma.delivery.findUnique.mockResolvedValue(
          makeDelivery({ status: terminalStatus }),
        );

        const targetStatus =
          terminalStatus === DeliveryStatus.DELIVERED
            ? DeliveryStatus.MISSED
            : DeliveryStatus.DELIVERED;

        await expect(
          service.updateDelivery('del-1', { status: targetStatus }),
        ).rejects.toThrow(
          new BadRequestException(
            DELIVERY_MESSAGES.CANNOT_UPDATE_TERMINAL_STATUS,
          ),
        );
        expect(prisma.delivery.updateMany).not.toHaveBeenCalled();
        expect(prisma.delivery.update).not.toHaveBeenCalled();
      },
    );

    it.each([
      DeliveryStatus.PENDING,
      DeliveryStatus.OUT_FOR_DELIVERY,
      DeliveryStatus.DELIVERED,
      DeliveryStatus.MISSED,
      DeliveryStatus.CANCELLED,
    ])(
      'should reject redundant same-status transition for %s',
      async (status) => {
        prisma.delivery.findUnique.mockResolvedValue(makeDelivery({ status }));

        await expect(
          service.updateDelivery('del-1', { status }),
        ).rejects.toThrow(
          new BadRequestException(DELIVERY_MESSAGES.DELIVERY_ALREADY_IN_STATUS),
        );
        expect(prisma.delivery.updateMany).not.toHaveBeenCalled();
        expect(prisma.delivery.update).not.toHaveBeenCalled();
      },
    );

    it.each([
      DeliveryStatus.PENDING,
      DeliveryStatus.OUT_FOR_DELIVERY,
      DeliveryStatus.DELIVERED,
      DeliveryStatus.MISSED,
      DeliveryStatus.CANCELLED,
    ])(
      'should allow notes-only update on %s without changing status or existing deliveredAt',
      async (status) => {
        const existingDeliveredAt =
          status === DeliveryStatus.DELIVERED
            ? new Date('2026-12-16T01:30:00.000Z')
            : null;
        prisma.delivery.findUnique.mockResolvedValue(
          makeDelivery({
            status,
            deliveredAt: existingDeliveredAt,
            notes: 'Old note',
          }),
        );
        prisma.delivery.update.mockResolvedValue(
          makeDeliveryWithCustomer({
            status,
            deliveredAt: existingDeliveredAt,
            notes: 'Updated note',
          }),
        );

        const result = await service.updateDelivery('del-1', {
          notes: 'Updated note',
        });

        const [updateArgs] = prisma.delivery.update.mock.calls[0] as [
          { data: Record<string, unknown> },
        ];
        expect(updateArgs.data).toEqual({ notes: 'Updated note' });
        expect(prisma.delivery.updateMany).not.toHaveBeenCalled();
        expect(result.status).toBe(status);
        expect(result.deliveredAt).toEqual(existingDeliveredAt);
        expect(result.notes).toBe('Updated note');
      },
    );

    it('should allow clearing notes with null', async () => {
      prisma.delivery.findUnique.mockResolvedValue(
        makeDelivery({
          status: DeliveryStatus.DELIVERED,
          deliveredAt: new Date('2026-12-16T01:30:00.000Z'),
          notes: 'Existing note',
        }),
      );
      prisma.delivery.update.mockResolvedValue(
        makeDeliveryWithCustomer({
          status: DeliveryStatus.DELIVERED,
          deliveredAt: new Date('2026-12-16T01:30:00.000Z'),
          notes: null,
        }),
      );

      const result = await service.updateDelivery('del-1', { notes: null });

      const [updateArgs] = prisma.delivery.update.mock.calls[0] as [
        { data: Record<string, unknown> },
      ];
      expect(updateArgs.data).toEqual({ notes: null });
      expect(result.notes).toBeNull();
    });

    it('should never pass immutable snapshot or subscription fields to prisma updateMany', async () => {
      prisma.delivery.findUnique.mockResolvedValue(
        makeDelivery({ status: DeliveryStatus.PENDING }),
      );
      prisma.delivery.updateMany.mockResolvedValue({ count: 1 });
      prisma.delivery.findUniqueOrThrow.mockResolvedValue(
        makeDeliveryWithCustomer({
          status: DeliveryStatus.OUT_FOR_DELIVERY,
          notes: 'On the way',
        }),
      );

      await service.updateDelivery('del-1', {
        status: DeliveryStatus.OUT_FOR_DELIVERY,
        notes: 'On the way',
      });

      const [updateArgs] = prisma.delivery.updateMany.mock.calls[0] as [
        { data: Record<string, unknown> },
      ];
      expect(Object.keys(updateArgs.data).sort()).toEqual(['notes', 'status']);
    });
  });

  describe('getDeliverySummary', () => {
    it('should return totalDeliveries, totalQuantity, and all status counts for a date containing deliveries', async () => {
      prisma.delivery.groupBy.mockResolvedValue([
        {
          status: DeliveryStatus.PENDING,
          _count: { _all: 4 },
          _sum: { quantity: 7 },
        },
        {
          status: DeliveryStatus.OUT_FOR_DELIVERY,
          _count: { _all: 2 },
          _sum: { quantity: 5 },
        },
        {
          status: DeliveryStatus.DELIVERED,
          _count: { _all: 10 },
          _sum: { quantity: 18 },
        },
        {
          status: DeliveryStatus.MISSED,
          _count: { _all: 1 },
          _sum: { quantity: 2 },
        },
        {
          status: DeliveryStatus.CANCELLED,
          _count: { _all: 3 },
          _sum: { quantity: 4 },
        },
      ]);

      const result = await service.getDeliverySummary({ date: '2026-12-16' });

      expect(prisma.delivery.groupBy).toHaveBeenCalledWith({
        by: ['status'],
        where: {
          date: new Date('2026-12-16T00:00:00.000Z'),
        },
        _count: { _all: true },
        _sum: { quantity: true },
      });
      expect(result).toEqual({
        date: '2026-12-16',
        totalDeliveries: 20,
        totalQuantity: 36,
        countsByStatus: {
          PENDING: 4,
          OUT_FOR_DELIVERY: 2,
          DELIVERED: 10,
          MISSED: 1,
          CANCELLED: 3,
        },
      });
    });

    it('should return 0 for missing statuses when only some statuses exist', async () => {
      prisma.delivery.groupBy.mockResolvedValue([
        {
          status: DeliveryStatus.PENDING,
          _count: { _all: 3 },
          _sum: { quantity: 6 },
        },
        {
          status: DeliveryStatus.DELIVERED,
          _count: { _all: 5 },
          _sum: { quantity: 9 },
        },
      ]);

      const result = await service.getDeliverySummary({ date: '2026-12-16' });

      expect(result).toEqual({
        date: '2026-12-16',
        totalDeliveries: 8,
        totalQuantity: 15,
        countsByStatus: {
          PENDING: 3,
          OUT_FOR_DELIVERY: 0,
          DELIVERED: 5,
          MISSED: 0,
          CANCELLED: 0,
        },
      });
    });

    it('should return zero totals and all status counts as zero for an empty date', async () => {
      prisma.delivery.groupBy.mockResolvedValue([]);

      const result = await service.getDeliverySummary({ date: '2026-12-25' });

      expect(result).toEqual({
        date: '2026-12-25',
        totalDeliveries: 0,
        totalQuantity: 0,
        countsByStatus: {
          PENDING: 0,
          OUT_FOR_DELIVERY: 0,
          DELIVERED: 0,
          MISSED: 0,
          CANCELLED: 0,
        },
      });
    });

    it('should default date to today in Asia/Kolkata across midnight boundaries', async () => {
      prisma.delivery.groupBy.mockResolvedValue([]);

      // 23:45 IST on Dec 15
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T18:15:00.000Z'));
      const beforeMidnight = await service.getDeliverySummary();
      expect(beforeMidnight.date).toBe('2026-12-15');
      expect(prisma.delivery.groupBy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { date: new Date('2026-12-15T00:00:00.000Z') },
        }),
      );

      // 00:15 IST on Dec 16
      jest.setSystemTime(new Date('2026-12-15T18:45:00.000Z'));
      const afterMidnight = await service.getDeliverySummary();
      expect(afterMidnight.date).toBe('2026-12-16');
      expect(prisma.delivery.groupBy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { date: new Date('2026-12-16T00:00:00.000Z') },
        }),
      );
    });

    it('should reject invalid date formats and invalid calendar dates in service', async () => {
      await expect(
        service.getDeliverySummary({ date: '16-12-2026' }),
      ).rejects.toThrow(
        new BadRequestException(DELIVERY_MESSAGES.INVALID_DATE_FORMAT),
      );

      await expect(
        service.getDeliverySummary({ date: '2026-02-31' }),
      ).rejects.toThrow(
        new BadRequestException(DELIVERY_MESSAGES.INVALID_CALENDAR_DATE),
      );

      expect(prisma.delivery.groupBy).not.toHaveBeenCalled();
    });
  });

  describe('DeliverySummaryQueryDto validation', () => {
    it('should accept omitted date and valid YYYY-MM-DD date', async () => {
      expect(
        await validate(plainToInstance(DeliverySummaryQueryDto, {})),
      ).toHaveLength(0);

      expect(
        await validate(
          plainToInstance(DeliverySummaryQueryDto, { date: '2026-12-16' }),
        ),
      ).toHaveLength(0);
    });

    it('should reject invalid date formats and invalid calendar dates', async () => {
      expect(
        await validate(
          plainToInstance(DeliverySummaryQueryDto, { date: '2026/12/16' }),
        ),
      ).toHaveLength(1);

      expect(
        await validate(
          plainToInstance(DeliverySummaryQueryDto, {
            date: '2026-12-16T00:00:00Z',
          }),
        ),
      ).toHaveLength(1);

      expect(
        await validate(
          plainToInstance(DeliverySummaryQueryDto, { date: '2026-02-30' }),
        ),
      ).toHaveLength(1);
    });
  });

  describe('bulkUpdateStatus', () => {
    it('should update multiple eligible deliveries successfully with minimal safe response data', async () => {
      prisma.delivery.findMany.mockResolvedValue([
        { id: 'del-1', status: DeliveryStatus.PENDING },
        { id: 'del-2', status: DeliveryStatus.PENDING },
      ]);
      prisma.delivery.updateMany.mockResolvedValue({ count: 1 });
      prisma.delivery.findUniqueOrThrow
        .mockResolvedValueOnce({
          id: 'del-1',
          status: DeliveryStatus.OUT_FOR_DELIVERY,
        })
        .mockResolvedValueOnce({
          id: 'del-2',
          status: DeliveryStatus.OUT_FOR_DELIVERY,
        });

      const result = await service.bulkUpdateStatus({
        deliveryIds: ['del-1', 'del-2'],
        status: DeliveryStatus.OUT_FOR_DELIVERY,
        notes: "Assigned for today's delivery",
      });

      expect(prisma.delivery.findMany).toHaveBeenCalledWith({
        where: { id: { in: ['del-1', 'del-2'] } },
        select: { id: true, status: true },
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(2);
      expect(prisma.delivery.updateMany).toHaveBeenNthCalledWith(1, {
        where: { id: 'del-1', status: DeliveryStatus.PENDING },
        data: {
          status: DeliveryStatus.OUT_FOR_DELIVERY,
          notes: "Assigned for today's delivery",
        },
      });
      expect(prisma.delivery.updateMany).toHaveBeenNthCalledWith(2, {
        where: { id: 'del-2', status: DeliveryStatus.PENDING },
        data: {
          status: DeliveryStatus.OUT_FOR_DELIVERY,
          notes: "Assigned for today's delivery",
        },
      });
      expect(result).toEqual({
        totalRequested: 2,
        succeeded: 2,
        failed: 0,
        results: [
          {
            deliveryId: 'del-1',
            success: true,
            data: { id: 'del-1', status: DeliveryStatus.OUT_FOR_DELIVERY },
          },
          {
            deliveryId: 'del-2',
            success: true,
            data: { id: 'del-2', status: DeliveryStatus.OUT_FOR_DELIVERY },
          },
        ],
      });
    });

    it('should support partial success across missing, invalid transition, same-status, terminal, and concurrent conflict items', async () => {
      const fixedNow = new Date('2026-12-16T03:00:00.000Z');
      jest.useFakeTimers().setSystemTime(fixedNow);

      prisma.delivery.findMany.mockResolvedValue([
        { id: 'del-ok', status: DeliveryStatus.OUT_FOR_DELIVERY },
        { id: 'del-same', status: DeliveryStatus.DELIVERED },
        { id: 'del-terminal', status: DeliveryStatus.CANCELLED },
        { id: 'del-conflict', status: DeliveryStatus.PENDING },
      ]);
      prisma.delivery.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 });
      prisma.delivery.findUniqueOrThrow.mockResolvedValueOnce({
        id: 'del-ok',
        status: DeliveryStatus.DELIVERED,
      });

      const result = await service.bulkUpdateStatus({
        deliveryIds: [
          'del-ok',
          'del-missing',
          'del-same',
          'del-terminal',
          'del-conflict',
        ],
        status: DeliveryStatus.DELIVERED,
      });

      expect(result).toEqual({
        totalRequested: 5,
        succeeded: 1,
        failed: 4,
        results: [
          {
            deliveryId: 'del-ok',
            success: true,
            data: { id: 'del-ok', status: DeliveryStatus.DELIVERED },
          },
          {
            deliveryId: 'del-missing',
            success: false,
            message: DELIVERY_MESSAGES.DELIVERY_NOT_FOUND,
          },
          {
            deliveryId: 'del-same',
            success: false,
            message: DELIVERY_MESSAGES.DELIVERY_ALREADY_IN_STATUS,
          },
          {
            deliveryId: 'del-terminal',
            success: false,
            message: DELIVERY_MESSAGES.CANNOT_UPDATE_TERMINAL_STATUS,
          },
          {
            deliveryId: 'del-conflict',
            success: false,
            message: DELIVERY_MESSAGES.DELIVERY_STATUS_CONFLICT,
          },
        ],
      });
      expect(prisma.delivery.updateMany).toHaveBeenCalledTimes(2);
      expect(prisma.delivery.findUniqueOrThrow).toHaveBeenCalledTimes(1);
    });

    it('should record invalid status transition (OUT_FOR_DELIVERY -> PENDING) as failure without updating', async () => {
      prisma.delivery.findMany.mockResolvedValue([
        { id: 'del-1', status: DeliveryStatus.OUT_FOR_DELIVERY },
      ]);

      const result = await service.bulkUpdateStatus({
        deliveryIds: ['del-1'],
        status: DeliveryStatus.PENDING,
      });

      expect(result).toEqual({
        totalRequested: 1,
        succeeded: 0,
        failed: 1,
        results: [
          {
            deliveryId: 'del-1',
            success: false,
            message: DELIVERY_MESSAGES.INVALID_STATUS_TRANSITION,
          },
        ],
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.delivery.updateMany).not.toHaveBeenCalled();
    });

    it('should handle all deliveries failing cleanly', async () => {
      prisma.delivery.findMany.mockResolvedValue([
        { id: 'del-2', status: DeliveryStatus.MISSED },
      ]);

      const result = await service.bulkUpdateStatus({
        deliveryIds: ['del-1', 'del-2'],
        status: DeliveryStatus.CANCELLED,
      });

      expect(result).toEqual({
        totalRequested: 2,
        succeeded: 0,
        failed: 2,
        results: [
          {
            deliveryId: 'del-1',
            success: false,
            message: DELIVERY_MESSAGES.DELIVERY_NOT_FOUND,
          },
          {
            deliveryId: 'del-2',
            success: false,
            message: DELIVERY_MESSAGES.CANNOT_UPDATE_TERMINAL_STATUS,
          },
        ],
      });
    });

    it('should preserve existing notes when notes is omitted, set notes when string, and clear notes when null', async () => {
      prisma.delivery.findMany.mockResolvedValue([
        { id: 'del-1', status: DeliveryStatus.PENDING },
      ]);
      prisma.delivery.updateMany.mockResolvedValue({ count: 1 });
      prisma.delivery.findUniqueOrThrow.mockResolvedValue({
        id: 'del-1',
        status: DeliveryStatus.OUT_FOR_DELIVERY,
      });

      // notes omitted
      await service.bulkUpdateStatus({
        deliveryIds: ['del-1'],
        status: DeliveryStatus.OUT_FOR_DELIVERY,
      });
      expect(prisma.delivery.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'del-1', status: DeliveryStatus.PENDING },
        data: { status: DeliveryStatus.OUT_FOR_DELIVERY },
      });

      // notes string
      await service.bulkUpdateStatus({
        deliveryIds: ['del-1'],
        status: DeliveryStatus.OUT_FOR_DELIVERY,
        notes: 'Batch dispatch',
      });
      expect(prisma.delivery.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'del-1', status: DeliveryStatus.PENDING },
        data: {
          status: DeliveryStatus.OUT_FOR_DELIVERY,
          notes: 'Batch dispatch',
        },
      });

      // notes null
      await service.bulkUpdateStatus({
        deliveryIds: ['del-1'],
        status: DeliveryStatus.OUT_FOR_DELIVERY,
        notes: null,
      });
      expect(prisma.delivery.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'del-1', status: DeliveryStatus.PENDING },
        data: {
          status: DeliveryStatus.OUT_FOR_DELIVERY,
          notes: null,
        },
      });
    });

    it('should set deliveredAt when transitioning to DELIVERED and omit deliveredAt for other transitions', async () => {
      const fixedNow = new Date('2026-12-16T04:00:00.000Z');
      jest.useFakeTimers().setSystemTime(fixedNow);

      prisma.delivery.findMany.mockResolvedValue([
        { id: 'del-1', status: DeliveryStatus.OUT_FOR_DELIVERY },
      ]);
      prisma.delivery.updateMany.mockResolvedValue({ count: 1 });
      prisma.delivery.findUniqueOrThrow.mockResolvedValue({
        id: 'del-1',
        status: DeliveryStatus.DELIVERED,
      });

      await service.bulkUpdateStatus({
        deliveryIds: ['del-1'],
        status: DeliveryStatus.DELIVERED,
      });
      expect(prisma.delivery.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'del-1', status: DeliveryStatus.OUT_FOR_DELIVERY },
        data: {
          status: DeliveryStatus.DELIVERED,
          deliveredAt: fixedNow,
        },
      });

      prisma.delivery.findUniqueOrThrow.mockResolvedValue({
        id: 'del-1',
        status: DeliveryStatus.CANCELLED,
      });
      await service.bulkUpdateStatus({
        deliveryIds: ['del-1'],
        status: DeliveryStatus.CANCELLED,
      });
      expect(prisma.delivery.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'del-1', status: DeliveryStatus.OUT_FOR_DELIVERY },
        data: {
          status: DeliveryStatus.CANCELLED,
        },
      });
    });
  });

  describe('BulkUpdateDeliveryStatusDto validation', () => {
    it('should accept valid deliveryIds, status, and optional string or null notes', async () => {
      expect(
        await validate(
          plainToInstance(BulkUpdateDeliveryStatusDto, {
            deliveryIds: ['del-1', 'del-2'],
            status: DeliveryStatus.OUT_FOR_DELIVERY,
            notes: "Assigned for today's delivery",
          }),
        ),
      ).toHaveLength(0);

      expect(
        await validate(
          plainToInstance(BulkUpdateDeliveryStatusDto, {
            deliveryIds: ['del-1'],
            status: DeliveryStatus.CANCELLED,
            notes: null,
          }),
        ),
      ).toHaveLength(0);
    });

    it('should reject empty deliveryIds, duplicate IDs, more than 100 IDs, empty string IDs, invalid status, and overlong notes', async () => {
      // empty body
      expect(
        (await validate(plainToInstance(BulkUpdateDeliveryStatusDto, {})))
          .length,
      ).toBeGreaterThanOrEqual(2);

      // empty array
      expect(
        await validate(
          plainToInstance(BulkUpdateDeliveryStatusDto, {
            deliveryIds: [],
            status: DeliveryStatus.DELIVERED,
          }),
        ),
      ).toHaveLength(1);

      // duplicate IDs (including whitespace-trimmed duplicates)
      expect(
        await validate(
          plainToInstance(BulkUpdateDeliveryStatusDto, {
            deliveryIds: ['del-1', ' del-1 '],
            status: DeliveryStatus.DELIVERED,
          }),
        ),
      ).toHaveLength(1);

      // more than 100 IDs
      expect(
        await validate(
          plainToInstance(BulkUpdateDeliveryStatusDto, {
            deliveryIds: Array.from({ length: 101 }, (_, i) => `del-${i}`),
            status: DeliveryStatus.DELIVERED,
          }),
        ),
      ).toHaveLength(1);

      // empty / whitespace string ID
      expect(
        await validate(
          plainToInstance(BulkUpdateDeliveryStatusDto, {
            deliveryIds: ['del-1', '   '],
            status: DeliveryStatus.DELIVERED,
          }),
        ),
      ).toHaveLength(1);

      // invalid status
      expect(
        await validate(
          plainToInstance(BulkUpdateDeliveryStatusDto, {
            deliveryIds: ['del-1'],
            status: 'UNKNOWN',
          }),
        ),
      ).toHaveLength(1);

      // notes > 500 chars
      expect(
        await validate(
          plainToInstance(BulkUpdateDeliveryStatusDto, {
            deliveryIds: ['del-1'],
            status: DeliveryStatus.DELIVERED,
            notes: 'a'.repeat(501),
          }),
        ),
      ).toHaveLength(1);
    });
  });

  describe('AdminDeliveryQueryDto and UpdateDeliveryDto validation', () => {
    it('AdminDeliveryQueryDto should validate valid date, status, page, and limit', async () => {
      const dto = plainToInstance(AdminDeliveryQueryDto, {
        page: '2',
        limit: '15',
        date: '2026-12-16',
        status: DeliveryStatus.PENDING,
      });
      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
      expect(dto.page).toBe(2);
      expect(dto.limit).toBe(15);
    });

    it('AdminDeliveryQueryDto should validate and trim fromDate, toDate, search, customerId, and subscriptionId', async () => {
      const dto = plainToInstance(AdminDeliveryQueryDto, {
        fromDate: '2026-12-01',
        toDate: '2026-12-17',
        search: '  John Doe  ',
        customerId: '  user-123  ',
        subscriptionId: '  sub-1  ',
      });
      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
      expect(dto.fromDate).toBe('2026-12-01');
      expect(dto.toDate).toBe('2026-12-17');
      expect(dto.search).toBe('John Doe');
      expect(dto.customerId).toBe('user-123');
      expect(dto.subscriptionId).toBe('sub-1');
    });

    it('AdminDeliveryQueryDto should reject invalid fromDate/toDate, overlong search, and empty customerId/subscriptionId', async () => {
      expect(
        await validate(
          plainToInstance(AdminDeliveryQueryDto, { fromDate: '2026-02-31' }),
        ),
      ).toHaveLength(1);

      expect(
        await validate(
          plainToInstance(AdminDeliveryQueryDto, { toDate: '17-12-2026' }),
        ),
      ).toHaveLength(1);

      expect(
        await validate(
          plainToInstance(AdminDeliveryQueryDto, { search: 'a'.repeat(101) }),
        ),
      ).toHaveLength(1);

      expect(
        await validate(
          plainToInstance(AdminDeliveryQueryDto, { customerId: '   ' }),
        ),
      ).toHaveLength(1);

      expect(
        await validate(
          plainToInstance(AdminDeliveryQueryDto, { subscriptionId: '' }),
        ),
      ).toHaveLength(1);
    });

    it('AdminDeliveryQueryDto should reject invalid date formats and invalid status', async () => {
      const badDate = plainToInstance(AdminDeliveryQueryDto, {
        date: '2026-02-31',
      });
      expect(await validate(badDate)).toHaveLength(1);

      const badFormat = plainToInstance(AdminDeliveryQueryDto, {
        date: '2026-12-16T00:00:00Z',
      });
      expect(await validate(badFormat)).toHaveLength(1);

      const badStatus = plainToInstance(AdminDeliveryQueryDto, {
        status: 'INVALID_STATUS',
      });
      expect(await validate(badStatus)).toHaveLength(1);
    });

    it('UpdateDeliveryDto should accept valid status, string notes, and null notes', async () => {
      expect(
        await validate(
          plainToInstance(UpdateDeliveryDto, {
            status: DeliveryStatus.DELIVERED,
            notes: 'Delivered safely',
          }),
        ),
      ).toHaveLength(0);

      expect(
        await validate(
          plainToInstance(UpdateDeliveryDto, {
            notes: null,
          }),
        ),
      ).toHaveLength(0);
    });

    it('UpdateDeliveryDto should reject invalid status, null status, non-string notes, and notes > 500 chars', async () => {
      expect(
        await validate(
          plainToInstance(UpdateDeliveryDto, { status: 'UNKNOWN' }),
        ),
      ).toHaveLength(1);

      expect(
        await validate(plainToInstance(UpdateDeliveryDto, { status: null })),
      ).toHaveLength(1);

      expect(
        await validate(plainToInstance(UpdateDeliveryDto, { notes: 12345 })),
      ).toHaveLength(1);

      expect(
        await validate(
          plainToInstance(UpdateDeliveryDto, { notes: 'a'.repeat(501) }),
        ),
      ).toHaveLength(1);
    });
  });
});
