import { DeliveryStatus } from '@prisma/client';
import { IsDateString, IsEnum, IsOptional, Matches } from 'class-validator';
import { CustomerDeliveryQueryDto } from './customer-delivery-query.dto';

export class AdminDeliveryQueryDto extends CustomerDeliveryQueryDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Date must be in YYYY-MM-DD format',
  })
  @IsDateString(
    { strict: true },
    {
      message: 'Please provide a valid calendar date',
    },
  )
  date?: string;

  @IsOptional()
  @IsEnum(DeliveryStatus)
  status?: DeliveryStatus;
}
