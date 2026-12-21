import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Resturant } from 'src/resturant/Entity/Resturant.entity';
import { Payment } from 'src/payment/Entity/payment.entity';
import { paymentMethod } from 'src/payment/Enum/PaymentMethode.enum';
import { PaymentStatus } from 'src/payment/Enum/PaymentStatus.enum';
import { Wallet } from 'src/wallet/Entity/wallet.entity';
import { WithdrawalRequest } from 'src/wallet/Entity/WithdrawalRequest.entity';
import { WithdrawalStatus } from 'src/wallet/Enum/WithdrawalStatus.enum';
import { WithdrawalType } from 'src/wallet/Enum/WithdrawalType.enum';
import { Result } from 'src/SharedServices/Result';
import {
  AnalyticsGranularity,
  MenuCategoryPerformanceItem,
  MenuPerformanceItem,
  OrderTypeFilter,
  PaymentAnalyticsKpis,
  PaymentAnalyticsSummaryQueryDto,
  PaymentAnalyticsSummaryResponse,
  PaymentMethodBreakdownItem,
  PaymentStatusBreakdownItem,
  PaymentTransactionItemDto,
  PaymentTransactionsQueryDto,
  PaymentTransactionsResponse,
  SortDirection,
  TimeSeriesPoint,
  TransactionSortField,
} from './dto/payment-analytics.dto';
import {
  alignComparisonSeries,
  buildDeltas,
  buildKpis,
  DHAKA_TIMEZONE,
  formatBucketLabel,
  maskAccountNumber,
  parseAndValidateComparisonRange,
  parseAndValidateRange,
  resolveGranularity,
  roundCurrency,
  roundRate,
} from './payment-analytics.helpers';

export interface AnalyticsActor {
  userId: string;
  role?: string;
}

const DATA_LIMITATIONS: string[] = [
  'Refunded payments transition out of paid status on a single mutable payment record; refund rate is approximate.',
  'Refund period attribution uses approved refund request processedAt when available and falls back to payment createdat otherwise.',
  'Net revenue equals gross collected minus completed refunds; it is not profit (cost of goods is not modeled).',
];

@Injectable()
export class PaymentAnalyticsService {
  constructor(
    @InjectRepository(Resturant)
    private readonly restaurantRepo: Repository<Resturant>,
    @InjectRepository(Wallet)
    private readonly walletRepo: Repository<Wallet>,
    @InjectRepository(WithdrawalRequest)
    private readonly withdrawalRepo: Repository<WithdrawalRequest>,
    private readonly dataSource: DataSource,
  ) {}

  private async assertRestaurantAccess(
    restaurantId: string,
    user: AnalyticsActor,
  ): Promise<Resturant> {
    const restaurant = await this.restaurantRepo.findOne({
      where: { id: restaurantId },
    });
    if (!restaurant) {
      throw new NotFoundException('Restaurant not found.');
    }
    if (user.role !== 'admin' && restaurant.ownerid !== user.userId) {
      throw new ForbiddenException(
        "You are not authorized to access this restaurant's analytics.",
      );
    }
    return restaurant;
  }

  private buildScopeFilters(
    filters: {
      paymentMethod?: paymentMethod;
      paymentStatus?: PaymentStatus;
      orderType?: OrderTypeFilter;
    },
    startParamIndex: number,
  ): { clauses: string[]; params: unknown[]; nextIndex: number } {
    const clauses: string[] = [];
    const params: unknown[] = [];
    let idx = startParamIndex;

    if (filters.orderType === OrderTypeFilter.Main) {
      clauses.push(`p."orderId" IS NOT NULL AND ord_t.resturantid = $1`);
    } else if (filters.orderType === OrderTypeFilter.Addon) {
      clauses.push(`p."addOnOrderId" IS NOT NULL AND addon_t.resturantid = $1`);
    } else {
      clauses.push(
        `((p."orderId" IS NOT NULL AND ord_t.resturantid = $1) OR (p."addOnOrderId" IS NOT NULL AND addon_t.resturantid = $1))`,
      );
    }

    if (filters.paymentMethod) {
      clauses.push(`p."paymentMethode" = $${idx}`);
      params.push(filters.paymentMethod);
      idx++;
    }

    if (filters.paymentStatus) {
      clauses.push(`p.status = $${idx}`);
      params.push(filters.paymentStatus);
      idx++;
    }

    return { clauses, params, nextIndex: idx };
  }

