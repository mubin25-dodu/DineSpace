import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PaymentAnalyticsService } from './payment-analytics.service';
import {
  alignComparisonSeries,
  buildDeltas,
  buildKpis,
  computeDelta,
  getCurrentMonthRangeDhaka,
  maskAccountNumber,
  parseAndValidateComparisonRange,
  parseAndValidateRange,
  resolveGranularity,
} from './payment-analytics.helpers';
import {
  AnalyticsGranularity,
  OrderTypeFilter,
  SortDirection,
  TransactionSortField,
} from './dto/payment-analytics.dto';
import { paymentMethod } from 'src/payment/Enum/PaymentMethode.enum';
import { PaymentStatus } from 'src/payment/Enum/PaymentStatus.enum';

describe('payment-analytics.helpers', () => {
  it('masks account numbers to at most last four digits', () => {
    expect(maskAccountNumber('01712345678')).toBe('••••5678');
    expect(maskAccountNumber(' 4242 ')).toBe('••••');
    expect(maskAccountNumber('12')).toBe('••••');
    expect(maskAccountNumber('')).toBeNull();
    expect(maskAccountNumber(null)).toBeNull();
    expect(maskAccountNumber(undefined)).toBeNull();
  });

  it('computes Dhaka current month half-open range accurately including leap day', () => {
    // 2024-02-29 10:00 Asia/Dhaka = 2024-02-29T04:00:00.000Z
    const leapNow = new Date('2024-02-29T04:00:00.000Z');
    const range = getCurrentMonthRangeDhaka(leapNow);
    // Start of Feb 1 2024 in Dhaka = 2024-01-31T18:00:00.000Z
    expect(range.from.toISOString()).toBe('2024-01-31T18:00:00.000Z');
    // Start of Mar 1 2024 in Dhaka = 2024-02-29T18:00:00.000Z
    expect(range.to.toISOString()).toBe('2024-02-29T18:00:00.000Z');
  });

  it('validates date ranges and rejects invalid or unbounded windows', () => {
    expect(() =>
      parseAndValidateRange('2026-03-10T00:00:00Z', '2026-03-10T00:00:00Z'),
    ).toThrow(BadRequestException);

    expect(() =>
      parseAndValidateRange('2026-03-11T00:00:00Z', '2026-03-10T00:00:00Z'),
    ).toThrow(BadRequestException);

    expect(() =>
      parseAndValidateRange('2025-01-01T00:00:00Z', '2026-06-01T00:00:00Z'),
    ).toThrow(BadRequestException);

    expect(() => parseAndValidateRange('2026-03-01T00:00:00Z', undefined)).toThrow(
      BadRequestException,
    );

    expect(() =>
      parseAndValidateComparisonRange('2026-02-01T00:00:00Z', undefined),
    ).toThrow(BadRequestException);

    const valid = parseAndValidateRange(
      '2024-02-01T00:00:00Z',
      '2024-03-01T00:00:00Z',
    );
    expect(resolveGranularity(valid.from, valid.to)).toBe(
      AnalyticsGranularity.Day,
    );
  });

  it('builds KPIs with zero-denominator safety and distinct paid order AOV', () => {
    const empty = buildKpis({
      grossCollected: 0,
      refundedAmount: 0,
      paidTransactions: 0,
      refundedTransactions: 0,
      distinctPaidOrders: 0,
      onlinePaidTransactions: 0,
      onlinePaidAmount: 0,
    });
    expect(empty.netRevenue).toBe(0);
    expect(empty.averageOrderValue).toBeNull();
    expect(empty.refundRate).toBeNull();
    expect(empty.onlinePaymentShare).toBeNull();

    // 3 paid transactions across 2 distinct parent orders (1 main + 1 add-on + 1 main)
    const populated = buildKpis({
      grossCollected: 1500,
      refundedAmount: 200,
      paidTransactions: 3,
      refundedTransactions: 1,
      distinctPaidOrders: 2,
      onlinePaidTransactions: 2,
      onlinePaidAmount: 1000,
    });
    expect(populated.netRevenue).toBe(1300);
    // AOV = 1500 / 2 distinct parent orders = 750 (NOT 1500 / 3 = 500)
    expect(populated.averageOrderValue).toBe(750);
    expect(populated.refundRate).toBeCloseTo(33.3333, 3);
    expect(populated.onlinePaymentShare).toBeCloseTo(66.6667, 3);
    expect(populated.refundRateIsApproximate).toBe(true);
  });

  it('returns null percent delta when baseline is zero', () => {
    expect(computeDelta(500, 0)).toEqual({ absolute: 500, percent: null });
    expect(computeDelta(120, 100)).toEqual({ absolute: 20, percent: 20 });
    expect(computeDelta(null, 100)).toEqual({ absolute: null, percent: null });

    const deltas = buildDeltas(
      buildKpis({
        grossCollected: 1000,
        refundedAmount: 100,
        paidTransactions: 4,
        refundedTransactions: 1,
        distinctPaidOrders: 4,
        onlinePaidTransactions: 3,
        onlinePaidAmount: 800,
      }),
      buildKpis({
        grossCollected: 0,
        refundedAmount: 0,
        paidTransactions: 0,
        refundedTransactions: 0,
        distinctPaidOrders: 0,
        onlinePaidTransactions: 0,
        onlinePaidAmount: 0,
      }),
    );
    expect(deltas.grossCollected).toEqual({ absolute: 1000, percent: null });
    expect(deltas.averageOrderValue).toEqual({ absolute: null, percent: null });
  });

  it('aligns comparison series buckets by index', () => {
    const aligned = alignComparisonSeries(
      [
        {
          bucket: '2026-03-01',
          label: 'Mar 1',
          grossCollected: 500,
          refundedAmount: 0,
          netRevenue: 500,
          paidTransactions: 2,
          refundedTransactions: 0,
        },
      ],
      [
        {
          bucket: '2026-02-01',
          label: 'Feb 1',
          grossCollected: 400,
          refundedAmount: 50,
          netRevenue: 350,
          paidTransactions: 2,
          refundedTransactions: 1,
        },
      ],
    );
    expect(aligned[0].compareGrossCollected).toBe(400);
    expect(aligned[0].compareNetRevenue).toBe(350);
    expect(aligned[0].compareLabel).toBe('Feb 1');
  });
});

