import { BadRequestException, Injectable } from '@nestjs/common';
import {
  DayOfWeek,
  DeliveryStatus,
  Prisma,
  ProductAvailability,
  ProductStatus,
  SubscriptionStatus,
} from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { GenerateDeliveryDto } from '../dto/generate-delivery.dto';

export const DAY_OF_WEEK_MAP: Record<number, DayOfWeek> = {
  0: DayOfWeek.SUNDAY,
  1: DayOfWeek.MONDAY,
  2: DayOfWeek.TUESDAY,
  3: DayOfWeek.WEDNESDAY,
  4: DayOfWeek.THURSDAY,
  5: DayOfWeek.FRIDAY,
  6: DayOfWeek.SATURDAY,
};

export function getTomorrowInKolkata(baseDate = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const todayStr = formatter.format(baseDate);
  const [year, month, day] = todayStr.split('-').map(Number);
  const tomorrowUtc = new Date(Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0));
  return formatter.format(tomorrowUtc);
}

export function toCalendarDateString(
  date: Date | string,
  timeZone = 'Asia/Kolkata',
): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export interface SkippedSubscriptionDetail {
  subscriptionId: string;
  reason: string;
}

export interface DeliveryGenerationSummary {
  targetDate: string;
  totalEvaluated: number;
  created: number;
  alreadyExisting: number;
  skippedMissingAddress: number;
  skippedSkipDate: number;
  skippedNoSchedule: number;
  skippedInactiveProduct: number;
  skippedOutOfRange: number;
  skippedDetails: SkippedSubscriptionDetail[];
}

@Injectable()
export class DeliveryGeneratorService {
  constructor(private readonly prisma: PrismaService) {}

 async generate(
  dto?: GenerateDeliveryDto,
): Promise<DeliveryGenerationSummary> {
  let targetDateStr: string;

  if (dto?.date !== undefined) {
    if (typeof dto.date !== 'string') {
      throw new BadRequestException('Date must be in YYYY-MM-DD format');
    }
    targetDateStr = dto.date;
  } else {
    targetDateStr = getTomorrowInKolkata();
  }

    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(targetDateStr);
    if (!match) {
      throw new BadRequestException('Date must be in YYYY-MM-DD format');
    }

    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const day = parseInt(match[3], 10);

    const targetDateUtc = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));

    if (
      targetDateUtc.getUTCFullYear() !== year ||
      targetDateUtc.getUTCMonth() !== month - 1 ||
      targetDateUtc.getUTCDate() !== day
    ) {
      throw new BadRequestException('Please provide a valid calendar date');
    }

    const targetDayOfWeek = DAY_OF_WEEK_MAP[targetDateUtc.getUTCDay()];

    const activeSubscriptions = await this.prisma.subscription.findMany({
      where: {
        status: SubscriptionStatus.ACTIVE,
      },
      include: {
        product: true,
        schedules: true,
        skipDates: true,
        user: {
          include: {
            address: {
              where: {
                isDefault: true,
              },
              orderBy: {
                updatedAt: 'desc',
              },
              take: 1,
            },
          },
        },
      },
      orderBy: {
        createdAt: 'asc',
      },
    });

    const existingDeliveries = await this.prisma.delivery.findMany({
      where: {
        date: targetDateUtc,
      },
      select: {
        subscriptionId: true,
      },
    });
    const existingSubIds = new Set(
      existingDeliveries.map((d) => d.subscriptionId),
    );

    let created = 0;
    let alreadyExisting = 0;
    let skippedMissingAddress = 0;
    let skippedSkipDate = 0;
    let skippedNoSchedule = 0;
    let skippedInactiveProduct = 0;
    let skippedOutOfRange = 0;
    const skippedDetails: SkippedSubscriptionDetail[] = [];

    for (const subscription of activeSubscriptions) {
      const startDateStr = toCalendarDateString(subscription.startDate);
      const endDateStr = subscription.endDate
        ? toCalendarDateString(subscription.endDate)
        : null;

      if (
        targetDateStr < startDateStr ||
        (endDateStr && targetDateStr > endDateStr)
      ) {
        skippedOutOfRange++;
        skippedDetails.push({
          subscriptionId: subscription.id,
          reason: 'OUT_OF_RANGE',
        });
        continue;
      }

      const schedule = subscription.schedules.find(
        (s) => s.dayOfWeek === targetDayOfWeek && s.quantity > 0,
      );
      if (!schedule) {
        skippedNoSchedule++;
        skippedDetails.push({
          subscriptionId: subscription.id,
          reason: 'NO_SCHEDULE',
        });
        continue;
      }

      const hasSkipDate = subscription.skipDates.some(
        (sd) => toCalendarDateString(sd.date) === targetDateStr,
      );
      if (hasSkipDate) {
        skippedSkipDate++;
        skippedDetails.push({
          subscriptionId: subscription.id,
          reason: 'SKIP_DATE',
        });
        continue;
      }

      const product = subscription.product;
      if (
        !product ||
        product.status !== ProductStatus.ACTIVE ||
        product.availability !== ProductAvailability.AVAILABLE
      ) {
        skippedInactiveProduct++;
        skippedDetails.push({
          subscriptionId: subscription.id,
          reason: 'INACTIVE_PRODUCT',
        });
        continue;
      }

      const defaultAddress = subscription.user?.address?.[0];
      if (!defaultAddress) {
        skippedMissingAddress++;
        skippedDetails.push({
          subscriptionId: subscription.id,
          reason: 'MISSING_DEFAULT_ADDRESS',
        });
        continue;
      }

      if (existingSubIds.has(subscription.id)) {
        alreadyExisting++;
        continue;
      }

      try {
        await this.prisma.delivery.create({
          data: {
            subscriptionId: subscription.id,
            date: targetDateUtc,
            quantity: schedule.quantity,
            productName: product.name,
            status: DeliveryStatus.PENDING,
            addressId: defaultAddress.id,
            addressLine1: defaultAddress.line1,
            addressLine2: defaultAddress.line2 ?? null,
            addressCity: defaultAddress.city,
            addressState: defaultAddress.state,
            addressPincode: defaultAddress.pincode,
            addressLatitude: defaultAddress.latitude ?? null,
            addressLongitude: defaultAddress.longitude ?? null,
          },
        });
        created++;
        existingSubIds.add(subscription.id);
      } catch (error: unknown) {
        if (
          (error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002') ||
          (typeof error === 'object' &&
            error !== null &&
            'code' in error &&
            (error as { code?: unknown }).code === 'P2002')
        ) {
          alreadyExisting++;
        } else {
          throw error;
        }
      }
    }

    return {
      targetDate: targetDateStr,
      totalEvaluated: activeSubscriptions.length,
      created,
      alreadyExisting,
      skippedMissingAddress,
      skippedSkipDate,
      skippedNoSchedule,
      skippedInactiveProduct,
      skippedOutOfRange,
      skippedDetails,
    };
  }
}
