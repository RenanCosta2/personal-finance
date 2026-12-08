export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'REGISTRATION_DISABLED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    details: unknown[];
  };
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details: unknown[];

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    details: unknown[] = [],
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function buildErrorEnvelope(
  code: ErrorCode,
  message: string,
  details: unknown[] = [],
): ErrorEnvelope {
  return {
    error: {
      code,
      message,
      details,
    },
  };
}

export function validationError(
  message: string,
  details: unknown[] = [],
): AppError {
  return new AppError(400, 'VALIDATION_ERROR', message, details);
}

export function unauthorized(message = 'Não autorizado.'): AppError {
  return new AppError(401, 'UNAUTHORIZED', message);
}

export function forbidden(message = 'Acesso negado.'): AppError {
  return new AppError(403, 'FORBIDDEN', message);
}

export function notFound(message = 'Recurso não encontrado.'): AppError {
  return new AppError(404, 'NOT_FOUND', message);
}

export function conflict(message: string, details: unknown[] = []): AppError {
  return new AppError(409, 'CONFLICT', message, details);
}