  private async aggregateWindowKpis(
    restaurantId: string,
    from: Date,
    to: Date,
    filters: {
      paymentMethod?: paymentMethod;
      paymentStatus?: PaymentStatus;
      orderType?: OrderTypeFilter;
    },
  ): Promise<PaymentAnalyticsKpis> {
    const { clauses, params } = this.buildScopeFilters(filters, 4);
    const whereSql = clauses.join(' AND ');

    const sql = `
      WITH scoped AS (
        SELECT
          p.id,
          p.status,
          p."paymentMethode" AS payment_method,
          p.amount::numeric AS amount,
          p.createdat AS created_at,
          COALESCE(p."orderId", ao."orderId") AS parent_order_id,
          COALESCE(refund_req."processedAt", p.createdat) AS refund_effective_at
        FROM payment p
        LEFT JOIN "order" ord ON ord.id = p."orderId"
        LEFT JOIN tables ord_t ON ord_t.id = ord."tableId"
        LEFT JOIN add_on_order ao ON ao.id = p."addOnOrderId"
        LEFT JOIN "order" parent_ord ON parent_ord.id = ao."orderId"
        LEFT JOIN tables addon_t ON addon_t.id = parent_ord."tableId"
        LEFT JOIN LATERAL (
          SELECT wr."processedAt"
          FROM withdrawal_requests wr
          WHERE wr."paymentId" = p.id
            AND wr.type = '${WithdrawalType.Refund}'
            AND wr.status = '${WithdrawalStatus.Approved}'
            AND wr."deletedAt" IS NULL
          ORDER BY wr."processedAt" DESC NULLS LAST
          LIMIT 1
        ) refund_req ON true
        WHERE p."deletedAt" IS NULL
          AND ${whereSql}
      )
      SELECT
        COALESCE(SUM(amount) FILTER (WHERE status = '${PaymentStatus.Paid}' AND created_at >= $2 AND created_at < $3), 0) AS gross_collected,
        COALESCE(SUM(amount) FILTER (WHERE status = '${PaymentStatus.Refund}' AND refund_effective_at >= $2 AND refund_effective_at < $3), 0) AS refunded_amount,
        COUNT(id) FILTER (WHERE status = '${PaymentStatus.Paid}' AND created_at >= $2 AND created_at < $3) AS paid_transactions,
        COUNT(id) FILTER (WHERE status = '${PaymentStatus.Refund}' AND refund_effective_at >= $2 AND refund_effective_at < $3) AS refunded_transactions,
        COUNT(DISTINCT parent_order_id) FILTER (WHERE status = '${PaymentStatus.Paid}' AND created_at >= $2 AND created_at < $3) AS distinct_paid_orders,
        COUNT(id) FILTER (WHERE status = '${PaymentStatus.Paid}' AND payment_method <> '${paymentMethod.Cash}' AND created_at >= $2 AND created_at < $3) AS online_paid_transactions,
        COALESCE(SUM(amount) FILTER (WHERE status = '${PaymentStatus.Paid}' AND payment_method <> '${paymentMethod.Cash}' AND created_at >= $2 AND created_at < $3), 0) AS online_paid_amount
      FROM scoped
    `;

    const rows = (await this.dataSource.query(sql, [
      restaurantId,
      from,
      to,
      ...params,
    ])) as Array<Record<string, string | number | null>>;

    const row = rows[0] ?? {};
    return buildKpis({
      grossCollected: Number(row.gross_collected ?? 0),
      refundedAmount: Number(row.refunded_amount ?? 0),
      paidTransactions: Number(row.paid_transactions ?? 0),
      refundedTransactions: Number(row.refunded_transactions ?? 0),
      distinctPaidOrders: Number(row.distinct_paid_orders ?? 0),
      onlinePaidTransactions: Number(row.online_paid_transactions ?? 0),
      onlinePaidAmount: Number(row.online_paid_amount ?? 0),
    });
  }

