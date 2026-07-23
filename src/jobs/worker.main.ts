import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from '../app.module';

/**
 * Optional standalone worker entrypoint for scaling BullMQ processors separately
 * from the HTTP API. `docker-compose.yml` runs both in the single `api` process
 * (AppModule already imports JobsModule) — use this only if you split deployments.
 */
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  Logger.log('Worker process started — processing BullMQ jobs.', 'Worker');
  await app.init();
}

bootstrap();
