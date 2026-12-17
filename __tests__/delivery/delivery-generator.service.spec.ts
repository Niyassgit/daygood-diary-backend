import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  DayOfWeek,
  DeliveryStatus,
  Prisma,
  ProductAvailability,
  ProductStatus,
  SubscriptionStatus,
  UserStatus,
} from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { DeliveryGeneratorService } from 'src/delivery/delivery-generator/delivery-generator.service';
import { GenerateDeliveryDto } from 'src/delivery/dto/generate-delivery.dto';

describe('DeliveryGeneratorService', () => {
  let service: DeliveryGeneratorService;
  let prisma: {
    subscription: { findMany: jest.Mock };
    delivery: { findMany: jest.Mock; create: jest.Mock };
  };

  const mockPrismaService = {
    subscription: {
      findMany: jest.fn(),
    },
    delivery: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
  };

  const mockDefaultAddress = {
    id: 'addr-1',
    userId: 'user-123',
    label: 'Home',
    line1: '123 Palm Grove',
    line2: 'Apartment 4B',
    city: 'Kochi',
    state: 'Kerala',
    pincode: '682001',
    latitude: 9.9312,
    longitude: 76.2673,
    isDefault: true,
  };

  const mockProduct = {
    id: 'prod-1',
    name: 'Farm Fresh Cow Milk',
    status: ProductStatus.ACTIVE,
    availability: ProductAvailability.AVAILABLE,
  };

  // 2026-12-01 is a Tuesday
  const mockScheduleTuesday = {
    id: 'sch-1',
    subscriptionId: 'sub-1',
    dayOfWeek: DayOfWeek.TUESDAY,
    quantity: 2,
  };

  const mockActiveSubscription = {
    id: 'sub-1',
    userId: 'user-123',
    productId: 'prod-1',
    status: SubscriptionStatus.ACTIVE,
    startDate: new Date('2026-10-01T00:00:00.000Z'),
    endDate: null,
    product: mockProduct,
    schedules: [mockScheduleTuesday],
    skipDates: [],
    user: {
      id: 'user-123',
      name: 'Niyas',
      phone: '+919876543210',
      status: UserStatus.ACTIVE,
      address: [mockDefaultAddress],
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeliveryGeneratorService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<DeliveryGeneratorService>(DeliveryGeneratorService);
    prisma = module.get(PrismaService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('1. should successfully generate delivery for an eligible subscription', async () => {
    prisma.subscription.findMany.mockResolvedValue([mockActiveSubscription]);
    prisma.delivery.findMany.mockResolvedValue([]);
    prisma.delivery.create.mockResolvedValue({ id: 'del-1' });

    const result = await service.generate({ date: '2026-12-01' });

    expect(prisma.subscription.findMany).toHaveBeenCalledWith({
      where: {
        status: SubscriptionStatus.ACTIVE,
        user: {
          status: {
            not: UserStatus.BLOCKED,
          },
        },
      },
      include: {
        product: true,
        schedules: true,
        skipDates: true,
        user: {
          include: {
            address: {
              where: {
                isDefault: true,
              },
              orderBy: {
                updatedAt: 'desc',
              },
              take: 1,
            },
          },
        },
      },
      orderBy: {
        createdAt: 'asc',
      },
    });

    expect(prisma.delivery.create).toHaveBeenCalledWith({
      data: {
        subscriptionId: 'sub-1',
        date: new Date(Date.UTC(2026, 11, 1, 0, 0, 0, 0)),
        quantity: 2,
        productName: 'Farm Fresh Cow Milk',
        status: DeliveryStatus.PENDING,
        addressId: 'addr-1',
        addressLine1: '123 Palm Grove',
        addressLine2: 'Apartment 4B',
        addressCity: 'Kochi',
        addressState: 'Kerala',
        addressPincode: '682001',
        addressLatitude: 9.9312,
        addressLongitude: 76.2673,
      },
    });

    expect(result).toEqual({
      targetDate: '2026-12-01',
      totalEvaluated: 1,
      created: 1,
      alreadyExisting: 0,
      skippedMissingAddress: 0,
      skippedSkipDate: 0,
      skippedNoSchedule: 0,
      skippedInactiveProduct: 0,
      skippedOutOfRange: 0,
      skippedDetails: [],
    });
  });

  it('2. should use tomorrow in Asia/Kolkata as default target date when omitted', async () => {
    // Current time: 2026-11-30 18:00:00 IST -> Tomorrow in Asia/Kolkata is 2026-12-01
    jest.useFakeTimers().setSystemTime(new Date('2026-11-30T12:30:00.000Z'));

    prisma.subscription.findMany.mockResolvedValue([]);
    prisma.delivery.findMany.mockResolvedValue([]);

    const result = await service.generate();

    expect(result.targetDate).toBe('2026-12-01');
    expect(result.totalEvaluated).toBe(0);
  });

  it('3. should use explicit target date when provided in DTO', async () => {
    prisma.subscription.findMany.mockResolvedValue([]);
    prisma.delivery.findMany.mockResolvedValue([]);

    const result = await service.generate({ date: '2026-12-05' });

    expect(result.targetDate).toBe('2026-12-05');
  });

  it('4. should exclude inactive subscriptions by filtering ACTIVE status in Prisma query', async () => {
    prisma.subscription.findMany.mockResolvedValue([]);
    prisma.delivery.findMany.mockResolvedValue([]);

    const result = await service.generate({ date: '2026-12-01' });

    expect(prisma.subscription.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: SubscriptionStatus.ACTIVE,
          user: {
            status: {
              not: UserStatus.BLOCKED,
            },
          },
        },
      }),
    );
    expect(result.totalEvaluated).toBe(0);
    expect(result.created).toBe(0);
  });

  it('5. should skip subscription when target date is outside its date range', async () => {
    // Subscription starting in future
    const futureSubscription = {
      ...mockActiveSubscription,
      id: 'sub-future',
      startDate: new Date('2026-12-10T00:00:00.000Z'),
      endDate: null,
    };

    // Subscription ended in past
    const endedSubscription = {
      ...mockActiveSubscription,
      id: 'sub-ended',
      startDate: new Date('2026-09-01T00:00:00.000Z'),
      endDate: new Date('2026-11-20T00:00:00.000Z'),
    };

    prisma.subscription.findMany.mockResolvedValue([
      futureSubscription,
      endedSubscription,
    ]);
    prisma.delivery.findMany.mockResolvedValue([]);

    const result = await service.generate({ date: '2026-12-01' });

    expect(result.totalEvaluated).toBe(2);
    expect(result.created).toBe(0);
    expect(result.skippedOutOfRange).toBe(2);
    expect(result.skippedDetails).toEqual([
      { subscriptionId: 'sub-future', reason: 'OUT_OF_RANGE' },
      { subscriptionId: 'sub-ended', reason: 'OUT_OF_RANGE' },
    ]);
    expect(prisma.delivery.create).not.toHaveBeenCalled();
  });

  it('6. should match weekday schedule correctly for target date', async () => {
    // 2026-12-01 is Tuesday
    prisma.subscription.findMany.mockResolvedValue([mockActiveSubscription]);
    prisma.delivery.findMany.mockResolvedValue([]);
    prisma.delivery.create.mockResolvedValue({ id: 'del-1' });

    const result = await service.generate({ date: '2026-12-01' });

    expect(result.created).toBe(1);
    expect(result.skippedNoSchedule).toBe(0);
    expect(prisma.delivery.create).toHaveBeenCalled();
    const calls = prisma.delivery.create.mock.calls as unknown[][];
    const createCall = calls[0][0] as {
      data: { quantity: number };
    };
    expect(createCall.data.quantity).toBe(2);
  });

  it('7. should skip subscription when weekday schedule does not match target date', async () => {
    // Subscription only delivers on MONDAY; 2026-12-01 is TUESDAY
    const mondayOnlySubscription = {
      ...mockActiveSubscription,
      schedules: [
        {
          id: 'sch-mon',
          subscriptionId: 'sub-1',
          dayOfWeek: DayOfWeek.MONDAY,
          quantity: 3,
        },
      ],
    };

    prisma.subscription.findMany.mockResolvedValue([mondayOnlySubscription]);
    prisma.delivery.findMany.mockResolvedValue([]);

    const result = await service.generate({ date: '2026-12-01' });

    expect(result.totalEvaluated).toBe(1);
    expect(result.created).toBe(0);
    expect(result.skippedNoSchedule).toBe(1);
    expect(result.skippedDetails).toEqual([
      { subscriptionId: 'sub-1', reason: 'NO_SCHEDULE' },
    ]);
    expect(prisma.delivery.create).not.toHaveBeenCalled();
  });

  it('8. should skip subscription when a matching skip date exists for target date', async () => {
    const subscriptionWithSkipDate = {
      ...mockActiveSubscription,
      skipDates: [
        {
          id: 'skip-1',
          subscriptionId: 'sub-1',
          date: new Date('2026-12-01T00:00:00.000Z'),
          reason: 'Customer traveling',
        },
      ],
    };

    prisma.subscription.findMany.mockResolvedValue([subscriptionWithSkipDate]);
    prisma.delivery.findMany.mockResolvedValue([]);

    const result = await service.generate({ date: '2026-12-01' });

    expect(result.totalEvaluated).toBe(1);
    expect(result.created).toBe(0);
    expect(result.skippedSkipDate).toBe(1);
    expect(result.skippedDetails).toEqual([
      { subscriptionId: 'sub-1', reason: 'SKIP_DATE' },
    ]);
    expect(prisma.delivery.create).not.toHaveBeenCalled();
  });

  it('9. should skip subscription when customer has no default address', async () => {
    const subscriptionWithoutDefaultAddress = {
      ...mockActiveSubscription,
      user: {
        id: 'user-123',
        name: 'Niyas',
        address: [], // No address with isDefault: true
      },
    };

    prisma.subscription.findMany.mockResolvedValue([
      subscriptionWithoutDefaultAddress,
    ]);
    prisma.delivery.findMany.mockResolvedValue([]);

    const result = await service.generate({ date: '2026-12-01' });

    expect(result.totalEvaluated).toBe(1);
    expect(result.created).toBe(0);
    expect(result.skippedMissingAddress).toBe(1);
    expect(result.skippedDetails).toEqual([
      { subscriptionId: 'sub-1', reason: 'MISSING_DEFAULT_ADDRESS' },
    ]);
    expect(prisma.delivery.create).not.toHaveBeenCalled();
  });

  it('10. should skip subscription when product is INACTIVE', async () => {
    const subscriptionWithInactiveProduct = {
      ...mockActiveSubscription,
      product: {
        ...mockProduct,
        status: ProductStatus.INACTIVE,
      },
    };

    prisma.subscription.findMany.mockResolvedValue([
      subscriptionWithInactiveProduct,
    ]);
    prisma.delivery.findMany.mockResolvedValue([]);

    const result = await service.generate({ date: '2026-12-01' });

    expect(result.totalEvaluated).toBe(1);
    expect(result.created).toBe(0);
    expect(result.skippedInactiveProduct).toBe(1);
    expect(result.skippedDetails).toEqual([
      { subscriptionId: 'sub-1', reason: 'INACTIVE_PRODUCT' },
    ]);
    expect(prisma.delivery.create).not.toHaveBeenCalled();
  });

  it('11. should skip subscription when product availability is UNAVAILABLE', async () => {
    const subscriptionWithUnavailableProduct = {
      ...mockActiveSubscription,
      product: {
        ...mockProduct,
        availability: ProductAvailability.UNAVAILABLE,
      },
    };

    prisma.subscription.findMany.mockResolvedValue([
      subscriptionWithUnavailableProduct,
    ]);
    prisma.delivery.findMany.mockResolvedValue([]);

    const result = await service.generate({ date: '2026-12-01' });

    expect(result.totalEvaluated).toBe(1);
    expect(result.created).toBe(0);
    expect(result.skippedInactiveProduct).toBe(1);
    expect(result.skippedDetails).toEqual([
      { subscriptionId: 'sub-1', reason: 'INACTIVE_PRODUCT' },
    ]);
    expect(prisma.delivery.create).not.toHaveBeenCalled();
  });

  it('12. should count as alreadyExisting and skip create if delivery already exists', async () => {
    prisma.subscription.findMany.mockResolvedValue([mockActiveSubscription]);
    prisma.delivery.findMany.mockResolvedValue([{ subscriptionId: 'sub-1' }]);

    const result = await service.generate({ date: '2026-12-01' });

    expect(result.totalEvaluated).toBe(1);
    expect(result.created).toBe(0);
    expect(result.alreadyExisting).toBe(1);
    expect(prisma.delivery.create).not.toHaveBeenCalled();
  });

  it('13. should handle duplicate generation safely on Prisma P2002 error without throwing', async () => {
    prisma.subscription.findMany.mockResolvedValue([mockActiveSubscription]);
    prisma.delivery.findMany.mockResolvedValue([]);

    const p2002Error = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed on the fields: (`subscriptionId`,`date`)',
      {
        code: 'P2002',
        clientVersion: '6.19.3',
      },
    );
    prisma.delivery.create.mockRejectedValue(p2002Error);

    const result = await service.generate({ date: '2026-12-01' });

    expect(result.totalEvaluated).toBe(1);
    expect(result.created).toBe(0);
    expect(result.alreadyExisting).toBe(1);
  });

  it('14. should preserve product name and full address components as snapshots', async () => {
    prisma.subscription.findMany.mockResolvedValue([mockActiveSubscription]);
    prisma.delivery.findMany.mockResolvedValue([]);
    prisma.delivery.create.mockResolvedValue({ id: 'del-1' });

    await service.generate({ date: '2026-12-01' });

    expect(prisma.delivery.create).toHaveBeenCalled();
    const calls14 = prisma.delivery.create.mock.calls as unknown[][];
    const createCall = calls14[0][0] as {
      data: Record<string, unknown>;
    };
    expect(createCall.data).toMatchObject({
      productName: 'Farm Fresh Cow Milk',
      addressId: 'addr-1',
      addressLine1: '123 Palm Grove',
      addressLine2: 'Apartment 4B',
      addressCity: 'Kochi',
      addressState: 'Kerala',
      addressPincode: '682001',
      addressLatitude: 9.9312,
      addressLongitude: 76.2673,
    });
  });

  it('15. should use the exact scheduled quantity configured for the target weekday', async () => {
    const subscriptionWithQuantity5 = {
      ...mockActiveSubscription,
      schedules: [
        {
          id: 'sch-tue',
          subscriptionId: 'sub-1',
          dayOfWeek: DayOfWeek.TUESDAY,
          quantity: 5,
        },
      ],
    };

    prisma.subscription.findMany.mockResolvedValue([subscriptionWithQuantity5]);
    prisma.delivery.findMany.mockResolvedValue([]);
    prisma.delivery.create.mockResolvedValue({ id: 'del-1' });

    await service.generate({ date: '2026-12-01' });

    expect(prisma.delivery.create).toHaveBeenCalled();
    const calls15 = prisma.delivery.create.mock.calls as unknown[][];
    const quantityCall = calls15[0][0] as {
      data: { quantity: number };
    };
    expect(quantityCall.data.quantity).toBe(5);
  });

  it('16. should throw BadRequestException for invalid calendar date', async () => {
    await expect(service.generate({ date: '2026-02-31' })).rejects.toThrow(
      new BadRequestException('Please provide a valid calendar date'),
    );

    await expect(service.generate({ date: 'invalid-date' })).rejects.toThrow(
      new BadRequestException('Date must be in YYYY-MM-DD format'),
    );

    expect(prisma.subscription.findMany).not.toHaveBeenCalled();
    expect(prisma.delivery.create).not.toHaveBeenCalled();
  });

  it('17. should generate delivery when target date equals subscription startDate', async () => {
    const startTodaySubscription = {
      ...mockActiveSubscription,
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endDate: null,
    };

    prisma.subscription.findMany.mockResolvedValue([startTodaySubscription]);
    prisma.delivery.findMany.mockResolvedValue([]);
    prisma.delivery.create.mockResolvedValue({ id: 'del-1' });

    const result = await service.generate({ date: '2026-12-01' });

    expect(result.created).toBe(1);
    expect(result.skippedOutOfRange).toBe(0);
    expect(prisma.delivery.create).toHaveBeenCalledTimes(1);
  });

  it('18. should generate delivery when target date equals subscription endDate', async () => {
    const endTodaySubscription = {
      ...mockActiveSubscription,
      startDate: new Date('2026-11-01T00:00:00.000Z'),
      endDate: new Date('2026-12-01T00:00:00.000Z'),
    };

    prisma.subscription.findMany.mockResolvedValue([endTodaySubscription]);
    prisma.delivery.findMany.mockResolvedValue([]);
    prisma.delivery.create.mockResolvedValue({ id: 'del-1' });

    const result = await service.generate({ date: '2026-12-01' });

    expect(result.created).toBe(1);
    expect(result.skippedOutOfRange).toBe(0);
    expect(prisma.delivery.create).toHaveBeenCalledTimes(1);
  });

  it('19. should calculate tomorrow accurately across the Asia/Kolkata midnight boundary', async () => {
    prisma.subscription.findMany.mockResolvedValue([]);
    prisma.delivery.findMany.mockResolvedValue([]);

    // 2026-11-30 23:59:59 IST -> tomorrow is 2026-12-01
    jest.useFakeTimers().setSystemTime(new Date('2026-11-30T18:29:59.000Z'));
    const beforeMidnight = await service.generate();
    expect(beforeMidnight.targetDate).toBe('2026-12-01');

    // 2026-12-01 00:00:00 IST -> tomorrow is 2026-12-02
    jest.setSystemTime(new Date('2026-11-30T18:30:00.000Z'));
    const afterMidnight = await service.generate();
    expect(afterMidnight.targetDate).toBe('2026-12-02');
  });

  it('20. should handle year rollover when calculating tomorrow in Asia/Kolkata', async () => {
    // 2026-12-31 23:30:00 IST -> tomorrow is 2027-01-01
    jest.useFakeTimers().setSystemTime(new Date('2026-12-31T18:00:00.000Z'));

    prisma.subscription.findMany.mockResolvedValue([]);
    prisma.delivery.findMany.mockResolvedValue([]);

    const result = await service.generate();

    expect(result.targetDate).toBe('2027-01-01');
  });

  it('21. should reject explicit null date in DTO input', async () => {
    await expect(
      service.generate({ date: null as unknown as string }),
    ).rejects.toThrow(
      new BadRequestException('Date must be in YYYY-MM-DD format'),
    );

    expect(prisma.subscription.findMany).not.toHaveBeenCalled();
  });

  it('22. should propagate non-P2002 database errors without swallowing them', async () => {
    prisma.subscription.findMany.mockResolvedValue([mockActiveSubscription]);
    prisma.delivery.findMany.mockResolvedValue([]);

    const p2003Error = new Prisma.PrismaClientKnownRequestError(
      'Foreign key constraint failed',
      {
        code: 'P2003',
        clientVersion: '6.19.3',
      },
    );
    prisma.delivery.create.mockRejectedValue(p2003Error);

    await expect(service.generate({ date: '2026-12-01' })).rejects.toThrow(
      p2003Error,
    );
  });

  it('23. should accurately evaluate a mixed batch and ensure all counters sum to totalEvaluated', async () => {
    const subCreated = { ...mockActiveSubscription, id: 'sub-created' };
    const subExisting = { ...mockActiveSubscription, id: 'sub-existing' };
    const subOutOfRange = {
      ...mockActiveSubscription,
      id: 'sub-out-of-range',
      startDate: new Date('2026-12-15T00:00:00.000Z'),
    };
    const subNoSchedule = {
      ...mockActiveSubscription,
      id: 'sub-no-schedule',
      schedules: [
        {
          id: 'sch-wed',
          subscriptionId: 'sub-no-schedule',
          dayOfWeek: DayOfWeek.WEDNESDAY,
          quantity: 1,
        },
      ],
    };
    const subSkipDate = {
      ...mockActiveSubscription,
      id: 'sub-skip-date',
      skipDates: [
        {
          id: 'skip-1',
          subscriptionId: 'sub-skip-date',
          date: new Date('2026-12-01T00:00:00.000Z'),
          reason: 'Out of town',
        },
      ],
    };
    const subInactiveProduct = {
      ...mockActiveSubscription,
      id: 'sub-inactive-product',
      product: {
        ...mockProduct,
        status: ProductStatus.INACTIVE,
      },
    };
    const subMissingAddress = {
      ...mockActiveSubscription,
      id: 'sub-missing-address',
      user: {
        id: 'user-no-addr',
        name: 'No Addr',
        phone: '+919999999999',
        address: [],
      },
    };

    prisma.subscription.findMany.mockResolvedValue([
      subCreated,
      subExisting,
      subOutOfRange,
      subNoSchedule,
      subSkipDate,
      subInactiveProduct,
      subMissingAddress,
    ]);
    prisma.delivery.findMany.mockResolvedValue([
      { subscriptionId: 'sub-existing' },
    ]);
    prisma.delivery.create.mockResolvedValue({ id: 'del-created' });

    const result = await service.generate({ date: '2026-12-01' });

    expect(result).toEqual({
      targetDate: '2026-12-01',
      totalEvaluated: 7,
      created: 1,
      alreadyExisting: 1,
      skippedMissingAddress: 1,
      skippedSkipDate: 1,
      skippedNoSchedule: 1,
      skippedInactiveProduct: 1,
      skippedOutOfRange: 1,
      skippedDetails: [
        { subscriptionId: 'sub-out-of-range', reason: 'OUT_OF_RANGE' },
        { subscriptionId: 'sub-no-schedule', reason: 'NO_SCHEDULE' },
        { subscriptionId: 'sub-skip-date', reason: 'SKIP_DATE' },
        { subscriptionId: 'sub-inactive-product', reason: 'INACTIVE_PRODUCT' },
        {
          subscriptionId: 'sub-missing-address',
          reason: 'MISSING_DEFAULT_ADDRESS',
        },
      ],
    });

    const sumOfCounters =
      result.created +
      result.alreadyExisting +
      result.skippedMissingAddress +
      result.skippedSkipDate +
      result.skippedNoSchedule +
      result.skippedInactiveProduct +
      result.skippedOutOfRange;
    expect(sumOfCounters).toBe(result.totalEvaluated);
    expect(prisma.delivery.create).toHaveBeenCalledTimes(1);
  });

  it('24. should exclude BLOCKED customers in subscription query and not generate deliveries for them', async () => {
    prisma.subscription.findMany.mockResolvedValue([]);
    prisma.delivery.findMany.mockResolvedValue([]);

    const result = await service.generate({ date: '2026-12-01' });

    expect(prisma.subscription.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: SubscriptionStatus.ACTIVE,
          user: {
            status: {
              not: UserStatus.BLOCKED,
            },
          },
        }) as unknown,
      }),
    );
    expect(result).toEqual({
      targetDate: '2026-12-01',
      totalEvaluated: 0,
      created: 0,
      alreadyExisting: 0,
      skippedMissingAddress: 0,
      skippedSkipDate: 0,
      skippedNoSchedule: 0,
      skippedInactiveProduct: 0,
      skippedOutOfRange: 0,
      skippedDetails: [],
    });
    expect(prisma.delivery.create).not.toHaveBeenCalled();
  });

  describe('GenerateDeliveryDto validation', () => {
    it('should pass validation when date is omitted', async () => {
      const dto = plainToInstance(GenerateDeliveryDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should pass validation for a valid YYYY-MM-DD calendar date', async () => {
      const dto = plainToInstance(GenerateDeliveryDto, { date: '2026-12-01' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail validation for an invalid calendar date such as 2026-02-31', async () => {
      const dto = plainToInstance(GenerateDeliveryDto, { date: '2026-02-31' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0].constraints).toHaveProperty(
        'isDateString',
        'Please provide a valid calendar date',
      );
    });

    it('should fail validation for non-leap-year Feb 29', async () => {
      const dto = plainToInstance(GenerateDeliveryDto, { date: '2026-02-29' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0].constraints).toHaveProperty('isDateString');
    });

    it('should fail validation for ISO datetime strings not in YYYY-MM-DD format', async () => {
      const dto = plainToInstance(GenerateDeliveryDto, {
        date: '2026-12-01T00:00:00Z',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0].constraints).toHaveProperty(
        'matches',
        'Date must be in YYYY-MM-DD format',
      );
    });

    it('should fail validation when date is explicitly null or empty string', async () => {
      const nullDto = plainToInstance(GenerateDeliveryDto, { date: null });
      const nullErrors = await validate(nullDto);
      expect(nullErrors).toHaveLength(1);

      const emptyDto = plainToInstance(GenerateDeliveryDto, { date: '' });
      const emptyErrors = await validate(emptyDto);
      expect(emptyErrors).toHaveLength(1);
    });
  });
});