  private async aggregateTimeSeries(
    restaurantId: string,
    from: Date,
    to: Date,
    granularity: AnalyticsGranularity,
    filters: {
      paymentMethod?: paymentMethod;
      paymentStatus?: PaymentStatus;
      orderType?: OrderTypeFilter;
    },
  ): Promise<TimeSeriesPoint[]> {
    const { clauses, params } = this.buildScopeFilters(filters, 5);
    const whereSql = clauses.join(' AND ');

    const sql = `
      WITH scoped AS (
        SELECT
          p.id,
          p.status,
          p.amount::numeric AS amount,
          p.createdat AS created_at,
          COALESCE(refund_req."processedAt", p.createdat) AS refund_effective_at
        FROM payment p
        LEFT JOIN "order" ord ON ord.id = p."orderId"
        LEFT JOIN tables ord_t ON ord_t.id = ord."tableId"
        LEFT JOIN add_on_order ao ON ao.id = p."addOnOrderId"
        LEFT JOIN "order" parent_ord ON parent_ord.id = ao."orderId"
        LEFT JOIN tables addon_t ON addon_t.id = parent_ord."tableId"
        LEFT JOIN LATERAL (
          SELECT wr."processedAt"
          FROM withdrawal_requests wr
          WHERE wr."paymentId" = p.id
            AND wr.type = '${WithdrawalType.Refund}'
            AND wr.status = '${WithdrawalStatus.Approved}'
            AND wr."deletedAt" IS NULL
          ORDER BY wr."processedAt" DESC NULLS LAST
          LIMIT 1
        ) refund_req ON true
        WHERE p."deletedAt" IS NULL
          AND ${whereSql}
      ),
      paid_buckets AS (
        SELECT
          TO_CHAR(DATE_TRUNC($4, (created_at AT TIME ZONE 'UTC') AT TIME ZONE '${DHAKA_TIMEZONE}'), 'YYYY-MM-DD') AS bucket,
          COALESCE(SUM(amount), 0) AS gross_collected,
          COUNT(id) AS paid_transactions
        FROM scoped
        WHERE status = '${PaymentStatus.Paid}'
          AND created_at >= $2
          AND created_at < $3
        GROUP BY 1
      ),
      refund_buckets AS (
        SELECT
          TO_CHAR(DATE_TRUNC($4, (refund_effective_at AT TIME ZONE 'UTC') AT TIME ZONE '${DHAKA_TIMEZONE}'), 'YYYY-MM-DD') AS bucket,
          COALESCE(SUM(amount), 0) AS refunded_amount,
          COUNT(id) AS refunded_transactions
        FROM scoped
        WHERE status = '${PaymentStatus.Refund}'
          AND refund_effective_at >= $2
          AND refund_effective_at < $3
        GROUP BY 1
      ),
      all_buckets AS (
        SELECT bucket FROM paid_buckets
        UNION
        SELECT bucket FROM refund_buckets
      )
      SELECT
        ab.bucket,
        COALESCE(pb.gross_collected, 0) AS gross_collected,
        COALESCE(rb.refunded_amount, 0) AS refunded_amount,
        COALESCE(pb.paid_transactions, 0) AS paid_transactions,
        COALESCE(rb.refunded_transactions, 0) AS refunded_transactions
      FROM all_buckets ab
      LEFT JOIN paid_buckets pb ON pb.bucket = ab.bucket
      LEFT JOIN refund_buckets rb ON rb.bucket = ab.bucket
      ORDER BY ab.bucket ASC
    `;

    const rows = (await this.dataSource.query(sql, [
      restaurantId,
      from,
      to,
      granularity,
      ...params,
    ])) as Array<Record<string, string | number | null>>;

    return rows.map((row) => {
      const bucket = String(row.bucket ?? '');
      const grossCollected = roundCurrency(Number(row.gross_collected ?? 0));
      const refundedAmount = roundCurrency(Number(row.refunded_amount ?? 0));
      return {
        bucket,
        label: formatBucketLabel(bucket, granularity),
        grossCollected,
        refundedAmount,
        netRevenue: roundCurrency(grossCollected - refundedAmount),
        paidTransactions: Number(row.paid_transactions ?? 0),
        refundedTransactions: Number(row.refunded_transactions ?? 0),
      };
    });
  }

