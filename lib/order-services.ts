// Услуги заказа: код услуги справочника (ServiceTariff.code) ↔ флажок заказа. Названия и метки — в справочнике.
import type { Order } from "@prisma/client";

export type OrderServiceField =
  | "detailedCheckRequested"
  | "standardCheckRequested"
  | "consolidationRequested"
  | "compactPackRequested"
  | "reinforcedPackRequested"
  | "keepOriginalPackaging"
  | "courierBoxRequested"
  | "boxPackRequested"
  | "brandBatchRequested";

export const ORDER_SERVICE_FIELDS: { code: string; field: OrderServiceField }[] = [
  { code: "DETAILED_CHECK", field: "detailedCheckRequested" },
  { code: "STANDARD_CHECK", field: "standardCheckRequested" },
  { code: "CONSOLIDATION", field: "consolidationRequested" },
  { code: "COMPACT_PACK", field: "compactPackRequested" },
  { code: "REINFORCED_PACK", field: "reinforcedPackRequested" },
  { code: "KEEP_ORIGINAL_PACK", field: "keepOriginalPackaging" },
  { code: "COURIER_BOX", field: "courierBoxRequested" },
  { code: "BOX_PACK", field: "boxPackRequested" },
  { code: "BRAND_BATCH", field: "brandBatchRequested" },
];

/** Коды услуг, отмеченных у заказа. */
export function orderServiceCodes(order: Pick<Order, OrderServiceField>): Set<string> {
  return new Set(ORDER_SERVICE_FIELDS.filter((s) => order[s.field]).map((s) => s.code));
}
