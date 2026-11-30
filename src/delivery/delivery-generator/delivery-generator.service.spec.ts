import { Test, TestingModule } from '@nestjs/testing';
import { DeliveryGeneratorService } from './delivery-generator.service';

describe('DeliveryGeneratorService', () => {
  let service: DeliveryGeneratorService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [DeliveryGeneratorService],
    }).compile();

    service = module.get<DeliveryGeneratorService>(DeliveryGeneratorService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