  private async aggregateMethodAndStatusBreakdowns(
    restaurantId: string,
    from: Date,
    to: Date,
    filters: {
      paymentMethod?: paymentMethod;
      paymentStatus?: PaymentStatus;
      orderType?: OrderTypeFilter;
    },
  ): Promise<{
    methodBreakdown: PaymentMethodBreakdownItem[];
    statusBreakdown: PaymentStatusBreakdownItem[];
  }> {
    const { clauses, params } = this.buildScopeFilters(filters, 4);
    const whereSql = clauses.join(' AND ');

    const methodSql = `
      SELECT
        p."paymentMethode" AS method,
        COALESCE(SUM(p.amount::numeric), 0) AS amount,
        COUNT(p.id) AS count
      FROM payment p
      LEFT JOIN "order" ord ON ord.id = p."orderId"
      LEFT JOIN tables ord_t ON ord_t.id = ord."tableId"
      LEFT JOIN add_on_order ao ON ao.id = p."addOnOrderId"
      LEFT JOIN "order" parent_ord ON parent_ord.id = ao."orderId"
      LEFT JOIN tables addon_t ON addon_t.id = parent_ord."tableId"
      WHERE p."deletedAt" IS NULL
        AND p.status = '${PaymentStatus.Paid}'
        AND p.createdat >= $2
        AND p.createdat < $3
        AND ${whereSql}
      GROUP BY p."paymentMethode"
      ORDER BY amount DESC
    `;

    const statusSql = `
      SELECT
        p.status AS status,
        COALESCE(SUM(p.amount::numeric), 0) AS amount,
        COUNT(p.id) AS count
      FROM payment p
      LEFT JOIN "order" ord ON ord.id = p."orderId"
      LEFT JOIN tables ord_t ON ord_t.id = ord."tableId"
      LEFT JOIN add_on_order ao ON ao.id = p."addOnOrderId"
      LEFT JOIN "order" parent_ord ON parent_ord.id = ao."orderId"
      LEFT JOIN tables addon_t ON addon_t.id = parent_ord."tableId"
      WHERE p."deletedAt" IS NULL
        AND p.createdat >= $2
        AND p.createdat < $3
        AND ${whereSql}
      GROUP BY p.status
      ORDER BY count DESC
    `;

    const [methodRows, statusRows] = (await Promise.all([
      this.dataSource.query(methodSql, [restaurantId, from, to, ...params]),
      this.dataSource.query(statusSql, [restaurantId, from, to, ...params]),
    ])) as [
      Array<Record<string, string | number | null>>,
      Array<Record<string, string | number | null>>,
    ];

    const totalMethodAmount = methodRows.reduce(
      (sum, row) => sum + Number(row.amount ?? 0),
      0,
    );

    const methodBreakdown: PaymentMethodBreakdownItem[] = methodRows.map(
      (row) => {
        const amount = roundCurrency(Number(row.amount ?? 0));
        return {
          method: row.method as paymentMethod,
          amount,
          count: Number(row.count ?? 0),
          share:
            totalMethodAmount > 0
              ? roundRate((amount / totalMethodAmount) * 100)
              : 0,
        };
      },
    );

    const statusBreakdown: PaymentStatusBreakdownItem[] = statusRows.map(
      (row) => ({
        status: row.status as PaymentStatus,
        amount: roundCurrency(Number(row.amount ?? 0)),
        count: Number(row.count ?? 0),
      }),
    );

    return { methodBreakdown, statusBreakdown };
  }

