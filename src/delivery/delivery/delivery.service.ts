import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Delivery, DeliveryStatus, Prisma } from '@prisma/client';
import { DELIVERY_MESSAGES } from 'src/common/constants/delivery.messages';
import {
  DEFAULT_TIME_ZONE,
  getTodayUtcMidnightInKolkata,
  parseCalendarDateToUtcMidnight,
  toCalendarDateString,
} from 'src/common/utils/date.util';
import { PrismaService } from 'src/prisma/prisma.service';
import { AdminDeliveryQueryDto } from '../dto/admin-delivery-query.dto';
import { BulkUpdateDeliveryStatusDto } from '../dto/bulk-update-delivery-status.dto';
import { CustomerDeliveryQueryDto } from '../dto/customer-delivery-query.dto';
import { DeliverySummaryQueryDto } from '../dto/delivery-summary-query.dto';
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

export interface DeliverySummary {
  date: string;
  totalDeliveries: number;
  totalQuantity: number;
  countsByStatus: Record<DeliveryStatus, number>;
}

export interface BulkDeliveryUpdateItemData {
  id: string;
  status: DeliveryStatus;
}

export type BulkDeliveryUpdateItemResult =
  | {
      deliveryId: string;
      success: true;
      data: BulkDeliveryUpdateItemData;
    }
  | {
      deliveryId: string;
      success: false;
      message: string;
    };

export interface BulkUpdateDeliveryStatusResponse {
  totalRequested: number;
  succeeded: number;
  failed: number;
  results: BulkDeliveryUpdateItemResult[];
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
    const todayKolkataUtc = getTodayUtcMidnightInKolkata();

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
    const todayKolkataUtc = getTodayUtcMidnightInKolkata();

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

  async getDeliverySummary(
    query: DeliverySummaryQueryDto = {},
  ): Promise<DeliverySummary> {
    const targetDate =
      query.date !== undefined
        ? this.parseAdminCalendarDate(query.date)
        : getTodayUtcMidnightInKolkata();

    const dateStr =
      query.date !== undefined
        ? query.date
        : toCalendarDateString(targetDate, DEFAULT_TIME_ZONE);

    const grouped = await this.prisma.delivery.groupBy({
      by: ['status'],
      where: {
        date: targetDate,
      },
      _count: {
        _all: true,
      },
      _sum: {
        quantity: true,
      },
    });

    const countsByStatus: Record<DeliveryStatus, number> = {
      [DeliveryStatus.PENDING]: 0,
      [DeliveryStatus.OUT_FOR_DELIVERY]: 0,
      [DeliveryStatus.DELIVERED]: 0,
      [DeliveryStatus.MISSED]: 0,
      [DeliveryStatus.CANCELLED]: 0,
    };

    let totalDeliveries = 0;
    let totalQuantity = 0;

    for (const row of grouped) {
      const count = row._count._all;
      const quantity = row._sum.quantity ?? 0;
      countsByStatus[row.status] = count;
      totalDeliveries += count;
      totalQuantity += quantity;
    }

    return {
      date: dateStr,
      totalDeliveries,
      totalQuantity,
      countsByStatus,
    };
  }

  async getAdminDeliveries(
    query: AdminDeliveryQueryDto = {},
  ): Promise<PaginatedAdminDeliveries> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const where = this.buildAdminDeliveryWhere(query);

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

      if (dto.status !== undefined) {
        await this.executeStatusTransitionUpdate(
          tx,
          id,
          existing.status,
          dto.status,
          dto.notes,
        );

        return tx.delivery.findUniqueOrThrow({
          where: { id },
          include: ADMIN_DELIVERY_INCLUDE,
        });
      }

      const data: Prisma.DeliveryUpdateManyMutationInput = {};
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

  async bulkUpdateStatus(
    dto: BulkUpdateDeliveryStatusDto,
  ): Promise<BulkUpdateDeliveryStatusResponse> {
    if (new Set(dto.deliveryIds).size !== dto.deliveryIds.length) {
      throw new BadRequestException(DELIVERY_MESSAGES.DUPLICATE_DELIVERY_IDS);
    }

    const existingDeliveries = await this.prisma.delivery.findMany({
      where: {
        id: {
          in: dto.deliveryIds,
        },
      },
      select: {
        id: true,
        status: true,
      },
    });

    const existingById = new Map(
      existingDeliveries.map((delivery) => [delivery.id, delivery]),
    );

    const results: BulkDeliveryUpdateItemResult[] = [];
    let succeeded = 0;
    let failed = 0;

    for (const deliveryId of dto.deliveryIds) {
      const existing = existingById.get(deliveryId);
      if (!existing) {
        failed++;
        results.push({
          deliveryId,
          success: false,
          message: DELIVERY_MESSAGES.DELIVERY_NOT_FOUND,
        });
        continue;
      }

      try {
        this.validateStatusTransition(existing.status, dto.status);

        const updated = await this.prisma.$transaction(async (tx) => {
          await this.executeStatusTransitionUpdate(
            tx,
            deliveryId,
            existing.status,
            dto.status,
            dto.notes,
          );

          return tx.delivery.findUniqueOrThrow({
            where: { id: deliveryId },
            select: {
              id: true,
              status: true,
            },
          });
        });

        succeeded++;
        results.push({
          deliveryId,
          success: true,
          data: {
            id: updated.id,
            status: updated.status,
          },
        });
      } catch (error: unknown) {
        failed++;
        results.push({
          deliveryId,
          success: false,
          message:
            error instanceof HttpException
              ? error.message
              : 'Failed to update delivery status',
        });
      }
    }

    return {
      totalRequested: dto.deliveryIds.length,
      succeeded,
      failed,
      results,
    };
  }

