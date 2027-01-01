import { INestApplication, RequestMethod } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { AppConfig } from './common/config/env.config';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { createGlobalValidationPipe } from './common/pipes/validation.pipe';

export function configureApp(app: INestApplication): void {
  const configService = app.get<ConfigService<AppConfig, true>>(ConfigService);
  const corsOrigin = configService.get('corsOrigin', { infer: true });
  const trustProxy = configService.get('trustProxy', { infer: true });

  if (trustProxy) {
    const httpInstance = app.getHttpAdapter().getInstance() as {
      set?: (key: string, value: unknown) => void;
    };
    httpInstance.set?.('trust proxy', 1);
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());
  app.enableCors({
    origin: corsOrigin.split(',').map((origin) => origin.trim()),
    credentials: true,
  });

  app.setGlobalPrefix('api/v1', {
    exclude: [{ path: 'health', method: RequestMethod.GET }],
  });

  app.useGlobalPipes(createGlobalValidationPipe());
  app.useGlobalFilters(new GlobalExceptionFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Inventory Management API')
    .setDescription(
      'REST API for small-business inventory, stock movements, purchase orders, sales orders, reports, and audit logs.',
    )
    .setVersion('1.0.0')
    .addCookieAuth('access_token')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);
}
