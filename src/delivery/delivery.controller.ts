import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AccessTokenGuard } from 'src/auth/guards/access-token.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { DeliveryGeneratorService } from './delivery-generator/delivery-generator.service';
import { GenerateDeliveryDto } from './dto/generate-delivery.dto';

@Controller('delivery')
@UseGuards(AccessTokenGuard, RolesGuard)
export class DeliveryController {
  constructor(
    private readonly deliveryGeneratorService: DeliveryGeneratorService,
  ) {}

  @Post('generate')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  async generate(@Body() dto: GenerateDeliveryDto) {
    return this.deliveryGeneratorService.generate(dto);
  }
}