  private async executeStatusTransitionUpdate(
    tx: Prisma.TransactionClient,
    id: string,
    currentStatus: DeliveryStatus,
    nextStatus: DeliveryStatus,
    notes?: string | null,
  ): Promise<void> {
    this.validateStatusTransition(currentStatus, nextStatus);

    const data: Prisma.DeliveryUpdateManyMutationInput = {
      status: nextStatus,
      ...(nextStatus === DeliveryStatus.DELIVERED && {
        deliveredAt: new Date(),
      }),
      ...(notes !== undefined && { notes }),
    };

    const result = await tx.delivery.updateMany({
      where: {
        id,
        status: currentStatus,
      },
      data,
    });

    if (result.count === 0) {
      throw new ConflictException(DELIVERY_MESSAGES.DELIVERY_STATUS_CONFLICT);
    }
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

  private parseAdminCalendarDate(dateStr: string): Date {
    return parseCalendarDateToUtcMidnight(dateStr, {
      invalidFormat: DELIVERY_MESSAGES.INVALID_DATE_FORMAT,
      invalidDate: DELIVERY_MESSAGES.INVALID_CALENDAR_DATE,
    });
  }

  private buildAdminDateFilter(
    query: AdminDeliveryQueryDto,
  ): Prisma.DeliveryWhereInput['date'] {
    if (
      query.date !== undefined &&
      (query.fromDate !== undefined || query.toDate !== undefined)
    ) {
      throw new BadRequestException(DELIVERY_MESSAGES.CONFLICTING_DATE_FILTERS);
    }

    if (query.date !== undefined) {
      return this.parseAdminCalendarDate(query.date);
    }

    if (query.fromDate === undefined && query.toDate === undefined) {
      return undefined;
    }

    const fromDate =
      query.fromDate !== undefined
        ? this.parseAdminCalendarDate(query.fromDate)
        : undefined;
    const toDate =
      query.toDate !== undefined
        ? this.parseAdminCalendarDate(query.toDate)
        : undefined;

    if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
      throw new BadRequestException(DELIVERY_MESSAGES.INVALID_DATE_RANGE);
    }

    return {
      ...(fromDate !== undefined && { gte: fromDate }),
      ...(toDate !== undefined && { lte: toDate }),
    };
  }

  private buildAdminDeliveryWhere(
    query: AdminDeliveryQueryDto,
  ): Prisma.DeliveryWhereInput {
    const dateFilter = this.buildAdminDateFilter(query);
    const trimmedSubscriptionId = query.subscriptionId?.trim();
    const trimmedCustomerId = query.customerId?.trim();
    const trimmedSearch = query.search?.trim();

    const userFilter: Prisma.UserWhereInput | undefined = trimmedSearch
      ? {
          OR: [
            {
              name: {
                contains: trimmedSearch,
                mode: 'insensitive',
              },
            },
            {
              phone: {
                contains: trimmedSearch,
                mode: 'insensitive',
              },
            },
            {
              email: {
                contains: trimmedSearch,
                mode: 'insensitive',
              },
            },
          ],
        }
      : undefined;

    const subscriptionFilter: Prisma.SubscriptionWhereInput | undefined =
      trimmedCustomerId || userFilter
        ? {
            ...(trimmedCustomerId && {
              userId: trimmedCustomerId,
            }),
            ...(userFilter && {
              user: userFilter,
            }),
          }
        : undefined;

    return {
      ...(dateFilter !== undefined && {
        date: dateFilter,
      }),
      ...(query.status !== undefined && {
        status: query.status,
      }),
      ...(trimmedSubscriptionId && {
        subscriptionId: trimmedSubscriptionId,
      }),
      ...(subscriptionFilter !== undefined && {
        subscription: subscriptionFilter,
      }),
    };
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
      date: toCalendarDateString(delivery.date, DEFAULT_TIME_ZONE),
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
