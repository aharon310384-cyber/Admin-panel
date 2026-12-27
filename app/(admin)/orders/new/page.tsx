import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { deliveryTypesByCountry, serviceHints } from "@/lib/tariffs";
import { catalogItemOptions } from "@/lib/products";
import OrderBulkImport, { type BulkInitial } from "@/components/orders/order-bulk-import";
import Form from "@/components/form/form";

export const metadata: Metadata = { title: "Новый заказ" };

const DELIVERY = ["AIR", "SEA", "TRAIN", "TRUCK"] as const;

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ from?: string; copy?: string }> }) {
  // «+ Товар в этот трек» из карточки заказа (from): клиент, получатель, вид доставки и трек — как у того заказа.
  // «Скопировать» (copy): ещё и товар, количество, цена, ссылка, фото, услуги, вид опасности, «Брендовый»,
  // комментарии. Номер, дата, статус — новые; вес, приём, раскладка, задача, посылка, история не копируются.
  const { from, copy } = await searchParams;
  const sourceId = copy ?? from;
  const source = sourceId ? await prisma.order.findFirst({ where: { id: sourceId, deletedAt: null } }) : null;
  const initial: BulkInitial | undefined = source
    ? {
        customerId: source.customerId,
        recipientId: source.recipientId ?? undefined,
        deliveryType: DELIVERY.find((d) => d === source.deliveryType),
        trackNumber: source.trackNumber ?? undefined,
        ...(copy
          ? {
              copiedFrom: source.number ?? "без номера",
              row: {
                productNameText: source.productNameText ?? "",
                quantity: source.quantity,
                unitPriceUsd: source.unitPriceUsd != null ? Number(source.unitPriceUsd) : null,
                unitPriceCny: source.unitPriceCny != null ? Number(source.unitPriceCny) : null,
                trackNumber: source.trackNumber,
                customerComment: source.customerComment,
                internalComment: source.internalComment,
                productUrl: source.productUrl,
                imageUrl: source.imageUrl,
                detailedCheckRequested: source.detailedCheckRequested,
                keepOriginalPackaging: source.keepOriginalPackaging,
                consolidationRequested: source.consolidationRequested,
                compactPackRequested: source.compactPackRequested,
                standardCheckRequested: source.standardCheckRequested,
                reinforcedPackRequested: source.reinforcedPackRequested,
                courierBoxRequested: source.courierBoxRequested,
                boxPackRequested: source.boxPackRequested,
                brandBatchRequested: source.brandBatchRequested,
                hazardClassId: source.hazardClassId,
                isBranded: source.isBranded,
              },
            }
          : {}),
      }
    : undefined;

  const [customers, recipients, productNames, countries, deliveryTypes, hints] = await Promise.all([
    prisma.customer.findMany({
      where: { deletedAt: null },
      select: { id: true, code: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.recipient.findMany({
      where: { deletedAt: null },
      select: { id: true, customerId: true, name: true, country: true, countryCode: true },
      orderBy: { name: "asc" },
    }),
    catalogItemOptions(),
    prisma.country.findMany({
      select: { code: true, nameRu: true },
      orderBy: { nameRu: "asc" },
    }),
    deliveryTypesByCountry(),
    serviceHints(),
  ]);
  const hazardClasses = await prisma.hazardClass.findMany({
    where: { active: true },
    select: { id: true, name: true, isDefault: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  return (
    <Form
      formKey="orders-new"
      title="Новый заказ"
      footer={<>Один заказ = один товар + один входящий трек-номер. Несколько товаров в одной коробке — «+ Ещё товар в этот трек»: заказы с одним треком.</>}
    >
      <OrderBulkImport customers={customers} recipients={recipients} productNames={productNames} countries={countries} deliveryTypesByCountry={deliveryTypes} serviceHints={hints} hazardClasses={hazardClasses} initial={initial} />
    </Form>
  );
}
