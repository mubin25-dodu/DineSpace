import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserModule } from './user/user.module';
import { ResturantModule } from './resturant/resturant.module';
import { MailModule } from './mail/mail.module';
import { VerificationRequestModule } from './verification-request/verification-request.module';
import { FilesModule } from './files/files.module';
import { MenuModule } from './menu/menu.module';
import { TablesModule } from './tables/tables.module';
import { OrderModule } from './order/order.module';
import { PaymentModule } from './payment/payment.module';
import { WebsockModule } from './websock/websock.module';
import { WalletModule } from './wallet/wallet.module';
import { ServeStaticModule } from "@nestjs/serve-static";
import { join } from "path";
import { AnalyticsModule } from './analytics/analytics.module';
import { ThrottlerModule } from '@nestjs/throttler';
import { ApiResponseInterceptor } from './common/interceptors/api-response.interceptor';
import { HttpLoggingInterceptor } from './common/interceptors/http-logging.interceptor';
import { createPostgresConnectionOptions } from './database/database.config';

@Module({
  imports: [ServeStaticModule.forRoot({
            rootPath: join(process.cwd(), "uploads"),
            serveRoot: "/uploads",
  }),ConfigModule.forRoot({
    isGlobal:true,
    expandVariables:true,
    envFilePath:'.env'
  }),AuthModule, WebsockModule, TypeOrmModule.forRoot({
    ...createPostgresConnectionOptions(),
    autoLoadEntities:true,
    synchronize:false,
    migrationsRun:false,
  }),
  ThrottlerModule.forRoot({
    throttlers:[{
      ttl: 1000,
      limit: 10,
    }]
  }) 
  , UserModule, ResturantModule, MailModule, VerificationRequestModule, FilesModule, MenuModule, TablesModule, OrderModule, PaymentModule, WalletModule, AnalyticsModule],
  
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_INTERCEPTOR,
      useClass: HttpLoggingInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ApiResponseInterceptor,
    },
  ],
})
export class AppModule {}