import type { Metadata } from "next";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import Form from "@/components/form/form";
import HazardClasses from "@/components/stickers/hazard-classes";

export const metadata: Metadata = { title: "Виды опасности" };

// Справочник видов опасности заказа: поле в карточке заказа, клетка «опасность» на стикере (docs/product/задание-стикеры.md).
export default async function HazardClassesPage() {
  const session = await auth();
  const classes = await prisma.hazardClass.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { orders: { where: { deletedAt: null } } } } },
  });
  const rows = classes.map((h) => ({
    id: h.id,
    name: h.name,
    stickerZh: h.stickerZh ?? "",
    stickerEn: h.stickerEn ?? "",
    stickerRu: h.stickerRu ?? "",
    isDefault: h.isDefault,
    active: h.active,
    sortOrder: h.sortOrder,
    orders: h._count.orders,
  }));
  return (
    <Form
      formKey="hazard-classes"
      title="Виды опасности"
      footer={<>Вид «по умолчанию» — у заказов, где вид не выбран. Метка печатается в клетке «опасность» стикера заказа на языке из «Настройки» → «Печать стикеров».</>}
    >
      <HazardClasses rows={rows} isAdmin={session?.user.role === "ADMIN"} />
    </Form>
  );
}
