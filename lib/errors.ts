/**
 * Standardized Error Handling untuk GaungNusa
 */

export type ErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "CONFLICT"
  | "RATE_LIMIT_EXCEEDED"
  | "INTERNAL_ERROR"
  | "BAD_REQUEST"
  | "PIPELINE_ERROR";

export interface ErrorDetail {
  field?: string;
  reason?: string;
  value?: any;
}

export interface ApiErrorResponse {
  error: ErrorCode;
  message: string;
  details?: ErrorDetail | ErrorDetail[];
  traceId?: string;
  timestamp: string;
}

export class ApiError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: ErrorDetail | ErrorDetail[];
  public readonly traceId?: string;

  constructor(
    code: ErrorCode,
    message: string,
    statusCode: number = 500,
    details?: ErrorDetail | ErrorDetail[],
    traceId?: string
  ) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    this.traceId = traceId;
    this.name = "ApiError";
  }

  static unauthorized(message: string = "Authentication required"): ApiError {
    return new ApiError("UNAUTHORIZED", message, 401);
  }

  static forbidden(message: string = "Access denied"): ApiError {
    return new ApiError("FORBIDDEN", message, 403);
  }

  static notFound(resource: string, identifier?: string): ApiError {
    return new ApiError("NOT_FOUND", `${resource}${identifier ? ` '${identifier}'` : ""} not found`, 404);
  }

  static validationError(message: string, details?: ErrorDetail[]): ApiError {
    return new ApiError("VALIDATION_ERROR", message, 400, details);
  }

  static badRequest(message: string, details?: ErrorDetail[]): ApiError {
    return new ApiError("BAD_REQUEST", message, 400, details);
  }

  static internal(message: string = "Internal server error", traceId?: string): ApiError {
    return new ApiError("INTERNAL_ERROR", message, 500, undefined, traceId);
  }

  toJSON(): ApiErrorResponse {
    return {
      error: this.code,
      message: this.message,
      details: this.details,
      traceId: this.traceId,
      timestamp: new Date().toISOString(),
    };
  }
}

export function generateTraceId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 9)}`;
}

export function withErrorHandler(handler: Function) {
  return async (...args: any[]) => {
    try {
      return await handler(...args);
    } catch (error) {
      const traceId = generateTraceId();

      if (error instanceof ApiError) {
        console.error(`[API Error] ${error.code}: ${error.message}`, { traceId });
        return Response.json({ ...error.toJSON(), traceId }, { status: error.statusCode });
      }

      console.error(`[Unexpected Error]`, error);
      return Response.json(
        { error: "INTERNAL_ERROR", message: "An unexpected error occurred", traceId, timestamp: new Date().toISOString() },
        { status: 500 }
      );
    }
  };
}
