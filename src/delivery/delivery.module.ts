import { Module } from '@nestjs/common';
import { DeliveryGeneratorService } from './delivery-generator/delivery-generator.service';
import { DeliveryService } from './delivery/delivery.service';
import { DeliveryController } from './delivery.controller';

@Module({
  providers: [DeliveryGeneratorService, DeliveryService],
  controllers: [DeliveryController]
})
export class DeliveryModule {}
