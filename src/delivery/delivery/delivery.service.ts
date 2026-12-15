import { Injectable } from '@nestjs/common';
import { Delivery, DeliveryStatus, Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { toCalendarDateString } from 'src/common/utils/date.util';
import { CustomerDeliveryQueryDto } from '../dto/customer-delivery-query.dto';

export interface CustomerDeliveryAddressSnapshot {
  addressId: string | null;
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface CustomerDeliveryItem {
  id: string;
  subscriptionId: string;
  date: string;
  productName: string;
  quantity: number;
  status: DeliveryStatus;
  notes: string | null;
  address: CustomerDeliveryAddressSnapshot;
  deliveredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaginatedCustomerDeliveries {
  data: CustomerDeliveryItem[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

@Injectable()
export class DeliveryService {
  constructor(private readonly prisma: PrismaService) {}

  async getUpcomingDeliveries(
    userId: string,
    query: CustomerDeliveryQueryDto = {},
  ): Promise<PaginatedCustomerDeliveries> {
    const todayKolkataUtc = this.getTodayUtcMidnightInKolkata();

    const where: Prisma.DeliveryWhereInput = {
      subscription: {
        userId,
      },
      date: {
        gte: todayKolkataUtc,
      },
      status: {
        in: [DeliveryStatus.PENDING, DeliveryStatus.OUT_FOR_DELIVERY],
      },
    };

    return this.findPaginatedDeliveries(
      where,
      [{ date: 'asc' }, { createdAt: 'asc' }],
      query,
    );
  }

  async getPreviousDeliveries(
    userId: string,
    query: CustomerDeliveryQueryDto = {},
  ): Promise<PaginatedCustomerDeliveries> {
    const todayKolkataUtc = this.getTodayUtcMidnightInKolkata();

    const where: Prisma.DeliveryWhereInput = {
      subscription: {
        userId,
      },
      OR: [
        {
          date: {
            lt: todayKolkataUtc,
          },
        },
        {
          status: {
            in: [
              DeliveryStatus.DELIVERED,
              DeliveryStatus.MISSED,
              DeliveryStatus.CANCELLED,
            ],
          },
        },
      ],
    };

    return this.findPaginatedDeliveries(
      where,
      [{ date: 'desc' }, { createdAt: 'desc' }],
      query,
    );
  }

  private getTodayUtcMidnightInKolkata(baseDate = new Date()): Date {
    const todayStr = toCalendarDateString(baseDate, 'Asia/Kolkata');
    const [year, month, day] = todayStr.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
  }

  private async findPaginatedDeliveries(
    where: Prisma.DeliveryWhereInput,
    orderBy: Prisma.DeliveryOrderByWithRelationInput[],
    query: CustomerDeliveryQueryDto,
  ): Promise<PaginatedCustomerDeliveries> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const [deliveries, total] = await this.prisma.$transaction([
      this.prisma.delivery.findMany({
        where,
        skip,
        take: limit,
        orderBy,
      }),
      this.prisma.delivery.count({
        where,
      }),
    ]);

    return {
      data: deliveries.map((delivery) => this.mapDelivery(delivery)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  private mapDelivery(delivery: Delivery): CustomerDeliveryItem {
    return {
      id: delivery.id,
      subscriptionId: delivery.subscriptionId,
      date: toCalendarDateString(delivery.date, 'Asia/Kolkata'),
      productName: delivery.productName,
      quantity: delivery.quantity,
      status: delivery.status,
      notes: delivery.notes,
      address: {
        addressId: delivery.addressId,
        line1: delivery.addressLine1,
        line2: delivery.addressLine2,
        city: delivery.addressCity,
        state: delivery.addressState,
        pincode: delivery.addressPincode,
        latitude: delivery.addressLatitude,
        longitude: delivery.addressLongitude,
      },
      deliveredAt: delivery.deliveredAt,
      createdAt: delivery.createdAt,
      updatedAt: delivery.updatedAt,
    };
  }
}
