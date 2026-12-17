import { DeliveryStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { DELIVERY_MESSAGES } from 'src/common/constants/delivery.messages';
import { CustomerDeliveryQueryDto } from './customer-delivery-query.dto';

function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class AdminDeliveryQueryDto extends CustomerDeliveryQueryDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: DELIVERY_MESSAGES.INVALID_DATE_FORMAT,
  })
  @IsDateString(
    { strict: true },
    {
      message: DELIVERY_MESSAGES.INVALID_CALENDAR_DATE,
    },
  )
  date?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: DELIVERY_MESSAGES.INVALID_DATE_FORMAT,
  })
  @IsDateString(
    { strict: true },
    {
      message: DELIVERY_MESSAGES.INVALID_CALENDAR_DATE,
    },
  )
  fromDate?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: DELIVERY_MESSAGES.INVALID_DATE_FORMAT,
  })
  @IsDateString(
    { strict: true },
    {
      message: DELIVERY_MESSAGES.INVALID_CALENDAR_DATE,
    },
  )
  toDate?: string;

  @IsOptional()
  @IsEnum(DeliveryStatus)
  status?: DeliveryStatus;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  customerId?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  subscriptionId?: string;
}
