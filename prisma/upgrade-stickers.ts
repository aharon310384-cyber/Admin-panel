// Стикеры заказа (решения владельца 2026-12-23, docs/product/задание-стикеры.md): начальные метки услуг на трёх языках,
// услуги, которых не было («Оставить курьерскую коробку», «Упаковка коробка», «Партия Бренд» — цена по запросу,
// на странице тарифов не показываются), справочник «Виды опасности» и настройки печати (язык 中文, порядок меток
// маленькой клетки). Тексты — только здесь, как начальные значения: дальше их правит владелец в справочниках.
// Уже заполненное не трогает. Запускается при деплое (npm run db:upgrade) и вручную: npm run db:upgrade:stickers.
import { PrismaClient, type StickerPlace } from "@prisma/client";

const prisma = new PrismaClient();

const NEW_SERVICES = [
  { code: "COURIER_BOX", name: "Оставить курьерскую коробку", sortOrder: 36 },
  { code: "BOX_PACK", name: "Упаковка коробка", sortOrder: 37 },
  { code: "BRAND_BATCH", name: "Партия Бренд", sortOrder: 38 },
];

const LABELS: { code: string; zh: string; en: string; ru: string; place: StickerPlace }[] = [
  { code: "BOX_PACK", zh: "要盒子", en: "BOX", ru: "КОРОБКА", place: "FRAME" },
  { code: "COURIER_BOX", zh: "快递箱", en: "COURIER BOX", ru: "КУР. КОРОБКА", place: "BOTTOM" },
  { code: "REINFORCED_PACK", zh: "气泡膜", en: "BUBBLE", ru: "ПУЗЫРЬ", place: "BOTTOM" },
  { code: "COMPACT_PACK", zh: "压缩", en: "COMPACT", ru: "КОМПАКТ", place: "BOTTOM" },
  { code: "KEEP_ORIGINAL_PACK", zh: "原包装", en: "ORIG. PACK", ru: "ФИРМ. УПАК.", place: "BOTTOM" },
  { code: "DETAILED_CHECK", zh: "拍照", en: "PHOTO", ru: "ФОТО", place: "SMALL" },
  { code: "STANDARD_CHECK", zh: "检查", en: "CHECK", ru: "ПРОВЕРКА", place: "SMALL" },
  { code: "CONSOLIDATION", zh: "整合", en: "CONSOL", ru: "КОНСОЛ", place: "SMALL" },
  { code: "BRAND_BATCH", zh: "B", en: "B", ru: "Б", place: "BRAND" },
];

const HAZARDS = [
  { code: "NORMAL", name: "Обычный", zh: "-", en: "-", ru: "-", isDefault: true, sortOrder: 10 },
  { code: "BATTERY", name: "Battery contain", zh: "电", en: "T", ru: "Т", isDefault: false, sortOrder: 20 },
  { code: "SENSITIVE", name: "Чувствительный", zh: "敏", en: "Y", ru: "Ч", isDefault: false, sortOrder: 30 },
];

const SMALL_ORDER = ["DETAILED_CHECK", "STANDARD_CHECK", "CONSOLIDATION"];

async function main() {
  const company = await prisma.company.findFirst({ where: { adminBrand: true }, select: { id: true } });
  const companyId = company?.id ?? null;

  let servicesCreated = 0;
  for (const s of NEW_SERVICES) {
    if (await prisma.serviceTariff.findUnique({ where: { code: s.code }, select: { code: true } })) continue;
    await prisma.serviceTariff.create({
      data: { ...s, companyId, pricingType: "REQUEST", inPriceList: false, active: true },
    });
    servicesCreated += 1;
  }

  // Метки — только у услуг, где их ещё нет совсем (ни текста, ни места печати).
  let labelsSet = 0;
  for (const l of LABELS) {
    const updated = await prisma.serviceTariff.updateMany({
      where: { code: l.code, stickerZh: null, stickerEn: null, stickerRu: null, stickerPlace: "NONE" },
      data: { stickerZh: l.zh, stickerEn: l.en, stickerRu: l.ru, stickerPlace: l.place },
    });
    labelsSet += updated.count;
  }

  let hazardsCreated = 0;
  if ((await prisma.hazardClass.count()) === 0) {
    for (const h of HAZARDS) {
      await prisma.hazardClass.create({
        data: { code: h.code, name: h.name, stickerZh: h.zh, stickerEn: h.en, stickerRu: h.ru, isDefault: h.isDefault, sortOrder: h.sortOrder, companyId },
      });
      hazardsCreated += 1;
    }
  }

  let settingsCreated = false;
  if ((await prisma.stickerSettings.count()) === 0) {
    await prisma.stickerSettings.create({ data: { companyId, language: "ZH", smallOrder: SMALL_ORDER } });
    settingsCreated = true;
  }

  if (servicesCreated || labelsSet || hazardsCreated || settingsCreated) {
    console.log(
      `Стикеры: услуг добавлено ${servicesCreated}, меток проставлено ${labelsSet}, видов опасности ${hazardsCreated}, настройки печати ${settingsCreated ? "созданы" : "уже были"}`,
    );
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
