import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Delivery, DeliveryStatus, Prisma } from '@prisma/client';
import { DELIVERY_MESSAGES } from 'src/common/constants/delivery.messages';
import { toCalendarDateString } from 'src/common/utils/date.util';
import { PrismaService } from 'src/prisma/prisma.service';
import { AdminDeliveryQueryDto } from '../dto/admin-delivery-query.dto';
import { CustomerDeliveryQueryDto } from '../dto/customer-delivery-query.dto';
import { UpdateDeliveryDto } from '../dto/update-delivery.dto';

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

export interface AdminDeliveryCustomerSummary {
  id: string;
  name: string;
  phone: string | null;
  email: string;
}

export interface AdminDeliveryItem extends CustomerDeliveryItem {
  customer: AdminDeliveryCustomerSummary;
}

export interface PaginatedAdminDeliveries {
  data: AdminDeliveryItem[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

const ADMIN_DELIVERY_INCLUDE = {
  subscription: {
    select: {
      user: {
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
        },
      },
    },
  },
} satisfies Prisma.DeliveryInclude;

type DeliveryWithCustomer = Prisma.DeliveryGetPayload<{
  include: typeof ADMIN_DELIVERY_INCLUDE;
}>;

const ALLOWED_STATUS_TRANSITIONS: Record<DeliveryStatus, DeliveryStatus[]> = {
  [DeliveryStatus.PENDING]: [
    DeliveryStatus.OUT_FOR_DELIVERY,
    DeliveryStatus.DELIVERED,
    DeliveryStatus.MISSED,
    DeliveryStatus.CANCELLED,
  ],
  [DeliveryStatus.OUT_FOR_DELIVERY]: [
    DeliveryStatus.DELIVERED,
    DeliveryStatus.MISSED,
    DeliveryStatus.CANCELLED,
  ],
  [DeliveryStatus.DELIVERED]: [],
  [DeliveryStatus.MISSED]: [],
  [DeliveryStatus.CANCELLED]: [],
};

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

  async getAdminDeliveries(
    query: AdminDeliveryQueryDto = {},
  ): Promise<PaginatedAdminDeliveries> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const where: Prisma.DeliveryWhereInput = {
      ...(query.date !== undefined && {
        date: this.parseCalendarDateToUtcMidnight(query.date),
      }),
      ...(query.status !== undefined && {
        status: query.status,
      }),
    };

    const [deliveries, total] = await this.prisma.$transaction([
      this.prisma.delivery.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        include: ADMIN_DELIVERY_INCLUDE,
      }),
      this.prisma.delivery.count({
        where,
      }),
    ]);

    return {
      data: deliveries.map((delivery) => this.mapAdminDelivery(delivery)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getDeliveryById(id: string): Promise<AdminDeliveryItem> {
    const delivery = await this.prisma.delivery.findUnique({
      where: { id },
      include: ADMIN_DELIVERY_INCLUDE,
    });

    if (!delivery) {
      throw new NotFoundException(DELIVERY_MESSAGES.DELIVERY_NOT_FOUND);
    }

    return this.mapAdminDelivery(delivery);
  }

  async updateDelivery(
    id: string,
    dto: UpdateDeliveryDto,
  ): Promise<AdminDeliveryItem> {
    if (dto.status === undefined && dto.notes === undefined) {
      throw new BadRequestException(DELIVERY_MESSAGES.EMPTY_UPDATE_PAYLOAD);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.delivery.findUnique({
        where: { id },
      });

      if (!existing) {
        throw new NotFoundException(DELIVERY_MESSAGES.DELIVERY_NOT_FOUND);
      }

      const data: Prisma.DeliveryUpdateInput = {};

      if (dto.status !== undefined) {
        this.validateStatusTransition(existing.status, dto.status);
        data.status = dto.status;

        if (dto.status === DeliveryStatus.DELIVERED) {
          data.deliveredAt = new Date();
        }
      }

      if (dto.notes !== undefined) {
        data.notes = dto.notes;
      }

      return tx.delivery.update({
        where: { id },
        data,
        include: ADMIN_DELIVERY_INCLUDE,
      });
    });

    return this.mapAdminDelivery(updated);
  }

  private validateStatusTransition(
    currentStatus: DeliveryStatus,
    nextStatus: DeliveryStatus,
  ): void {
    if (currentStatus === nextStatus) {
      throw new BadRequestException(
        DELIVERY_MESSAGES.DELIVERY_ALREADY_IN_STATUS,
      );
    }

    const allowedTargets = ALLOWED_STATUS_TRANSITIONS[currentStatus];

    if (allowedTargets.length === 0) {
      throw new BadRequestException(
        DELIVERY_MESSAGES.CANNOT_UPDATE_TERMINAL_STATUS,
      );
    }

    if (!allowedTargets.includes(nextStatus)) {
      throw new BadRequestException(
        DELIVERY_MESSAGES.INVALID_STATUS_TRANSITION,
      );
    }
  }

  private parseCalendarDateToUtcMidnight(dateStr: string): Date {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!match) {
      throw new BadRequestException(DELIVERY_MESSAGES.INVALID_DATE_FORMAT);
    }

    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const day = parseInt(match[3], 10);

    const parsed = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));

    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      throw new BadRequestException(DELIVERY_MESSAGES.INVALID_CALENDAR_DATE);
    }

    return parsed;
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

  private mapAdminDelivery(delivery: DeliveryWithCustomer): AdminDeliveryItem {
    return {
      ...this.mapDelivery(delivery),
      customer: {
        id: delivery.subscription.user.id,
        name: delivery.subscription.user.name,
        phone: delivery.subscription.user.phone,
        email: delivery.subscription.user.email,
      },
    };
  }
}