  private async aggregateMenuPerformance(
    restaurantId: string,
    from: Date,
    to: Date,
    filters: {
      paymentMethod?: paymentMethod;
      orderType?: OrderTypeFilter;
    },
  ): Promise<{
    topItems: MenuPerformanceItem[];
    categories: MenuCategoryPerformanceItem[];
  }> {
    const params: unknown[] = [restaurantId, from, to];
    let methodClauseMain = '';
    let methodClauseAddon = '';

    if (filters.paymentMethod) {
      params.push(filters.paymentMethod);
      methodClauseMain = `AND p_main."paymentMethode" = $4`;
      methodClauseAddon = `AND p_addon."paymentMethode" = $4`;
    }

    const mainCondition = `(
      oi."orderId" IS NOT NULL
      AND p_main.status = '${PaymentStatus.Paid}'
      AND p_main.createdat >= $2
      AND p_main.createdat < $3
      AND o_main."OrderStatus" NOT IN ('canceled', 'failed')
      ${methodClauseMain}
    )`;

    const addonCondition = `(
      oi."addOnOrderId" IS NOT NULL
      AND p_addon.status = '${PaymentStatus.Paid}'
      AND p_addon.createdat >= $2
      AND p_addon.createdat < $3
      AND ao."OrderStatus" NOT IN ('canceled', 'failed')
      ${methodClauseAddon}
    )`;

    const matchCondition =
      filters.orderType === OrderTypeFilter.Main
        ? mainCondition
        : filters.orderType === OrderTypeFilter.Addon
          ? addonCondition
          : `(${mainCondition} OR ${addonCondition})`;

    const sql = `
      SELECT
        m.id AS menu_id,
        m."itemName" AS item_name,
        m.catagory AS category,
        m."isAvailable" AS is_available,
        COALESCE(SUM(oi.quantity), 0) AS quantity_sold,
        COALESCE(SUM(oi.price::numeric), 0) AS paid_revenue
      FROM ordered_items oi
      INNER JOIN menu m ON m.id = oi."itemId"
      LEFT JOIN "order" o_main ON o_main.id = oi."orderId"
      LEFT JOIN payment p_main ON p_main."orderId" = oi."orderId" AND p_main."deletedAt" IS NULL
      LEFT JOIN add_on_order ao ON ao.id = oi."addOnOrderId"
      LEFT JOIN payment p_addon ON p_addon."addOnOrderId" = oi."addOnOrderId" AND p_addon."deletedAt" IS NULL
      WHERE m."resturentId" = $1
        AND ${matchCondition}
      GROUP BY m.id, m."itemName", m.catagory, m."isAvailable"
      ORDER BY paid_revenue DESC, quantity_sold DESC
    `;

    const rows = (await this.dataSource.query(sql, params)) as Array<
      Record<string, string | number | boolean | null>
    >;

    const totalRevenue = rows.reduce(
      (sum, row) => sum + Number(row.paid_revenue ?? 0),
      0,
    );

    const allItems: MenuPerformanceItem[] = rows.map((row) => {
      const paidRevenue = roundCurrency(Number(row.paid_revenue ?? 0));
      return {
        menuId: String(row.menu_id),
        itemName: String(row.item_name ?? 'Unnamed item'),
        category: String(row.category ?? 'Uncategorized'),
        isAvailable: Boolean(row.is_available),
        quantitySold: Number(row.quantity_sold ?? 0),
        paidRevenue,
        share:
          totalRevenue > 0 ? roundRate((paidRevenue / totalRevenue) * 100) : 0,
      };
    });

    const categoryMap = new Map<
      string,
      { quantitySold: number; paidRevenue: number; itemCount: number }
    >();

    for (const item of allItems) {
      const entry = categoryMap.get(item.category) ?? {
        quantitySold: 0,
        paidRevenue: 0,
        itemCount: 0,
      };
      entry.quantitySold += item.quantitySold;
      entry.paidRevenue = roundCurrency(entry.paidRevenue + item.paidRevenue);
      entry.itemCount += 1;
      categoryMap.set(item.category, entry);
    }

    const categories: MenuCategoryPerformanceItem[] = Array.from(
      categoryMap.entries(),
    )
      .map(([category, stats]) => ({
        category,
        quantitySold: stats.quantitySold,
        paidRevenue: stats.paidRevenue,
        share:
          totalRevenue > 0
            ? roundRate((stats.paidRevenue / totalRevenue) * 100)
            : 0,
        itemCount: stats.itemCount,
      }))
      .sort((a, b) => b.paidRevenue - a.paidRevenue);

    return {
      topItems: allItems.slice(0, 10),
      categories,
    };
  }

  private async aggregateWalletAndPendingRefunds(restaurantId: string): Promise<{
    walletBalance: number | null;
    pendingRefundRequestsCount: number;
    pendingRefundRequestsAmount: number;
  }> {
    const wallet = await this.walletRepo.findOne({
      where: { restaurantId },
    });

    if (!wallet) {
      return {
        walletBalance: null,
        pendingRefundRequestsCount: 0,
        pendingRefundRequestsAmount: 0,
      };
    }

    const pendingRefundRow = (await this.withdrawalRepo
      .createQueryBuilder('wr')
      .select('COUNT(wr.id)', 'count')
      .addSelect('COALESCE(SUM(wr.amount), 0)', 'amount')
      .where('wr.walletId = :walletId', { walletId: wallet.id })
      .andWhere('wr.type = :type', { type: WithdrawalType.Refund })
      .andWhere('wr.status = :status', { status: WithdrawalStatus.Pending })
      .getRawOne()) as { count?: string; amount?: string } | undefined;

    return {
      walletBalance: roundCurrency(Number(wallet.balance ?? 0)),
      pendingRefundRequestsCount: Number(pendingRefundRow?.count ?? 0),
      pendingRefundRequestsAmount: roundCurrency(
        Number(pendingRefundRow?.amount ?? 0),
      ),
    };
  }

