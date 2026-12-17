import { DeliveryStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { DELIVERY_MESSAGES } from 'src/common/constants/delivery.messages';

function trimStringArray({ value }: { value: unknown }): unknown {
  if (!Array.isArray(value)) {
    return value;
  }

  return value.map((item: unknown) =>
    typeof item === 'string' ? item.trim() : item,
  );
}

export class BulkUpdateDeliveryStatusDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @Transform(trimStringArray)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @ArrayUnique({
    message: DELIVERY_MESSAGES.DUPLICATE_DELIVERY_IDS,
  })
  deliveryIds!: string[];

  @IsEnum(DeliveryStatus)
  status!: DeliveryStatus;

  @ValidateIf(
    (_object: unknown, value: unknown) => value !== undefined && value !== null,
  )
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}
