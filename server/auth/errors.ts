import "server-only";

export type AuthErrorCode =
  | "identifier_taken"
  | "invalid_identifier"
  | "weak_password"
  | "same_password"
  | "invalid_credentials"
  | "rate_limited"
  | "forbidden";

/** Expected authentication failure. `code` is safe to map to a user-facing message. */
export class AuthError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode) {
    super(code);
    this.name = "AuthError";
    this.code = code;
  }
}
