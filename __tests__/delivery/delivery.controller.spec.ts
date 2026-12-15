import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { DeliveryStatus, UserRole } from '@prisma/client';
import { AccessTokenGuard } from 'src/auth/guards/access-token.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { ROLES_KEY } from 'src/auth/decorators/roles.decorator';
import type { AuthenticatedRequest } from 'src/auth/types/authenticated-request';
import { DeliveryController } from 'src/delivery/delivery.controller';
import {
  DeliveryGenerationSummary,
  DeliveryGeneratorService,
} from 'src/delivery/delivery-generator/delivery-generator.service';
import {
  DeliveryService,
  PaginatedCustomerDeliveries,
} from 'src/delivery/delivery/delivery.service';
import { CustomerDeliveryQueryDto } from 'src/delivery/dto/customer-delivery-query.dto';
import { GenerateDeliveryDto } from 'src/delivery/dto/generate-delivery.dto';

describe('DeliveryController', () => {
  let controller: DeliveryController;
  let deliveryGeneratorService: {
    generate: jest.Mock<
      Promise<DeliveryGenerationSummary>,
      [GenerateDeliveryDto?]
    >;
  };
  let deliveryService: {
    getUpcomingDeliveries: jest.Mock<
      Promise<PaginatedCustomerDeliveries>,
      [string, CustomerDeliveryQueryDto?]
    >;
    getPreviousDeliveries: jest.Mock<
      Promise<PaginatedCustomerDeliveries>,
      [string, CustomerDeliveryQueryDto?]
    >;
  };

  const mockDeliveryGeneratorService: {
    generate: jest.Mock<
      Promise<DeliveryGenerationSummary>,
      [GenerateDeliveryDto?]
    >;
  } = {
    generate: jest.fn<
      Promise<DeliveryGenerationSummary>,
      [GenerateDeliveryDto?]
    >(),
  };

  const mockDeliveryService: {
    getUpcomingDeliveries: jest.Mock<
      Promise<PaginatedCustomerDeliveries>,
      [string, CustomerDeliveryQueryDto?]
    >;
    getPreviousDeliveries: jest.Mock<
      Promise<PaginatedCustomerDeliveries>,
      [string, CustomerDeliveryQueryDto?]
    >;
  } = {
    getUpcomingDeliveries: jest.fn<
      Promise<PaginatedCustomerDeliveries>,
      [string, CustomerDeliveryQueryDto?]
    >(),
    getPreviousDeliveries: jest.fn<
      Promise<PaginatedCustomerDeliveries>,
      [string, CustomerDeliveryQueryDto?]
    >(),
  };

  const mockAuthenticatedRequest = {
    user: {
      userId: 'user-123',
      role: UserRole.CUSTOMER,
    },
  } as unknown as AuthenticatedRequest;

  const mockPaginatedDeliveries: PaginatedCustomerDeliveries = {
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
        deliveredAt: null,
        createdAt: new Date('2026-12-15T12:00:00.000Z'),
        updatedAt: new Date('2026-12-15T12:00:00.000Z'),
      },
    ],
    meta: {
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [DeliveryController],
      providers: [
        {
          provide: DeliveryGeneratorService,
          useValue: mockDeliveryGeneratorService,
        },
        {
          provide: DeliveryService,
          useValue: mockDeliveryService,
        },
      ],
    }).compile();

    controller = module.get<DeliveryController>(DeliveryController);
    deliveryGeneratorService = module.get(DeliveryGeneratorService);
    deliveryService = module.get(DeliveryService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('generate', () => {
    const mockSuccessResponse: DeliveryGenerationSummary = {
      targetDate: '2026-12-01',
      totalEvaluated: 10,
      created: 8,
      alreadyExisting: 1,
      skippedMissingAddress: 0,
      skippedSkipDate: 0,
      skippedNoSchedule: 0,
      skippedInactiveProduct: 1,
      skippedOutOfRange: 0,
      skippedDetails: [
        {
          subscriptionId: 'sub-9',
          reason: 'INACTIVE_PRODUCT',
        },
      ],
    };

    it('should call deliveryGeneratorService.generate with the provided dto', async () => {
      const dto: GenerateDeliveryDto = { date: '2026-12-01' };
      deliveryGeneratorService.generate.mockResolvedValue(mockSuccessResponse);

      const result = await controller.generate(dto);

      expect(deliveryGeneratorService.generate).toHaveBeenCalledWith(dto);
      expect(result).toEqual(mockSuccessResponse);
    });

    it('should call deliveryGeneratorService.generate with empty dto when none is provided', async () => {
      const dto: GenerateDeliveryDto = {};
      deliveryGeneratorService.generate.mockResolvedValue(mockSuccessResponse);

      const result = await controller.generate(dto);

      expect(deliveryGeneratorService.generate).toHaveBeenCalledWith(dto);
      expect(result).toEqual(mockSuccessResponse);
    });

    it('should propagate BadRequestException thrown by deliveryGeneratorService', async () => {
      const dto: GenerateDeliveryDto = { date: 'invalid-date' };
      deliveryGeneratorService.generate.mockRejectedValue(
        new BadRequestException('Date must be in YYYY-MM-DD format'),
      );

      await expect(controller.generate(dto)).rejects.toThrow(
        new BadRequestException('Date must be in YYYY-MM-DD format'),
      );
      expect(deliveryGeneratorService.generate).toHaveBeenCalledWith(dto);
    });
  });

  describe('getUpcoming', () => {
    it('should delegate to deliveryService.getUpcomingDeliveries with req.user.userId and query', async () => {
      const query: CustomerDeliveryQueryDto = { page: 2, limit: 5 };
      deliveryService.getUpcomingDeliveries.mockResolvedValue(
        mockPaginatedDeliveries,
      );

      const result = await controller.getUpcoming(
        mockAuthenticatedRequest,
        query,
      );

      expect(deliveryService.getUpcomingDeliveries).toHaveBeenCalledWith(
        'user-123',
        query,
      );
      expect(result).toEqual(mockPaginatedDeliveries);
    });
  });

  describe('getPrevious', () => {
    it('should delegate to deliveryService.getPreviousDeliveries with req.user.userId and query', async () => {
      const query: CustomerDeliveryQueryDto = { page: 1, limit: 20 };
      const previousResponse: PaginatedCustomerDeliveries = {
        ...mockPaginatedDeliveries,
        data: [
          {
            ...mockPaginatedDeliveries.data[0],
            date: '2026-12-14',
            status: DeliveryStatus.DELIVERED,
            deliveredAt: new Date('2026-12-14T01:30:00.000Z'),
          },
        ],
      };
      deliveryService.getPreviousDeliveries.mockResolvedValue(previousResponse);

      const result = await controller.getPrevious(
        mockAuthenticatedRequest,
        query,
      );

      expect(deliveryService.getPreviousDeliveries).toHaveBeenCalledWith(
        'user-123',
        query,
      );
      expect(result).toEqual(previousResponse);
    });
  });

  describe('guards and metadata', () => {
    it('should have AccessTokenGuard and RolesGuard applied to controller', () => {
      const guards = Reflect.getMetadata(
        '__guards__',
        DeliveryController,
      ) as unknown[];
      expect(guards).toBeDefined();
      expect(guards).toContain(AccessTokenGuard);
      expect(guards).toContain(RolesGuard);
    });

    it('should have ADMIN and SUPER_ADMIN roles applied to generate endpoint', () => {
      const generateMethod = Object.getOwnPropertyDescriptor(
        DeliveryController.prototype,
        'generate',
      )?.value as object;
      const roles = Reflect.getMetadata(ROLES_KEY, generateMethod) as unknown;
      expect(roles).toEqual([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
    });

    it('should not apply @Roles metadata to getUpcoming or getPrevious endpoints', () => {
      const getUpcomingMethod = Object.getOwnPropertyDescriptor(
        DeliveryController.prototype,
        'getUpcoming',
      )?.value as object;
      const getPreviousMethod = Object.getOwnPropertyDescriptor(
        DeliveryController.prototype,
        'getPrevious',
      )?.value as object;

      expect(Reflect.getMetadata(ROLES_KEY, getUpcomingMethod)).toBeUndefined();
      expect(Reflect.getMetadata(ROLES_KEY, getPreviousMethod)).toBeUndefined();
    });
  });
});
