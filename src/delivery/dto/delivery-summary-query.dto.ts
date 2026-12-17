import { IsDateString, IsOptional, Matches } from 'class-validator';
import { DELIVERY_MESSAGES } from 'src/common/constants/delivery.messages';

export class DeliverySummaryQueryDto {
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
}
