"use server";

// Стикеры заказа: справочник «Виды опасности» и настройки печати (язык меток, порядок важности меток маленькой
// клетки). Меняет только администратор. docs/product/задание-стикеры.md
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/server-helpers";

export type StickerActionResult = { ok: boolean; message: string };

const label = z.string().trim().max(24, "Метка — не длиннее 24 знаков").transform((v) => v || null);

const hazardSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Укажите название").max(60, "Название — не длиннее 60 знаков"),
  stickerZh: label,
  stickerEn: label,
  stickerRu: label,
  isDefault: z.boolean(),
  active: z.boolean(),
  sortOrder: z.coerce.number().int().min(0).max(9999),
});

export type HazardInput = z.input<typeof hazardSchema>;

/** Сохранить вид опасности (новый — без id). «По умолчанию» — только у одного вида. */
export async function saveHazardClass(input: HazardInput): Promise<StickerActionResult> {
  await requireAdmin();
  const parsed = hazardSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Проверьте заполнение" };
  const { id, ...data } = parsed.data;
  if (data.isDefault && !data.active) return { ok: false, message: "Вид «по умолчанию» должен действовать" };
  const company = await prisma.company.findFirst({ where: { adminBrand: true }, select: { id: true } });
  await prisma.$transaction(async (tx) => {
    if (data.isDefault) await tx.hazardClass.updateMany({ where: { isDefault: true, ...(id ? { id: { not: id } } : {}) }, data: { isDefault: false } });
    if (id) await tx.hazardClass.update({ where: { id }, data });
    else await tx.hazardClass.create({ data: { ...data, code: `H-${randomBytes(4).toString("hex").toUpperCase()}`, companyId: company?.id ?? null } });
  });
  revalidatePath("/hazard-classes");
  return { ok: true, message: id ? "Сохранено" : "Вид опасности добавлен" };
}

const settingsSchema = z.object({
  language: z.enum(["ZH", "EN", "RU"]),
  smallOrder: z.array(z.string().max(40)).max(40),
});

export type StickerSettingsInput = z.input<typeof settingsSchema>;

/** Язык стикеров и порядок важности меток маленькой клетки. */
export async function saveStickerSettings(input: StickerSettingsInput): Promise<StickerActionResult> {
  const session = await requireAdmin();
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Проверьте настройки" };
  const existing = await prisma.stickerSettings.findFirst({ select: { id: true } });
  const data = { ...parsed.data, updatedBy: session.user.id };
  if (existing) await prisma.stickerSettings.update({ where: { id: existing.id }, data });
  else {
    const company = await prisma.company.findFirst({ where: { adminBrand: true }, select: { id: true } });
    await prisma.stickerSettings.create({ data: { ...data, companyId: company?.id ?? null } });
  }
  revalidatePath("/settings");
  return { ok: true, message: "Настройки печати сохранены" };
}
