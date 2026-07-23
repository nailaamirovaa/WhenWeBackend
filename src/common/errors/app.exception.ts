import { HttpException, HttpStatus } from '@nestjs/common';

export interface AppErrorBody {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

/**
 * Base exception producing the spec's error envelope:
 * { "error": { "code": "SNAKE_CODE", "message": "...", "details": {...} } }
 */
export class AppException extends HttpException {
  constructor(
    status: HttpStatus,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super({ code, message, details }, status);
  }
}

export class RequiresProException extends AppException {
  constructor(paywallTrigger: string, message = 'This feature requires WhenWe Pro.') {
    super(HttpStatus.FORBIDDEN, 'requires_pro', message, { paywall_trigger: paywallTrigger });
  }
}

export class ValidationException extends AppException {
  constructor(message: string, details?: Record<string, unknown>) {
    super(HttpStatus.UNPROCESSABLE_ENTITY, 'validation_error', message, details);
  }
}

export class NotFoundException extends AppException {
  constructor(entity: string) {
    super(HttpStatus.NOT_FOUND, 'not_found', `${entity} not found.`);
  }
}

export class ForbiddenException extends AppException {
  constructor(message = 'You do not have access to this resource.') {
    super(HttpStatus.FORBIDDEN, 'forbidden', message);
  }
}

export class UnauthorizedException extends AppException {
  constructor(message = 'Authentication required.') {
    super(HttpStatus.UNAUTHORIZED, 'unauthorized', message);
  }
}

export class ConflictException extends AppException {
  constructor(code: string, message: string) {
    super(HttpStatus.CONFLICT, code, message);
  }
}

export class TooManyRequestsException extends AppException {
  constructor(message = 'Too many requests, please try again later.') {
    super(HttpStatus.TOO_MANY_REQUESTS, 'rate_limited', message);
  }
}
