import { readEnvironment } from '@helpers/environment';
import { CommonLogger } from '@kominal/common-nestjs/helpers/logger';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

const logger = new CommonLogger();

function fail(message: string, error: unknown): void {
  logger.error(message, error, 'Process');
  process.exit(1);
}

// A failing source is caught where it runs and ends up in the report mail. Whatever arrives here is a bug or a broken
// runtime; exiting lets the container restart instead of carrying on in an unknown state.
process.on('uncaughtException', (error) => fail('Uncaught exception, exiting', error));
process.on('unhandledRejection', (reason) => fail('Unhandled rejection, exiting', reason));

async function bootstrap(): Promise<void> {
  // Report every configuration problem at once, before anything connects anywhere.
  readEnvironment();

  // Bagpack is a job without an HTTP interface: an application context is enough.
  const app = await NestFactory.createApplicationContext(AppModule, { logger });
  app.enableShutdownHooks();
}

bootstrap().catch((error: unknown) => fail('Bagpack could not start', error));
