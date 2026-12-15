import { DeliveryStatus } from '@prisma/client';
import { IsEnum, IsString, MaxLength, ValidateIf } from 'class-validator';

export class UpdateDeliveryDto {
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined)
  @IsEnum(DeliveryStatus)
  status?: DeliveryStatus;

  @ValidateIf(
    (_object: unknown, value: unknown) => value !== undefined && value !== null,
  )
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}
