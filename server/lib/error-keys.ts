import "server-only";
import { ZodError } from "zod";
import type { ErrorKey } from "@/lib/form-state";
import { AuthError, type AuthErrorCode } from "@/server/auth/errors";
import { ImageError } from "@/server/images/process";
import { StorageError } from "@/server/storage/storage";
import { UploadError } from "@/server/stores/images";
import { StaffError, type StaffErrorCode } from "@/server/stores/staff";
import { CatalogError, type CatalogErrorCode } from "@/server/catalog/categories";
import { DeliveryError, type DeliveryErrorCode } from "@/server/stores/delivery";
import { StoreRequestError, type StoreRequestErrorCode } from "@/server/stores/requests";
import { SettingsError, type SettingsErrorCode } from "@/server/stores/settings";
import { OrderError, type OrderErrorCode } from "@/server/shop/orders";
import { ManageOrderError, type ManageOrderErrorCode } from "@/server/orders/manage";
import { OfferError, type OfferErrorCode } from "@/server/offers/offers";
import { AdminStoreError, type AdminStoreErrorCode } from "@/server/admin/stores";
import { AccountError, type AccountErrorCode } from "@/server/admin/accounts";
import { ReferenceError as RefError, type ReferenceErrorCode } from "@/server/admin/reference";

export type { ErrorKey };

export const AUTH_ERROR_KEYS: Record<AuthErrorCode, ErrorKey> = {
  identifier_taken: "identifier_taken",
  invalid_identifier: "invalid_identifier",
  weak_password: "weak_password",
  same_password: "same_password",
  invalid_credentials: "invalid_credentials",
  rate_limited: "rate_limited",
  forbidden: "forbidden",
};

export const STORE_REQUEST_ERROR_KEYS: Record<StoreRequestErrorCode, ErrorKey> = {
  slug_taken: "slug_taken",
  slug_invalid: "slug_invalid",
  currency_not_allowed: "currency_not_allowed",
  country_invalid: "country_invalid",
  business_type_invalid: "business_type_invalid",
  already_has_pending: "already_has_pending",
  invalid_transition: "invalid_transition",
  not_owner: "not_owner",
};

export const SETTINGS_ERROR_KEYS: Record<SettingsErrorCode, ErrorKey> = {
  phone_invalid: "phone_invalid",
  link_invalid: "link_invalid",
  image_invalid: "image_invalid",
};

export const DELIVERY_ERROR_KEYS: Record<DeliveryErrorCode, ErrorKey> = {
  fee_invalid: "fee_invalid",
  city_invalid: "city_invalid",
  not_found: "not_found",
};

export const STAFF_ERROR_KEYS: Record<StaffErrorCode, ErrorKey> = {
  limit_reached: "staff_limit_reached",
  already_member: "staff_already_member",
  invalid_identifier: "invalid_identifier",
  cannot_remove_owner: "staff_cannot_remove_owner",
  not_found: "not_found",
};

export const CATALOG_ERROR_KEYS: Record<CatalogErrorCode, ErrorKey> = {
  not_found: "not_found",
  parent_invalid: "category_parent_invalid",
  has_children: "category_has_children",
  price_invalid: "price_invalid",
  compare_at_invalid: "compare_at_invalid",
  category_invalid: "category_invalid",
  type_invalid: "invalid_input",
  attribute_invalid: "attribute_invalid",
  attribute_duplicate: "attribute_duplicate",
  image_invalid: "image_invalid",
  too_many_images: "too_many_images",
  variant_invalid: "variant_invalid",
};

export const ORDER_ERROR_KEYS: Record<OrderErrorCode, ErrorKey> = {
  store_unavailable: "store_unavailable",
  cart_empty: "cart_empty",
  cart_changed: "cart_changed",
  phone_invalid: "phone_invalid",
  delivery_invalid: "delivery_invalid",
  city_invalid: "city_invalid",
  address_required: "address_required",
  rate_limited: "rate_limited",
};

export const MANAGE_ORDER_ERROR_KEYS: Record<ManageOrderErrorCode, ErrorKey> = {
  not_found: "not_found",
  invalid_transition: "order_changed",
  reason_required: "cancel_reason_required",
  order_changed: "order_changed",
};

export const OFFER_ERROR_KEYS: Record<OfferErrorCode, ErrorKey> = {
  not_found: "not_found",
  feature_off: "offers_not_in_plan",
  value_invalid: "offer_value_invalid",
  dates_invalid: "offer_dates_invalid",
  targets_invalid: "offer_targets_invalid",
  image_invalid: "image_invalid",
  overlaps: "offer_overlaps",
};

export const ADMIN_STORE_ERROR_KEYS: Record<AdminStoreErrorCode, ErrorKey> = {
  not_found: "not_found",
  invalid_transition: "invalid_transition",
  reason_required: "reason_required",
  plan_invalid: "invalid_input",
  feature_invalid: "invalid_input",
  date_invalid: "expiry_invalid",
};

export const ACCOUNT_ERROR_KEYS: Record<AccountErrorCode, ErrorKey> = {
  not_found: "not_found",
  cannot_change_self: "account_cannot_change_self",
  cannot_change_admin: "account_cannot_change_admin",
};

export const REFERENCE_ERROR_KEYS: Record<ReferenceErrorCode, ErrorKey> = {
  not_found: "not_found",
  key_taken: "ref_key_taken",
  key_invalid: "ref_key_invalid",
  default_required: "ref_default_required",
  decimals_locked: "ref_decimals_locked",
  phone_invalid: "phone_invalid",
  options_required: "ref_options_required",
};

/**
 * Translatable message key for an expected failure. Unexpected errors are logged and reported as
 * "unknown", so raw codes and stack traces never reach the user.
 */
export function errorKeyFor(error: unknown): ErrorKey {
  if (error instanceof AuthError) return AUTH_ERROR_KEYS[error.code];
  if (error instanceof StoreRequestError) return STORE_REQUEST_ERROR_KEYS[error.code];
  if (error instanceof SettingsError) return SETTINGS_ERROR_KEYS[error.code];
  if (error instanceof DeliveryError) return DELIVERY_ERROR_KEYS[error.code];
  if (error instanceof ImageError) return error.code === "too_large" ? "image_too_large" : error.code === "too_small" ? "image_too_small" : "image_not_image";
  if (error instanceof StorageError) {
    if (error.code === "storage_failed") console.error("image storage failed", error.cause);
    return error.code;
  }
  if (error instanceof UploadError) return "rate_limited";
  if (error instanceof StaffError) return STAFF_ERROR_KEYS[error.code];
  if (error instanceof CatalogError) return CATALOG_ERROR_KEYS[error.code];
  if (error instanceof OrderError) return ORDER_ERROR_KEYS[error.code];
  if (error instanceof ManageOrderError) return MANAGE_ORDER_ERROR_KEYS[error.code];
  if (error instanceof OfferError) return OFFER_ERROR_KEYS[error.code];
  if (error instanceof AdminStoreError) return ADMIN_STORE_ERROR_KEYS[error.code];
  if (error instanceof AccountError) return ACCOUNT_ERROR_KEYS[error.code];
  if (error instanceof RefError) return REFERENCE_ERROR_KEYS[error.code];
  if (error instanceof ZodError) return "invalid_input";
  console.error(error);
  return "unknown";
}
