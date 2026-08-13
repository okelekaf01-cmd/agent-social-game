import type { ErrorCode } from "@fieldtrip/protocol";

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly httpStatus: number;

  public constructor(code: ErrorCode, reason: string, httpStatus = 400) {
    super(reason);
    this.name = "AppError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}
