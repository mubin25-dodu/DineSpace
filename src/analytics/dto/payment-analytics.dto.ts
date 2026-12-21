import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { paymentMethod } from 'src/payment/Enum/PaymentMethode.enum';
import { PaymentStatus } from 'src/payment/Enum/PaymentStatus.enum';

export enum OrderTypeFilter {
  Main = 'main',
  Addon = 'addon',
}

export enum AnalyticsGranularity {
  Day = 'day',
  Week = 'week',
  Month = 'month',
}

export enum TransactionSortField {
  Date = 'date',
  Amount = 'amount',
}

export enum SortDirection {
  Asc = 'asc',
  Desc = 'desc',
}

export class PaymentAnalyticsSummaryQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsDateString()
  compareFrom?: string;

  @IsOptional()
  @IsDateString()
  compareTo?: string;

  @IsOptional()
  @IsEnum(paymentMethod)
  paymentMethod?: paymentMethod;

  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @IsOptional()
  @IsEnum(OrderTypeFilter)
  orderType?: OrderTypeFilter;

  @IsOptional()
  @IsEnum(AnalyticsGranularity)
  granularity?: AnalyticsGranularity;
}

export class PaymentTransactionsQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;

  @IsOptional()
  @IsEnum(TransactionSortField)
  sort?: TransactionSortField = TransactionSortField.Date;

  @IsOptional()
  @IsEnum(SortDirection)
  sortOrder?: SortDirection = SortDirection.Desc;

  @IsOptional()
  @IsEnum(paymentMethod)
  paymentMethod?: paymentMethod;

  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @IsOptional()
  @IsEnum(OrderTypeFilter)
  orderType?: OrderTypeFilter;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export interface KpiDelta {
  absolute: number | null;
  percent: number | null;
}

export interface PaymentAnalyticsKpis {
  grossCollected: number;
  refundedAmount: number;
  netRevenue: number;
  paidTransactions: number;
  refundedTransactions: number;
  distinctPaidOrders: number;
  averageOrderValue: number | null;
  refundRate: number | null;
  refundRateIsApproximate: boolean;
  onlinePaymentShare: number | null;
  onlinePaidTransactions: number;
  onlinePaidAmount: number;
}

export interface PaymentAnalyticsDeltas {
  grossCollected: KpiDelta;
  refundedAmount: KpiDelta;
  netRevenue: KpiDelta;
  paidTransactions: KpiDelta;
  averageOrderValue: KpiDelta;
  onlinePaymentShare: KpiDelta;
}

export interface TimeSeriesPoint {
  bucket: string;
  label: string;
  grossCollected: number;
  refundedAmount: number;
  netRevenue: number;
  paidTransactions: number;
  refundedTransactions: number;
  compareBucket?: string | null;
  compareLabel?: string | null;
  compareGrossCollected?: number | null;
  compareRefundedAmount?: number | null;
  compareNetRevenue?: number | null;
  comparePaidTransactions?: number | null;
  compareRefundedTransactions?: number | null;
}

export interface PaymentMethodBreakdownItem {
  method: paymentMethod;
  amount: number;
  count: number;
  share: number;
}

export interface PaymentStatusBreakdownItem {
  status: PaymentStatus;
  amount: number;
  count: number;
}

export interface MenuPerformanceItem {
  menuId: string;
  itemName: string;
  category: string;
  isAvailable: boolean;
  quantitySold: number;
  paidRevenue: number;
  share: number;
}

export interface MenuCategoryPerformanceItem {
  category: string;
  quantitySold: number;
  paidRevenue: number;
  share: number;
  itemCount: number;
}

export interface PaymentHealthSummary {
  pendingRefundRequestsCount: number;
  pendingRefundRequestsAmount: number;
  processingRefundPaymentsCount: number;
  processingRefundPaymentsAmount: number;
  pendingPaymentsCount: number;
  pendingPaymentsAmount: number;
  failedPaymentsCount: number;
  failedPaymentsAmount: number;
  walletBalance: number | null;
}

export interface PaymentAnalyticsSummaryResponse {
  restaurantId: string;
  currency: 'BDT';
  timezone: 'Asia/Dhaka';
  range: {
    from: string;
    to: string;
    granularity: AnalyticsGranularity;
  };
  comparisonRange: {
    from: string;
    to: string;
  } | null;
  kpis: PaymentAnalyticsKpis;
  comparisonKpis: PaymentAnalyticsKpis | null;
  deltas: PaymentAnalyticsDeltas | null;
  timeSeries: TimeSeriesPoint[];
  methodBreakdown: PaymentMethodBreakdownItem[];
  statusBreakdown: PaymentStatusBreakdownItem[];
  menuPerformance: {
    topItems: MenuPerformanceItem[];
    categories: MenuCategoryPerformanceItem[];
  };
  health: PaymentHealthSummary;
  dataLimitations: string[];
}

export interface PaymentTransactionItemDto {
  id: string;
  createdAt: string;
  transactionId: string | null;
  orderId: string | null;
  addOnOrderId: string | null;
  orderType: OrderTypeFilter;
  paymentMethod: paymentMethod;
  maskedAccount: string | null;
  status: PaymentStatus;
  amount: number;
}

export interface PaymentTransactionsResponse {
  restaurantId: string;
  currency: 'BDT';
  timezone: 'Asia/Dhaka';
  range: {
    from: string;
    to: string;
  };
  items: PaymentTransactionItemDto[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}
