import 'tsconfig-paths/register';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AllExceptionFilter } from './common/filter/http-exception.filter';
import { ProductionFileLogger } from './common/logging/file-error-logger';
import { isProductionEnv } from './common/utils/error-sanitizer.util';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    ...(isProductionEnv() ? { logger: new ProductionFileLogger() } : {}),
  });
  app.useGlobalPipes(new ValidationPipe({
    whitelist:true,
    forbidNonWhitelisted:true,
    transform:true
  }));
  app.useGlobalFilters(new AllExceptionFilter());

  const config = new DocumentBuilder()
    .setTitle('DineSpace API')
    .setDescription('DineSpace Api')
    .setVersion('1.1')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'bearerAuth'
    )
    .build();


  const allowedOrigins = (
    process.env.ALLOWED_ORIGINS ||
    'http://localhost:3000,https://dinespace.mu-bin.dev'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
  });

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('Api', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });

  await app.listen(process.env.PORT ?? 3001);
}
bootstrap();
