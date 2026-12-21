import { Module } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { PaymentAnalyticsService } from './payment-analytics.service';
import { AnalyticsController } from './analytics.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from 'src/order/Entity/Order.entity';
import { Resturant } from 'src/resturant/Entity/Resturant.entity';
import { menu } from 'src/menu/Entity/menu.entity';
import { Payment } from 'src/payment/Entity/payment.entity';
import { Wallet } from 'src/wallet/Entity/wallet.entity';
import { WithdrawalRequest } from 'src/wallet/Entity/WithdrawalRequest.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order,
      Resturant,
      menu,
      Payment,
      Wallet,
      WithdrawalRequest,
    ]),
  ],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, PaymentAnalyticsService],
})
export class AnalyticsModule {}
