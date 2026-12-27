"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/server-helpers";
import { resolveProductCatalog } from "@/lib/products";
import { ensureBaseline, recordVersion } from "@/lib/versions";

const schema = z.object({
  customerId: z.string().min(1, "Выберите клиента"),
  recipientId: z.string().optional(),
  // «—» в форме — пустая строка: вид доставки не выбран (раньше такая карточка не сохранялась)
  deliveryType: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["AIR", "SEA", "TRAIN", "TRUCK"]).optional()),
  productNameId: z.string().optional(),
  productNameText: z.string().trim().min(1, "Укажите наименование"),
  trackNumber: z.string().trim().optional(),
  customerComment: z.string().trim().optional(),
  internalComment: z.string().trim().optional(),
  quantity: z.coerce.number().int().min(1),
  unitPriceUsd: z.coerce.number().min(0).optional(),
  actualWeightKg: z.coerce.number().min(0).optional(),
  detailedCheckRequested: z.boolean().optional(),
  keepOriginalPackaging: z.boolean().optional(),
  consolidationRequested: z.boolean().optional(),
  compactPackRequested: z.boolean().optional(),
  standardCheckRequested: z.boolean().optional(),
  reinforcedPackRequested: z.boolean().optional(),
});

export async function updateOrder(id: string, formData: FormData): Promise<void> {
  const session = await requireAdmin();

  const raw = Object.fromEntries(formData) as Record<string, string>;
  const data = schema.parse({
    ...raw,
    detailedCheckRequested: raw.detailedCheckRequested === "on",
    keepOriginalPackaging: raw.keepOriginalPackaging === "on",
    consolidationRequested: raw.consolidationRequested === "on",
    compactPackRequested: raw.compactPackRequested === "on",
    standardCheckRequested: raw.standardCheckRequested === "on",
    reinforcedPackRequested: raw.reinforcedPackRequested === "on",
  });

  const unit = data.unitPriceUsd ?? 0;
  const declaredValueUsd = unit * data.quantity;
  const catalog = await resolveProductCatalog(data.productNameId);
  // Вид опасности — только из справочника; пусто — «по умолчанию».
  const hazard = raw.hazardClassId
    ? await prisma.hazardClass.findFirst({ where: { id: raw.hazardClassId }, select: { id: true } })
    : null;

  await ensureBaseline("order", id);
  await prisma.order.update({
    where: { id },
    data: {
      customerId: data.customerId,
      recipientId: data.recipientId || null,
      deliveryType: data.deliveryType ?? null,
      productNameId: catalog?.id ?? null,
      productNameText: catalog?.nameRu ?? data.productNameText,
      category: catalog?.category ?? null,
      hsCode: catalog?.hsCode ?? null,
      trackNumber: data.trackNumber || null,
      customerComment: data.customerComment || null,
      internalComment: data.internalComment || null,
      quantity: data.quantity,
      unitPriceUsd: data.unitPriceUsd ?? null,
      declaredValueUsd: data.unitPriceUsd ? declaredValueUsd : null,
      // Вес ставит приёмка; в форме его нет — без поля вес не трогаем (раньше сохранение карточки его стирало).
      ...("actualWeightKg" in raw ? { actualWeightKg: data.actualWeightKg ?? null } : {}),
      detailedCheckRequested: !!data.detailedCheckRequested,
      keepOriginalPackaging: !!data.keepOriginalPackaging,
      consolidationRequested: !!data.consolidationRequested,
      compactPackRequested: !!data.compactPackRequested,
      standardCheckRequested: !!data.standardCheckRequested,
      reinforcedPackRequested: !!data.reinforcedPackRequested,
      courierBoxRequested: raw.courierBoxRequested === "on",
      boxPackRequested: raw.boxPackRequested === "on",
      brandBatchRequested: raw.brandBatchRequested === "on",
      isBranded: raw.isBranded === "on",
      hazardClassId: hazard?.id ?? null,
    },
  });
  await recordVersion("order", id, { authorId: session.user.id, comment: "Изменён" });

  revalidatePath("/orders");
  revalidatePath(`/orders/${id}/edit`);
  redirect("/orders");
}

export async function deleteOrder(id: string): Promise<{ error?: string } | void> {
  const session = await requireAdmin();

  const order = await prisma.order.findUnique({
    where: { id },
    select: { parcelId: true },
  });

  if (order?.parcelId) {
    return {
      error: "Нельзя удалить заказ, уже оформленный в посылку. Сначала расформируйте посылку.",
    };
  }

  await ensureBaseline("order", id);
  await prisma.order.update({
    where: { id },
    data: { deletedAt: new Date() },
  });
  await recordVersion("order", id, { authorId: session.user.id, comment: "Помечен на удаление" });

  revalidatePath("/orders");
}
