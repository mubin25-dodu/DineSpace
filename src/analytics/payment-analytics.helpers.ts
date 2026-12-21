import { BadRequestException } from '@nestjs/common';
import {
  AnalyticsGranularity,
  KpiDelta,
  PaymentAnalyticsDeltas,
  PaymentAnalyticsKpis,
  TimeSeriesPoint,
} from './dto/payment-analytics.dto';

export const DHAKA_TIMEZONE = 'Asia/Dhaka' as const;
export const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
export const MAX_RANGE_DAYS = 366;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function roundRate(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10000) / 10000;
}

export function maskAccountNumber(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = String(raw).trim();
  if (!cleaned) return null;
  if (cleaned.length <= 4) {
    return '••••';
  }
  return `••••${cleaned.slice(-4)}`;
}

export function getCurrentMonthRangeDhaka(now: Date = new Date()): {
  from: Date;
  to: Date;
} {
  const dhakaNow = new Date(now.getTime() + DHAKA_OFFSET_MS);
  const year = dhakaNow.getUTCFullYear();
  const month = dhakaNow.getUTCMonth();
  const fromUtcMs = Date.UTC(year, month, 1, 0, 0, 0, 0) - DHAKA_OFFSET_MS;
  const nextDayUtcMs =
    Date.UTC(year, month, dhakaNow.getUTCDate() + 1, 0, 0, 0, 0) -
    DHAKA_OFFSET_MS;
  return {
    from: new Date(fromUtcMs),
    to: new Date(nextDayUtcMs),
  };
}

export function parseAndValidateRange(
  fromStr?: string,
  toStr?: string,
  now: Date = new Date(),
): { from: Date; to: Date } {
  if (!fromStr && !toStr) {
    return getCurrentMonthRangeDhaka(now);
  }
  if (!fromStr || !toStr) {
    throw new BadRequestException(
      'Both "from" and "to" ISO timestamps are required when specifying a date range.',
    );
  }

  const from = new Date(fromStr);
  const to = new Date(toStr);

  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new BadRequestException('Invalid "from" or "to" date format.');
  }

  if (from.getTime() >= to.getTime()) {
    throw new BadRequestException('"from" must be strictly earlier than "to".');
  }

  const diffDays = (to.getTime() - from.getTime()) / MS_PER_DAY;
  if (diffDays > MAX_RANGE_DAYS) {
    throw new BadRequestException(
      `Date range cannot exceed ${MAX_RANGE_DAYS} days.`,
    );
  }

  return { from, to };
}

export function parseAndValidateComparisonRange(
  compareFromStr?: string,
  compareToStr?: string,
): { from: Date; to: Date } | null {
  if (!compareFromStr && !compareToStr) {
    return null;
  }
  if (!compareFromStr || !compareToStr) {
    throw new BadRequestException(
      'Both "compareFrom" and "compareTo" are required when comparing periods.',
    );
  }
  return parseAndValidateRange(compareFromStr, compareToStr);
}

export function resolveGranularity(
  from: Date,
  to: Date,
  requested?: AnalyticsGranularity,
): AnalyticsGranularity {
  if (requested) return requested;
  const diffDays = (to.getTime() - from.getTime()) / MS_PER_DAY;
  if (diffDays <= 45) return AnalyticsGranularity.Day;
  if (diffDays <= 180) return AnalyticsGranularity.Week;
  return AnalyticsGranularity.Month;
}

export interface RawKpiTotals {
  grossCollected: number;
  refundedAmount: number;
  paidTransactions: number;
  refundedTransactions: number;
  distinctPaidOrders: number;
  onlinePaidTransactions: number;
  onlinePaidAmount: number;
}

export function buildKpis(raw: RawKpiTotals): PaymentAnalyticsKpis {
  const grossCollected = roundCurrency(raw.grossCollected);
  const refundedAmount = roundCurrency(raw.refundedAmount);
  const netRevenue = roundCurrency(grossCollected - refundedAmount);
  const paidTransactions = Math.max(0, Math.trunc(raw.paidTransactions));
  const refundedTransactions = Math.max(
    0,
    Math.trunc(raw.refundedTransactions),
  );
  const distinctPaidOrders = Math.max(0, Math.trunc(raw.distinctPaidOrders));
  const onlinePaidTransactions = Math.max(
    0,
    Math.trunc(raw.onlinePaidTransactions),
  );
  const onlinePaidAmount = roundCurrency(raw.onlinePaidAmount);

  return {
    grossCollected,
    refundedAmount,
    netRevenue,
    paidTransactions,
    refundedTransactions,
    distinctPaidOrders,
    averageOrderValue:
      distinctPaidOrders > 0
        ? roundCurrency(grossCollected / distinctPaidOrders)
        : null,
    refundRate:
      paidTransactions > 0
        ? roundRate((refundedTransactions / paidTransactions) * 100)
        : null,
    refundRateIsApproximate: true,
    onlinePaymentShare:
      paidTransactions > 0
        ? roundRate((onlinePaidTransactions / paidTransactions) * 100)
        : null,
    onlinePaidTransactions,
    onlinePaidAmount,
  };
}

export function computeDelta(
  current: number | null,
  previous: number | null,
): KpiDelta {
  if (current === null || previous === null) {
    return { absolute: null, percent: null };
  }
  const absolute = roundCurrency(current - previous);
  if (previous === 0) {
    return { absolute, percent: null };
  }
  const percent = roundCurrency(((current - previous) / Math.abs(previous)) * 100);
  return { absolute, percent };
}

export function buildDeltas(
  current: PaymentAnalyticsKpis,
  previous: PaymentAnalyticsKpis,
): PaymentAnalyticsDeltas {
  return {
    grossCollected: computeDelta(
      current.grossCollected,
      previous.grossCollected,
    ),
    refundedAmount: computeDelta(
      current.refundedAmount,
      previous.refundedAmount,
    ),
    netRevenue: computeDelta(current.netRevenue, previous.netRevenue),
    paidTransactions: computeDelta(
      current.paidTransactions,
      previous.paidTransactions,
    ),
    averageOrderValue: computeDelta(
      current.averageOrderValue,
      previous.averageOrderValue,
    ),
    onlinePaymentShare: computeDelta(
      current.onlinePaymentShare,
      previous.onlinePaymentShare,
    ),
  };
}

export function formatBucketLabel(
  bucketIsoDate: string,
  granularity: AnalyticsGranularity,
): string {
  const [y, m, d] = bucketIsoDate.split('-').map(Number);
  if (!y || !m || !d) return bucketIsoDate;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (granularity === AnalyticsGranularity.Month) {
    return date.toLocaleDateString('en-US', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  if (granularity === AnalyticsGranularity.Week) {
    return `Wk ${date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    })}`;
  }
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function alignComparisonSeries(
  current: TimeSeriesPoint[],
  comparison: TimeSeriesPoint[] | null,
): TimeSeriesPoint[] {
  if (!comparison) return current;
  return current.map((point, index) => {
    const cmp = comparison[index];
    return {
      ...point,
      compareBucket: cmp?.bucket ?? null,
      compareLabel: cmp?.label ?? null,
      compareGrossCollected: cmp ? cmp.grossCollected : null,
      compareRefundedAmount: cmp ? cmp.refundedAmount : null,
      compareNetRevenue: cmp ? cmp.netRevenue : null,
      comparePaidTransactions: cmp ? cmp.paidTransactions : null,
      compareRefundedTransactions: cmp ? cmp.refundedTransactions : null,
    };
  });
}
