import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { randomUUID } from 'crypto';
import { LoggerModule } from 'nestjs-pino';
function redisConnectionOptions() {
  const url = process.env.REDIS_URL;
  if (!url) return { host: 'localhost', port: 6379 };
  const { hostname, port, password, protocol } = new URL(url);
  return {
    host: hostname,
    port: Number(port) || 6379,
    ...(password && { password: decodeURIComponent(password) }),
    ...(protocol === 'rediss:' && { tls: {} }),
  };
}
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ApiKeysModule } from './api-keys/api-keys.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { EventsModule } from './events/events.module.js';
import { BullModule } from '@nestjs/bullmq';
import { DeliveryModule } from './delivery/delivery.module.js';
import { RedisModule } from './redis/redis.module.js';
import { LoggingInterceptor } from './logger/logging.interceptor.js';
import { EndpointsModule } from './endpoints/endpoints.module.js';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? 'info',
        transport:
          process.env.NODE_ENV !== 'production'
            ? { target: 'pino-pretty', options: { singleLine: true } }
            : undefined,
        genReqId: (req, res) => {
          const existing = req.headers['x-request-id'];
          if (typeof existing === 'string') return existing;
          const id = randomUUID();
          res.setHeader('x-request-id', id);
          return id;
        },
        serializers: {
          req: (req) => ({
            id: req.id,
            method: req.method,
            url: req.url,
          }),
          res: (res) => ({ statusCode: res.statusCode }),
        },
        redact: ['req.headers.authorization'],
      },
    }),
    PrismaModule,
    AuthModule,
    ApiKeysModule,
    ProjectsModule,
    EventsModule,
    DeliveryModule,
    RedisModule,
    EndpointsModule,
    BullModule.forRoot({
      connection: redisConnectionOptions(),
    }),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
  ],
})
export class AppModule {}