  async getPaymentSummary(
    restaurantId: string,
    user: AnalyticsActor,
    query: PaymentAnalyticsSummaryQueryDto,
  ): Promise<Result<PaymentAnalyticsSummaryResponse>> {
    await this.assertRestaurantAccess(restaurantId, user);

    const { from, to } = parseAndValidateRange(query.from, query.to);
    const comparisonRange = parseAndValidateComparisonRange(
      query.compareFrom,
      query.compareTo,
    );
    const granularity = resolveGranularity(from, to, query.granularity);

    const filters = {
      paymentMethod: query.paymentMethod,
      paymentStatus: query.paymentStatus,
      orderType: query.orderType,
    };

    const [
      kpis,
      currentSeries,
      breakdowns,
      menuPerformance,
      walletHealth,
      comparisonKpis,
      comparisonSeries,
    ] = await Promise.all([
      this.aggregateWindowKpis(restaurantId, from, to, filters),
      this.aggregateTimeSeries(restaurantId, from, to, granularity, filters),
      this.aggregateMethodAndStatusBreakdowns(restaurantId, from, to, filters),
      this.aggregateMenuPerformance(restaurantId, from, to, {
        paymentMethod: query.paymentMethod,
        orderType: query.orderType,
      }),
      this.aggregateWalletAndPendingRefunds(restaurantId),
      comparisonRange
        ? this.aggregateWindowKpis(
            restaurantId,
            comparisonRange.from,
            comparisonRange.to,
            filters,
          )
        : Promise.resolve(null),
      comparisonRange
        ? this.aggregateTimeSeries(
            restaurantId,
            comparisonRange.from,
            comparisonRange.to,
            granularity,
            filters,
          )
        : Promise.resolve(null),
    ]);

    const statusLookup = new Map(
      breakdowns.statusBreakdown.map((item) => [item.status, item]),
    );

    const processingRefund = statusLookup.get(PaymentStatus.ProcessingRefund);
    const pendingPayments = statusLookup.get(PaymentStatus.Pending);
    const failedPayments = statusLookup.get(PaymentStatus.Failed);

    const result = new Result<PaymentAnalyticsSummaryResponse>();
    result.Success = true;
    result.Message = 'Payment analytics summary retrieved successfully.';
    result.Data = {
      restaurantId,
      currency: 'BDT',
      timezone: DHAKA_TIMEZONE,
      range: {
        from: from.toISOString(),
        to: to.toISOString(),
        granularity,
      },
      comparisonRange: comparisonRange
        ? {
            from: comparisonRange.from.toISOString(),
            to: comparisonRange.to.toISOString(),
          }
        : null,
      kpis,
      comparisonKpis,
      deltas: comparisonKpis ? buildDeltas(kpis, comparisonKpis) : null,
      timeSeries: alignComparisonSeries(currentSeries, comparisonSeries),
      methodBreakdown: breakdowns.methodBreakdown,
      statusBreakdown: breakdowns.statusBreakdown,
      menuPerformance,
      health: {
        pendingRefundRequestsCount: walletHealth.pendingRefundRequestsCount,
        pendingRefundRequestsAmount: walletHealth.pendingRefundRequestsAmount,
        processingRefundPaymentsCount: processingRefund?.count ?? 0,
        processingRefundPaymentsAmount: processingRefund?.amount ?? 0,
        pendingPaymentsCount: pendingPayments?.count ?? 0,
        pendingPaymentsAmount: pendingPayments?.amount ?? 0,
        failedPaymentsCount: failedPayments?.count ?? 0,
        failedPaymentsAmount: failedPayments?.amount ?? 0,
        walletBalance: walletHealth.walletBalance,
      },
      dataLimitations: DATA_LIMITATIONS,
    };
    return result;
  }

