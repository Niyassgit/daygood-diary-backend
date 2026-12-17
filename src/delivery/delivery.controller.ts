import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AccessTokenGuard } from 'src/auth/guards/access-token.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';
import type { AuthenticatedRequest } from 'src/auth/types/authenticated-request';
import { DeliveryGeneratorService } from './delivery-generator/delivery-generator.service';
import { DeliveryService } from './delivery/delivery.service';
import { AdminDeliveryQueryDto } from './dto/admin-delivery-query.dto';
import { BulkUpdateDeliveryStatusDto } from './dto/bulk-update-delivery-status.dto';
import { CustomerDeliveryQueryDto } from './dto/customer-delivery-query.dto';
import { DeliverySummaryQueryDto } from './dto/delivery-summary-query.dto';
import { GenerateDeliveryDto } from './dto/generate-delivery.dto';
import { UpdateDeliveryDto } from './dto/update-delivery.dto';

@Controller('delivery')
@UseGuards(AccessTokenGuard, RolesGuard)
export class DeliveryController {
  constructor(
    private readonly deliveryGeneratorService: DeliveryGeneratorService,
    private readonly deliveryService: DeliveryService,
  ) {}

  @Post('generate')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  async generate(@Body() dto: GenerateDeliveryDto) {
    return this.deliveryGeneratorService.generate(dto);
  }

  @Get('upcoming')
  async getUpcoming(
    @Req() req: AuthenticatedRequest,
    @Query() query: CustomerDeliveryQueryDto,
  ) {
    return this.deliveryService.getUpcomingDeliveries(req.user.userId, query);
  }

  @Get('previous')
  async getPrevious(
    @Req() req: AuthenticatedRequest,
    @Query() query: CustomerDeliveryQueryDto,
  ) {
    return this.deliveryService.getPreviousDeliveries(req.user.userId, query);
  }

  @Get('summary')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  async getSummary(@Query() query: DeliverySummaryQueryDto) {
    return this.deliveryService.getDeliverySummary(query);
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  async findAll(@Query() query: AdminDeliveryQueryDto) {
    return this.deliveryService.getAdminDeliveries(query);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  async findOne(@Param('id') id: string) {
    return this.deliveryService.getDeliveryById(id);
  }

  @Patch('bulk-status')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  async bulkUpdateStatus(@Body() dto: BulkUpdateDeliveryStatusDto) {
    return this.deliveryService.bulkUpdateStatus(dto);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  async update(@Param('id') id: string, @Body() dto: UpdateDeliveryDto) {
    return this.deliveryService.updateDelivery(id, dto);
  }
}
