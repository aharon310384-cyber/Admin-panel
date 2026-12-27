import "server-only";
import type { StickerLanguage } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { orderServiceCodes } from "@/lib/order-services";

// Данные стикеров заказа и трек-номера (docs/product/задание-стикеры.md). Тексты меток — из справочников
// (услуги, виды опасности) на языке из настроек печати; нет текста на этом языке — 中文, English, Русский.

type Labels = { stickerZh: string | null; stickerEn: string | null; stickerRu: string | null };

export function labelOf(rec: Labels | null | undefined, language: StickerLanguage): string {
  if (!rec) return "";
  const byLanguage = { ZH: rec.stickerZh, EN: rec.stickerEn, RU: rec.stickerRu }[language];
  return (byLanguage ?? rec.stickerZh ?? rec.stickerEn ?? rec.stickerRu ?? "").trim();
}

export type StickerSettingsView = { language: StickerLanguage; smallOrder: string[] };

export async function getStickerSettings(): Promise<StickerSettingsView> {
  const s = await prisma.stickerSettings.findFirst();
  const smallOrder = Array.isArray(s?.smallOrder) ? s.smallOrder.filter((c): c is string => typeof c === "string") : [];
  return { language: s?.language ?? "ZH", smallOrder };
}

export type OrderSticker = {
  id: string;
  number: string | null;
  cell: string; // ячейка хранения из раскладки
  trackTail: string; // 4 последние цифры входящего трека
  receivedAt: string; // дд.мм.гг чч:мм — время приёма на склад
  weight: string; // до сотых, с запятой
  quantity: number;
  operation: string; // маленькая клетка: главная операция
  receiver: string; // кто принял (имя сотрудника, обрезается по ширине)
  frame: string; // большая рамка
  hazard: string;
  brand: string;
  bottom: string[]; // нижний ряд
  clientCode: string;
  comment: string; // внутренний комментарий (стикер 80×80)
};

const stickerDate = new Intl.DateTimeFormat("ru-RU", {
  year: "2-digit",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function receivedLabel(date: Date): string {
  const p = Object.fromEntries(stickerDate.formatToParts(date).map((part) => [part.type, part.value]));
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`;
}

/** 4 последние цифры трека; цифр нет — 4 последних знака. */
export function trackTail(track: string | null): string {
  const value = track?.trim() ?? "";
  const digits = value.replace(/\D/g, "");
  return (digits || value).slice(-4);
}

/** Стикеры заказов — в порядке ids. */
export async function orderStickers(ids: string[]): Promise<OrderSticker[]> {
  const [settings, services, defaultHazard, orders] = await Promise.all([
    getStickerSettings(),
    prisma.serviceTariff.findMany({
      where: { stickerPlace: { not: "NONE" } },
      select: { code: true, stickerZh: true, stickerEn: true, stickerRu: true, stickerPlace: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    }),
    prisma.hazardClass.findFirst({ where: { isDefault: true, active: true }, orderBy: { sortOrder: "asc" } }),
    prisma.order.findMany({
      where: { id: { in: ids }, deletedAt: null },
      include: {
        customer: { select: { code: true } },
        hazardClass: true,
        receiving: {
          select: {
            createdAt: true,
            createdBy: { select: { name: true } },
            placement: { select: { cell: { select: { code: true } } } },
          },
        },
      },
    }),
  ]);
  const { language, smallOrder } = settings;
  const place = (p: string) => services.filter((s) => s.stickerPlace === p);
  // Маленькая клетка: одна метка по порядку важности из настроек; услуги клетки, которых нет в порядке, — после.
  const small = place("SMALL").sort((a, b) => {
    const ia = smallOrder.indexOf(a.code);
    const ib = smallOrder.indexOf(b.code);
    return (ia < 0 ? 1e6 + a.sortOrder : ia) - (ib < 0 ? 1e6 + b.sortOrder : ib);
  });
  const brandService = place("BRAND")[0] ?? null;
  const byId = new Map(orders.map((o) => [o.id, o]));

  return ids.flatMap((id) => {
    const o = byId.get(id);
    if (!o) return [];
    const codes = orderServiceCodes(o);
    const labels = (list: typeof services) => list.filter((s) => codes.has(s.code)).map((s) => labelOf(s, language)).filter(Boolean);
    const weight = o.actualWeightKg != null ? (Math.round(Number(o.actualWeightKg) * 100) / 100).toFixed(2).replace(".", ",") : "";
    const branded = o.isBranded || place("BRAND").some((s) => codes.has(s.code));
    return [
      {
        id: o.id,
        number: o.number,
        cell: o.receiving?.placement?.cell.code ?? "",
        trackTail: trackTail(o.trackNumber),
        receivedAt: o.receiving ? receivedLabel(o.receiving.createdAt) : "",
        weight,
        quantity: o.quantity,
        operation: labels(small)[0] ?? "",
        receiver: o.receiving?.createdBy.name ?? "",
        frame: labels(place("FRAME")).join(" "),
        hazard: labelOf(o.hazardClass ?? defaultHazard, language),
        brand: branded ? labelOf(brandService, language) : "",
        bottom: labels(place("BOTTOM")),
        clientCode: o.customer.code ?? "",
        comment: o.internalComment?.replace(/\s+/g, " ").trim() ?? "",
      },
    ];
  });
}

export type TrackSticker = { track: string; numbers: string[] };

/** Стикеры трек-номеров: один на трек отмеченных заказов, в нём — все заказы с этим треком (не удалённые). */
export async function trackStickers(ids: string[]): Promise<{ stickers: TrackSticker[]; withoutTrack: string[] }> {
  const selected = await prisma.order.findMany({
    where: { id: { in: ids }, deletedAt: null },
    select: { id: true, number: true, trackNumber: true },
  });
  const byId = new Map(selected.map((o) => [o.id, o]));
  const tracks: string[] = [];
  const withoutTrack: string[] = [];
  for (const id of ids) {
    const o = byId.get(id);
    if (!o) continue;
    const track = o.trackNumber?.trim();
    if (!track) withoutTrack.push(o.number ?? "без номера");
    else if (!tracks.some((t) => t.toUpperCase() === track.toUpperCase())) tracks.push(track);
  }
  const stickers = await Promise.all(
    tracks.map(async (track) => {
      const orders = await prisma.order.findMany({
        where: { deletedAt: null, trackNumber: { equals: track, mode: "insensitive" } },
        select: { number: true },
        orderBy: [{ createdAt: "asc" }, { number: "asc" }],
      });
      return { track, numbers: orders.map((o) => o.number ?? "—") };
    }),
  );
  return { stickers, withoutTrack };
}