describe('PaymentAnalyticsService', () => {
  const ownedRestaurant = {
    id: 'res-1',
    ownerid: 'owner-1',
    resturantName: 'Spice House',
  };

  function createServiceMocks() {
    const restaurantRepo = {
      findOne: jest.fn(),
    };
    const walletRepo = {
      findOne: jest.fn(),
    };
    const qb = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawOne: jest.fn().mockResolvedValue({ count: '2', amount: '350.00' }),
    };
    const withdrawalRepo = {
      createQueryBuilder: jest.fn().mockReturnValue(qb),
    };
    const dataSource = {
      query: jest.fn(),
    };

    const service = new PaymentAnalyticsService(
      restaurantRepo as never,
      walletRepo as never,
      withdrawalRepo as never,
      dataSource as never,
    );

    return { service, restaurantRepo, walletRepo, withdrawalRepo, dataSource };
  }

  it('denies another owner from reading restaurant analytics', async () => {
    const { service, restaurantRepo } = createServiceMocks();
    restaurantRepo.findOne.mockResolvedValue(ownedRestaurant);

    await expect(
      service.getPaymentSummary(
        'res-1',
        { userId: 'owner-2', role: 'owner' },
        { from: '2026-03-01T00:00:00Z', to: '2026-03-10T00:00:00Z' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('throws NotFoundException when restaurant does not exist', async () => {
    const { service, restaurantRepo } = createServiceMocks();
    restaurantRepo.findOne.mockResolvedValue(null);

    await expect(
      service.getPaymentSummary(
        'missing-res',
        { userId: 'admin-1', role: 'admin' },
        {},
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('allows admin to read any existing restaurant and aggregates summary accurately', async () => {
    const { service, restaurantRepo, walletRepo, dataSource } =
      createServiceMocks();
    restaurantRepo.findOne.mockResolvedValue(ownedRestaurant);
    walletRepo.findOne.mockResolvedValue({ id: 'wallet-1', balance: '2400.50' });

    // Order of dataSource.query calls in getPaymentSummary without comparison:
    // 1. aggregateWindowKpis
    // 2. aggregateTimeSeries
    // 3. methodBreakdown
    // 4. statusBreakdown
    // 5. menuPerformance
    dataSource.query
      .mockResolvedValueOnce([
        {
          gross_collected: '1800.00',
          refunded_amount: '200.00',
          paid_transactions: '4',
          refunded_transactions: '1',
          distinct_paid_orders: '3',
          online_paid_transactions: '3',
          online_paid_amount: '1400.00',
        },
      ])
      .mockResolvedValueOnce([
        {
          bucket: '2026-03-01',
          gross_collected: '1800.00',
          refunded_amount: '200.00',
          paid_transactions: '4',
          refunded_transactions: '1',
        },
      ])
      .mockResolvedValueOnce([
        { method: paymentMethod.Bkash, amount: '1400.00', count: '3' },
        { method: paymentMethod.Cash, amount: '400.00', count: '1' },
      ])
      .mockResolvedValueOnce([
        { status: PaymentStatus.Paid, amount: '1800.00', count: '4' },
        { status: PaymentStatus.Pending, amount: '150.00', count: '1' },
        { status: PaymentStatus.Failed, amount: '100.00', count: '1' },
        { status: PaymentStatus.ProcessingRefund, amount: '350.00', count: '2' },
      ])
      .mockResolvedValueOnce([
        {
          menu_id: 'menu-1',
          item_name: 'Beef Tehari',
          category: 'Rice',
          is_available: false,
          quantity_sold: '3',
          paid_revenue: '1200.00',
        },
        {
          menu_id: 'menu-2',
          item_name: 'Garlic Naan',
          category: 'Bread',
          is_available: true,
          quantity_sold: '5',
          paid_revenue: '600.00',
        },
      ]);

    const res = await service.getPaymentSummary(
      'res-1',
      { userId: 'admin-1', role: 'admin' },
      {
        from: '2026-03-01T00:00:00Z',
        to: '2026-03-10T00:00:00Z',
      },
    );

    expect(res.Success).toBe(true);
    expect(res.Data?.currency).toBe('BDT');
    expect(res.Data?.timezone).toBe('Asia/Dhaka');
    expect(res.Data?.kpis.grossCollected).toBe(1800);
    expect(res.Data?.kpis.refundedAmount).toBe(200);
    expect(res.Data?.kpis.netRevenue).toBe(1600);
    expect(res.Data?.kpis.averageOrderValue).toBe(600);
    expect(res.Data?.kpis.onlinePaymentShare).toBe(75);
    expect(res.Data?.menuPerformance.topItems[0].isAvailable).toBe(false);
    expect(res.Data?.menuPerformance.topItems[0].paidRevenue).toBe(1200);
    expect(res.Data?.health.pendingRefundRequestsCount).toBe(2);
    expect(res.Data?.health.failedPaymentsCount).toBe(1);
    expect(res.Data?.health.walletBalance).toBe(2400.5);
    expect(res.Data?.dataLimitations.length).toBeGreaterThan(0);

    // Ensure SQL joins both main and add-on orders and uses stored oi.price
    const kpiSql = String(dataSource.query.mock.calls[0][0]);
    expect(kpiSql).toContain('add_on_order');
    expect(kpiSql).toContain('COALESCE(p."orderId", ao."orderId")');
    const menuSql = String(dataSource.query.mock.calls[4][0]);
    expect(menuSql).toContain('SUM(oi.price::numeric)');
    expect(menuSql).not.toContain('m."isAvailable" = true');
  });

  it('paginates transactions, masks account numbers, and omits raw account/customer PII', async () => {
    const { service, restaurantRepo, dataSource } = createServiceMocks();
    restaurantRepo.findOne.mockResolvedValue(ownedRestaurant);

    dataSource.query
      .mockResolvedValueOnce([{ total: '25' }])
      .mockResolvedValueOnce([
        {
          id: 'pay-1',
          created_at: new Date('2026-03-02T10:00:00Z'),
          transaction_id: 'Fake-123',
          order_id: null,
          add_on_order_id: 'AON-1',
          payment_method: paymentMethod.Bkash,
          account_number: '01799887766',
          status: PaymentStatus.Paid,
          amount: '450.00',
        },
      ]);

    const res = await service.getPaymentTransactions(
      'res-1',
      { userId: 'owner-1', role: 'owner' },
      {
        from: '2026-03-01T00:00:00Z',
        to: '2026-03-10T00:00:00Z',
        page: 2,
        pageSize: 10,
        sort: TransactionSortField.Amount,
        sortOrder: SortDirection.Asc,
        orderType: OrderTypeFilter.Addon,
      },
    );

    expect(res.Success).toBe(true);
    expect(res.Data?.pagination).toEqual({
      page: 2,
      pageSize: 10,
      totalItems: 25,
      totalPages: 3,
    });
    const item = res.Data?.items[0];
    expect(item?.orderType).toBe(OrderTypeFilter.Addon);
    expect(item?.maskedAccount).toBe('••••7766');
    expect(JSON.stringify(item)).not.toContain('01799887766');
    expect(item).not.toHaveProperty('acountNumber');
    expect(item).not.toHaveProperty('customerName');
    expect(item).not.toHaveProperty('customerPhone');
  });
});
