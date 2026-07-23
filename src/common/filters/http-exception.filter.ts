import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AppErrorBody } from '../errors/app.exception';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const requestId = (request.headers['x-request-id'] as string) ?? undefined;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: AppErrorBody = { code: 'internal_error', message: 'Something went wrong.' };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'object' && res !== null && 'code' in res) {
        body = res as AppErrorBody;
      } else if (typeof res === 'object' && res !== null && 'message' in res) {
        // Nest's built-in validation pipe throws { message: string[] | string, error, statusCode }
        const message = Array.isArray((res as any).message)
          ? (res as any).message.join('; ')
          : (res as any).message;
        body = {
          code:
            status === HttpStatus.UNPROCESSABLE_ENTITY || status === HttpStatus.BAD_REQUEST
              ? 'validation_error'
              : 'http_error',
          message,
        };
      } else {
        body = { code: 'http_error', message: exception.message };
      }
    } else if (exception instanceof Error) {
      this.logger.error(exception.message, exception.stack, requestId);
    }

    response.status(status).json({ error: body, request_id: requestId });
  }
}
