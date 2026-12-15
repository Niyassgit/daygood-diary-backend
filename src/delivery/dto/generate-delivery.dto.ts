import { IsDateString, Matches, ValidateIf } from 'class-validator';

export class GenerateDeliveryDto {
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined)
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
}