  async getPaymentTransactions(
    restaurantId: string,
    user: AnalyticsActor,
    query: PaymentTransactionsQueryDto,
  ): Promise<Result<PaymentTransactionsResponse>> {
    await this.assertRestaurantAccess(restaurantId, user);

    const { from, to } = parseAndValidateRange(query.from, query.to);
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
    const sortField = query.sort ?? TransactionSortField.Date;
    const sortOrder =
      (query.sortOrder ?? SortDirection.Desc) === SortDirection.Asc
        ? 'ASC'
        : 'DESC';

    const { clauses, params, nextIndex } = this.buildScopeFilters(
      {
        paymentMethod: query.paymentMethod,
        paymentStatus: query.paymentStatus,
        orderType: query.orderType,
      },
      4,
    );

    const allParams: unknown[] = [restaurantId, from, to, ...params];
    let idx = nextIndex;

    const search = query.search?.trim();
    if (search) {
      clauses.push(
        `(p.id::text ILIKE $${idx} OR COALESCE(p."transectionId", '') ILIKE $${idx} OR COALESCE(p."orderId"::text, '') ILIKE $${idx} OR COALESCE(p."addOnOrderId"::text, '') ILIKE $${idx})`,
      );
      allParams.push(`%${search}%`);
      idx++;
    }

    const whereSql = clauses.join(' AND ');
    const orderColumn =
      sortField === TransactionSortField.Amount
        ? 'p.amount::numeric'
        : 'p.createdat';

    const baseJoinSql = `
      FROM payment p
      LEFT JOIN "order" ord ON ord.id = p."orderId"
      LEFT JOIN tables ord_t ON ord_t.id = ord."tableId"
      LEFT JOIN add_on_order ao ON ao.id = p."addOnOrderId"
      LEFT JOIN "order" parent_ord ON parent_ord.id = ao."orderId"
      LEFT JOIN tables addon_t ON addon_t.id = parent_ord."tableId"
      WHERE p."deletedAt" IS NULL
        AND p.createdat >= $2
        AND p.createdat < $3
        AND ${whereSql}
    `;

    const countSql = `SELECT COUNT(p.id) AS total ${baseJoinSql}`;
    const offset = (page - 1) * pageSize;
    const rowsSql = `
      SELECT
        p.id,
        p.createdat AS created_at,
        p."transectionId" AS transaction_id,
        p."orderId" AS order_id,
        p."addOnOrderId" AS add_on_order_id,
        p."paymentMethode" AS payment_method,
        p."acountNumber" AS account_number,
        p.status,
        p.amount::numeric AS amount
      ${baseJoinSql}
      ORDER BY ${orderColumn} ${sortOrder}, p.id DESC
      LIMIT $${idx} OFFSET $${idx + 1}
    `;

    const [countRows, dataRows] = (await Promise.all([
      this.dataSource.query(countSql, allParams),
      this.dataSource.query(rowsSql, [...allParams, pageSize, offset]),
    ])) as [
      Array<{ total?: string | number }>,
      Array<Record<string, string | number | Date | null>>,
    ];

    const totalItems = Number(countRows[0]?.total ?? 0);
    const totalPages = totalItems > 0 ? Math.ceil(totalItems / pageSize) : 0;

    const items: PaymentTransactionItemDto[] = dataRows.map((row) => ({
      id: String(row.id),
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : new Date(String(row.created_at)).toISOString(),
      transactionId: row.transaction_id ? String(row.transaction_id) : null,
      orderId: row.order_id ? String(row.order_id) : null,
      addOnOrderId: row.add_on_order_id ? String(row.add_on_order_id) : null,
      orderType: row.add_on_order_id
        ? OrderTypeFilter.Addon
        : OrderTypeFilter.Main,
      paymentMethod: row.payment_method as paymentMethod,
      maskedAccount: maskAccountNumber(
        row.account_number ? String(row.account_number) : null,
      ),
      status: row.status as PaymentStatus,
      amount: roundCurrency(Number(row.amount ?? 0)),
    }));

    const result = new Result<PaymentTransactionsResponse>();
    result.Success = true;
    result.Message = `${items.length} payment transactions retrieved.`;
    result.Data = {
      restaurantId,
      currency: 'BDT',
      timezone: DHAKA_TIMEZONE,
      range: {
        from: from.toISOString(),
        to: to.toISOString(),
      },
      items,
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages,
      },
    };
    return result;
  }
}
