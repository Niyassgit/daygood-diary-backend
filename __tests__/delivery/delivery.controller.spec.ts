import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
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
  AdminDeliveryItem,
  BulkUpdateDeliveryStatusResponse,
  DeliveryService,
  DeliverySummary,
  PaginatedAdminDeliveries,
  PaginatedCustomerDeliveries,
} from 'src/delivery/delivery/delivery.service';
import { AdminDeliveryQueryDto } from 'src/delivery/dto/admin-delivery-query.dto';
import { BulkUpdateDeliveryStatusDto } from 'src/delivery/dto/bulk-update-delivery-status.dto';
import { CustomerDeliveryQueryDto } from 'src/delivery/dto/customer-delivery-query.dto';
import { DeliverySummaryQueryDto } from 'src/delivery/dto/delivery-summary-query.dto';
import { GenerateDeliveryDto } from 'src/delivery/dto/generate-delivery.dto';
import { UpdateDeliveryDto } from 'src/delivery/dto/update-delivery.dto';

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
    getAdminDeliveries: jest.Mock<
      Promise<PaginatedAdminDeliveries>,
      [AdminDeliveryQueryDto?]
    >;
    getDeliverySummary: jest.Mock<
      Promise<DeliverySummary>,
      [DeliverySummaryQueryDto?]
    >;
    getDeliveryById: jest.Mock<Promise<AdminDeliveryItem>, [string]>;
    bulkUpdateStatus: jest.Mock<
      Promise<BulkUpdateDeliveryStatusResponse>,
      [BulkUpdateDeliveryStatusDto]
    >;
    updateDelivery: jest.Mock<
      Promise<AdminDeliveryItem>,
      [string, UpdateDeliveryDto]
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
    getAdminDeliveries: jest.Mock<
      Promise<PaginatedAdminDeliveries>,
      [AdminDeliveryQueryDto?]
    >;
    getDeliverySummary: jest.Mock<
      Promise<DeliverySummary>,
      [DeliverySummaryQueryDto?]
    >;
    getDeliveryById: jest.Mock<Promise<AdminDeliveryItem>, [string]>;
    bulkUpdateStatus: jest.Mock<
      Promise<BulkUpdateDeliveryStatusResponse>,
      [BulkUpdateDeliveryStatusDto]
    >;
    updateDelivery: jest.Mock<
      Promise<AdminDeliveryItem>,
      [string, UpdateDeliveryDto]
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
    getAdminDeliveries: jest.fn<
      Promise<PaginatedAdminDeliveries>,
      [AdminDeliveryQueryDto?]
    >(),
    getDeliverySummary: jest.fn<
      Promise<DeliverySummary>,
      [DeliverySummaryQueryDto?]
    >(),
    getDeliveryById: jest.fn<Promise<AdminDeliveryItem>, [string]>(),
    bulkUpdateStatus: jest.fn<
      Promise<BulkUpdateDeliveryStatusResponse>,
      [BulkUpdateDeliveryStatusDto]
    >(),
    updateDelivery: jest.fn<
      Promise<AdminDeliveryItem>,
      [string, UpdateDeliveryDto]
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

  describe('admin delivery endpoints', () => {
    const mockAdminDeliveryItem: AdminDeliveryItem = {
      ...mockPaginatedDeliveries.data[0],
      customer: {
        id: 'user-123',
        name: 'Niyas',
        phone: '+919876543210',
        email: 'niyas@example.com',
      },
    };

    const mockPaginatedAdminDeliveries: PaginatedAdminDeliveries = {
      data: [mockAdminDeliveryItem],
      meta: {
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
      },
    };

    it('getSummary should delegate to deliveryService.getDeliverySummary with query', async () => {
      const query: DeliverySummaryQueryDto = { date: '2026-12-16' };
      const mockSummary: DeliverySummary = {
        date: '2026-12-16',
        totalDeliveries: 5,
        totalQuantity: 10,
        countsByStatus: {
          PENDING: 2,
          OUT_FOR_DELIVERY: 1,
          DELIVERED: 2,
          MISSED: 0,
          CANCELLED: 0,
        },
      };
      deliveryService.getDeliverySummary.mockResolvedValue(mockSummary);

      const result = await controller.getSummary(query);

      expect(deliveryService.getDeliverySummary).toHaveBeenCalledWith(query);
      expect(result).toEqual(mockSummary);
    });

    it('findAll should delegate to deliveryService.getAdminDeliveries with query including enhanced filters', async () => {
      const query: AdminDeliveryQueryDto = {
        page: 1,
        limit: 10,
        fromDate: '2026-12-01',
        toDate: '2026-12-17',
        status: DeliveryStatus.PENDING,
        search: 'niyas',
        customerId: 'user-123',
        subscriptionId: 'sub-1',
      };
      deliveryService.getAdminDeliveries.mockResolvedValue(
        mockPaginatedAdminDeliveries,
      );

      const result = await controller.findAll(query);

      expect(deliveryService.getAdminDeliveries).toHaveBeenCalledWith(query);
      expect(result).toEqual(mockPaginatedAdminDeliveries);
    });

    it('findOne should delegate to deliveryService.getDeliveryById with id', async () => {
      deliveryService.getDeliveryById.mockResolvedValue(mockAdminDeliveryItem);

      const result = await controller.findOne('del-1');

      expect(deliveryService.getDeliveryById).toHaveBeenCalledWith('del-1');
      expect(result).toEqual(mockAdminDeliveryItem);
    });

    it('findOne should propagate NotFoundException', async () => {
      deliveryService.getDeliveryById.mockRejectedValue(
        new NotFoundException('Delivery not found'),
      );

      await expect(controller.findOne('missing-id')).rejects.toThrow(
        new NotFoundException('Delivery not found'),
      );
    });

    it('bulkUpdateStatus should delegate to deliveryService.bulkUpdateStatus with dto', async () => {
      const dto: BulkUpdateDeliveryStatusDto = {
        deliveryIds: ['del-1', 'del-2'],
        status: DeliveryStatus.OUT_FOR_DELIVERY,
        notes: 'Morning dispatch',
      };
      const mockResponse: BulkUpdateDeliveryStatusResponse = {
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
      };
      deliveryService.bulkUpdateStatus.mockResolvedValue(mockResponse);

      const result = await controller.bulkUpdateStatus(dto);

      expect(deliveryService.bulkUpdateStatus).toHaveBeenCalledWith(dto);
      expect(result).toEqual(mockResponse);
    });

    it('update should delegate to deliveryService.updateDelivery with id and dto', async () => {
      const dto: UpdateDeliveryDto = {
        status: DeliveryStatus.DELIVERED,
        notes: 'Left at front door',
      };
      const updatedItem: AdminDeliveryItem = {
        ...mockAdminDeliveryItem,
        status: DeliveryStatus.DELIVERED,
        notes: 'Left at front door',
        deliveredAt: new Date('2026-12-16T01:30:00.000Z'),
      };
      deliveryService.updateDelivery.mockResolvedValue(updatedItem);

      const result = await controller.update('del-1', dto);

      expect(deliveryService.updateDelivery).toHaveBeenCalledWith('del-1', dto);
      expect(result).toEqual(updatedItem);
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

    it('should have ADMIN and SUPER_ADMIN roles applied to generate, getSummary, findAll, findOne, bulkUpdateStatus, and update endpoints', () => {
      for (const methodName of [
        'generate',
        'getSummary',
        'findAll',
        'findOne',
        'bulkUpdateStatus',
        'update',
      ] as const) {
        const method = Object.getOwnPropertyDescriptor(
          DeliveryController.prototype,
          methodName,
        )?.value as object;
        const roles = Reflect.getMetadata(ROLES_KEY, method) as unknown;
        expect(roles).toEqual([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
      }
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

    it('should declare static routes before dynamic :id routes', () => {
      const prototypeMethods = Object.getOwnPropertyNames(
        DeliveryController.prototype,
      );
      expect(prototypeMethods.indexOf('getUpcoming')).toBeLessThan(
        prototypeMethods.indexOf('findOne'),
      );
      expect(prototypeMethods.indexOf('getPrevious')).toBeLessThan(
        prototypeMethods.indexOf('findOne'),
      );
      expect(prototypeMethods.indexOf('getSummary')).toBeLessThan(
        prototypeMethods.indexOf('findOne'),
      );
      expect(prototypeMethods.indexOf('bulkUpdateStatus')).toBeLessThan(
        prototypeMethods.indexOf('update'),
      );
    });
  });
});
