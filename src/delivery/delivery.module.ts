import { Module } from '@nestjs/common';
import { DeliveryGeneratorService } from './delivery-generator/delivery-generator.service';
import { DeliveryService } from './delivery/delivery.service';
import { DeliveryController } from './delivery.controller';

@Module({
  controllers: [DeliveryController],
  providers: [DeliveryGeneratorService, DeliveryService],
  exports: [DeliveryGeneratorService, DeliveryService],
})
export class DeliveryModule {}
