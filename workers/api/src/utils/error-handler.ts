import { jsonResponse } from './http';

export class AppError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 500,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 400, 'VALIDATION_ERROR');
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND');
    this.name = 'NotFoundError';
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(message, 401, 'UNAUTHORIZED');
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(message, 403, 'FORBIDDEN');
    this.name = 'ForbiddenError';
  }
}

export class ConfigurationError extends AppError {
  constructor(message: string) {
    super(message, 500, 'CONFIGURATION_ERROR');
    this.name = 'ConfigurationError';
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests') {
    super(message, 429, 'RATE_LIMIT');
    this.name = 'RateLimitError';
  }
}

export class ProjectCountLimitError extends AppError {
  readonly upgradeRequired = true;
  constructor(public readonly limit: number) {
    super(`The free plan allows up to ${limit} apps (including drafts). Delete an old app to free a slot, or request paid expansion. You can still update existing apps.`, 403, 'PROJECT_COUNT_LIMIT');
  }
}

export function handleError(error: unknown): Response {
  if (error instanceof Error && error.message.includes('D1_ERROR') &&
      error.message.includes('free tier daily')) {
    const reset = new Date();
    reset.setUTCHours(24, 0, 0, 0);
    const response = jsonResponse({
      error: 'The database daily quota is exhausted. Please retry after the reset.',
      code: 'DATABASE_QUOTA_EXCEEDED',
      retryAt: reset.toISOString(),
    }, 503);
    response.headers.set('Retry-After', String(Math.max(1, Math.ceil((reset.getTime() - Date.now()) / 1000))));
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
  if (error instanceof AppError) {
    console.error(`[${error.name}] ${error.message}`, {
      statusCode: error.statusCode,
      code: error.code,
    });
    return jsonResponse(
      {
        error: error.message,
        code: error.code,
        ...(error instanceof ProjectCountLimitError ? { limit: error.limit, upgradeRequired: error.upgradeRequired } : {}),
      },
      error.statusCode,
    );
  }

  if (error instanceof Error) {
    console.error('Unexpected error:', error);
    return jsonResponse(
      {
        error: 'Internal Server Error',
        code: 'INTERNAL_ERROR',
        // Expose message/stack for easier debugging during early-stage
        // development. If needed later, we can gate this behind an env flag.
        message: error.message,
        stack: error.stack,
      },
      500,
    );
  }

  console.error('Unknown error:', error);
  return jsonResponse(
    {
      error: 'Internal Server Error',
      code: 'UNKNOWN_ERROR',
    },
    500,
  );
}

export function tryCatch<T>(
  fn: () => Promise<T>,
  errorHandler?: (error: unknown) => Response,
): Promise<T | Response> {
  return fn().catch((error) => {
    if (errorHandler) {
      return errorHandler(error);
    }
    return handleError(error);
  });
}
