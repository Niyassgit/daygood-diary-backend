import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AccessTokenGuard } from 'src/auth/guards/access-token.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { ROLES_KEY } from 'src/auth/decorators/roles.decorator';
import { DeliveryController } from 'src/delivery/delivery.controller';
import {
  DeliveryGenerationSummary,
  DeliveryGeneratorService,
} from 'src/delivery/delivery-generator/delivery-generator.service';
import { GenerateDeliveryDto } from 'src/delivery/dto/generate-delivery.dto';

describe('DeliveryController', () => {
  let controller: DeliveryController;
  let deliveryGeneratorService: {
    generate: jest.Mock<
      Promise<DeliveryGenerationSummary>,
      [GenerateDeliveryDto?]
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

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [DeliveryController],
      providers: [
        {
          provide: DeliveryGeneratorService,
          useValue: mockDeliveryGeneratorService,
        },
      ],
    }).compile();

    controller = module.get<DeliveryController>(DeliveryController);
    deliveryGeneratorService = module.get(DeliveryGeneratorService);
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
  });
});
