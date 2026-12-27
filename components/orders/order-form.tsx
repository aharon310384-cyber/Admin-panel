"use client";

import { useMemo, useState } from "react";
import { createOrder } from "@/actions/order-create";
import { serviceName, type ServiceHints } from "@/lib/tariff-format";

type CustomerOpt = { id: string; code: string | null; name: string };
type RecipientOpt = { id: string; customerId: string; name: string };
type ProductNameOpt = { id: string; code: string; nameRu: string; category: string | null; hsCode: string | null };
type DeliveryMethodOpt = { code: string; nameRu: string };

export type OrderInitial = {
  customerId: string;
  recipientId: string | null;
  deliveryType: string | null;
  productNameText: string;
  trackNumber: string | null;
  customerComment: string | null;
  internalComment: string | null;
  quantity: number;
  unitPriceUsd: number | null;
  actualWeightKg: number | null;
  detailedCheckRequested: boolean;
  keepOriginalPackaging: boolean;
  consolidationRequested: boolean;
  compactPackRequested: boolean;
  standardCheckRequested: boolean;
  reinforcedPackRequested: boolean;
  courierBoxRequested: boolean;
  boxPackRequested: boolean;
  brandBatchRequested: boolean;
  hazardClassId: string | null;
  isBranded: boolean;
};

type HazardOpt = { id: string; name: string; isDefault: boolean };

export default function OrderForm({
  customers,
  recipients,
  productNames = [],
  deliveryMethods = [],
  serviceHints = {},
  hazardClasses = [],
  action = createOrder,
  initial,
  submitLabel = "Создать заказ",
}: {
  customers: CustomerOpt[];
  recipients: RecipientOpt[];
  productNames?: ProductNameOpt[];
  deliveryMethods?: DeliveryMethodOpt[];
  serviceHints?: ServiceHints; // названия и цены услуг из «Логистика → Тарифы»
  hazardClasses?: HazardOpt[]; // «Справочники» → «Виды опасности»
  action?: (formData: FormData) => Promise<void>;
  initial?: OrderInitial;
  submitLabel?: string;
}) {
  const [customerId, setCustomerId] = useState(initial?.customerId ?? "");
  const [qty, setQty] = useState(initial ? String(initial.quantity) : "1");
  const [price, setPrice] = useState(
    initial?.unitPriceUsd != null ? String(initial.unitPriceUsd) : ""
  );
  const [productText, setProductText] = useState(initial?.productNameText ?? "");

  const customerRecipients = useMemo(
    () => recipients.filter((r) => r.customerId === customerId),
    [recipients, customerId]
  );
  const declared = (Number(qty) || 0) * (Number(price) || 0);

  // Связь со справочником: точное совпадение по наименованию RU
  const matched = useMemo(() => {
    const t = productText.trim().toLowerCase();
    return t ? productNames.find((p) => p.nameRu.toLowerCase() === t) ?? null : null;
  }, [productNames, productText]);

  return (
    <form action={action} className="of">
      {/* Секция 1 — Маршрут */}
      <fieldset className="of-sec">
        <legend className="of-sec-title">Клиент и маршрут</legend>
        <div className="of-grid">
          <label className="of-field">
            <span className="of-label">Клиент <i>*</i></span>
            <select name="customerId" required value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="of-input">
              <option value="">— выберите —</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ""}{c.name}</option>
              ))}
            </select>
          </label>

          <label className="of-field">
            <span className="of-label">Получатель</span>
            <select name="recipientId" className="of-input" disabled={!customerId} defaultValue={initial?.recipientId ?? ""}>
              <option value="">— не выбран —</option>
              {customerRecipients.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </label>

          <label className="of-field of-field--wide">
            <span className="of-label">Вид доставки</span>
            <select name="deliveryType" className="of-input" defaultValue={initial?.deliveryType ?? ""}>
              <option value="">—</option>
              {deliveryMethods.map((m) => (
                <option key={m.code} value={m.code}>{m.nameRu}</option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>

      {/* Секция 2 — Товар */}
      <fieldset className="of-sec">
        <legend className="of-sec-title">Товар</legend>
        <div className="of-grid">
          <label className="of-field of-field--wide">
            <span className="of-label">Наименование <i>*</i></span>
            <input
              name="productNameText"
              required
              className="of-input"
              placeholder="Начните вводить — выбор из справочника"
              list="pn-list"
              value={productText}
              onChange={(e) => setProductText(e.target.value)}
              autoComplete="off"
            />
            <input type="hidden" name="productNameId" value={matched?.id ?? ""} />
            <datalist id="pn-list">
              {productNames.map((p) => (
                <option key={p.id} value={p.nameRu}>
                  {p.code}{p.hsCode ? ` · HS ${p.hsCode}` : ""}
                </option>
              ))}
            </datalist>
            {matched ? (
              matched.hsCode?.trim() ? (
                <span className="of-hint of-hint--ok">
                  Из справочника · {matched.category ?? "без группы"} · HS {matched.hsCode}
                </span>
              ) : (
                <span className="of-hint of-hint--warn">
                  Из справочника, но HS-код не указан — заполните в справочнике для пошлины ЕС
                </span>
              )
            ) : productText.trim() ? (
              <span className="of-hint of-hint--muted">Свободный ввод (нет в справочнике, без HS-кода)</span>
            ) : null}
          </label>

          <label className="of-field of-field--wide">
            <span className="of-label">Входящий трек-номер</span>
            <input name="trackNumber" className="of-input of-input--mono" placeholder="SF…" defaultValue={initial?.trackNumber ?? ""} />
          </label>

          <label className="of-field of-field--wide">
            <span className="of-label">Комментарии клиента</span>
            <textarea
              name="customerComment"
              className="of-input of-textarea"
              rows={3}
              placeholder="Пожелания и примечания клиента (напр. № заказа #3661, «упаковать аккуратно»). Клиент видит его в кабинете"
              defaultValue={initial?.customerComment ?? ""}
            />
          </label>

          <label className="of-field of-field--wide">
            <span className="of-label">Внутренний комментарий</span>
            <textarea
              name="internalComment"
              className="of-input of-textarea"
              rows={2}
              placeholder="Для сотрудников, клиент не видит"
              defaultValue={initial?.internalComment ?? ""}
            />
          </label>
        </div>
      </fieldset>

      {/* Секция 3 — Количество, стоимость */}
      <fieldset className="of-sec">
        <legend className="of-sec-title">Количество и стоимость</legend>
        <div className="of-grid">
          <label className="of-field">
            <span className="of-label">Количество <i>*</i></span>
            <input name="quantity" type="number" min="1" required value={qty} onChange={(e) => setQty(e.target.value)} className="of-input" />
          </label>

          <label className="of-field">
            <span className="of-label">Цена за ед., $</span>
            <input name="unitPriceUsd" type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className="of-input" placeholder="0.00" />
          </label>
        </div>

        <div className="of-declared">
          <span className="of-declared-label">Объявленная стоимость</span>
          <span className="of-declared-val">{declared ? `$${declared.toFixed(2)}` : "—"}</span>
          <span className="of-declared-hint">авто = цена × количество</span>
        </div>
      </fieldset>

      {/* Секция 4 — Услуги */}
      <fieldset className="of-sec">
        <legend className="of-sec-title">Доп. услуги</legend>
        <div className="of-checks">
          <label className="of-check">
            <input name="keepOriginalPackaging" type="checkbox" defaultChecked={initial?.keepOriginalPackaging ?? true} />
            <span>{serviceName(serviceHints, "KEEP_ORIGINAL_PACK", "Оставить оригинальную упаковку")}</span>
          </label>
          <label className="of-check">
            <input name="detailedCheckRequested" type="checkbox" defaultChecked={initial?.detailedCheckRequested ?? false} />
            <span>{serviceName(serviceHints, "DETAILED_CHECK", "Детальная проверка и фотоотчёт")} {serviceHints.DETAILED_CHECK && <em className="of-check-hint">{serviceHints.DETAILED_CHECK.price}</em>}</span>
          </label>
          <label className="of-check">
            <input name="consolidationRequested" type="checkbox" defaultChecked={initial?.consolidationRequested ?? false} />
            <span>{serviceName(serviceHints, "CONSOLIDATION", "Консолидация")} {serviceHints.CONSOLIDATION && <em className="of-check-hint">{serviceHints.CONSOLIDATION.price}</em>}</span>
          </label>
          <label className="of-check">
            <input name="compactPackRequested" type="checkbox" defaultChecked={initial?.compactPackRequested ?? false} />
            <span>{serviceName(serviceHints, "COMPACT_PACK", "Компактная упаковка")} {serviceHints.COMPACT_PACK && <em className="of-check-hint">{serviceHints.COMPACT_PACK.price}</em>}</span>
          </label>
          <label className="of-check">
            <input name="standardCheckRequested" type="checkbox" defaultChecked={initial?.standardCheckRequested ?? false} />
            <span>{serviceName(serviceHints, "STANDARD_CHECK", "Стандартная проверка на соответствие")} {serviceHints.STANDARD_CHECK && <em className="of-check-hint">{serviceHints.STANDARD_CHECK.price}</em>}</span>
          </label>
          <label className="of-check">
            <input name="reinforcedPackRequested" type="checkbox" defaultChecked={initial?.reinforcedPackRequested ?? false} />
            <span>{serviceName(serviceHints, "REINFORCED_PACK", "Усиленная упаковка")} <em className="of-check-hint">сумма по факту</em></span>
          </label>
          <label className="of-check">
            <input name="courierBoxRequested" type="checkbox" defaultChecked={initial?.courierBoxRequested ?? false} />
            <span>{serviceName(serviceHints, "COURIER_BOX", "Оставить курьерскую коробку")} {serviceHints.COURIER_BOX && <em className="of-check-hint">{serviceHints.COURIER_BOX.price}</em>}</span>
          </label>
          <label className="of-check">
            <input name="boxPackRequested" type="checkbox" defaultChecked={initial?.boxPackRequested ?? false} />
            <span>{serviceName(serviceHints, "BOX_PACK", "Упаковка коробка")} {serviceHints.BOX_PACK && <em className="of-check-hint">{serviceHints.BOX_PACK.price}</em>}</span>
          </label>
          <label className="of-check">
            <input name="brandBatchRequested" type="checkbox" defaultChecked={initial?.brandBatchRequested ?? false} />
            <span>{serviceName(serviceHints, "BRAND_BATCH", "Партия Бренд")} {serviceHints.BRAND_BATCH && <em className="of-check-hint">{serviceHints.BRAND_BATCH.price}</em>}</span>
          </label>
        </div>
        <p className="of-svc-note">Услуги действуют на всю посылку — при оформлении объединяются по всем заказам в ней. «Оставить курьерскую коробку», «Упаковка коробка» и «Партия Бренд» — для склада и стикера, в квитанцию пока не входят.</p>
      </fieldset>

      {/* Секция 5 — Для склада и стикера */}
      <fieldset className="of-sec">
        <legend className="of-sec-title">Для склада</legend>
        <div className="of-grid">
          <label className="of-field">
            <span className="of-label">Вид опасности</span>
            <select name="hazardClassId" className="of-input" defaultValue={initial?.hazardClassId ?? ""}>
              <option value="">{hazardClasses.find((h) => h.isDefault)?.name ?? "—"}</option>
              {hazardClasses.filter((h) => !h.isDefault).map((h) => (
                <option key={h.id} value={h.id}>{h.name}</option>
              ))}
            </select>
          </label>
          <label className="of-check of-check--field">
            <input name="isBranded" type="checkbox" defaultChecked={initial?.isBranded ?? false} />
            <span>Брендовый</span>
          </label>
        </div>
      </fieldset>

      <div className="of-actions">
        <button type="submit" className="of-submit">{submitLabel}</button>
      </div>

      <style>{`
        .of { display: flex; flex-direction: column; gap: 16px; }
        .of-sec { border: 1px solid var(--color-border); border-radius: var(--radius-md); padding: 16px; margin: 0; background: color-mix(in oklch, var(--color-muted-bg) 35%, var(--color-surface)); }
        .of-sec-title { padding: 0 8px; margin-left: -4px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--color-accent); }
        .of-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; }
        .of-field { display: flex; flex-direction: column; gap: 5px; }
        .of-field--wide { grid-column: 1 / -1; }
        .of-label { font-size: 12px; font-weight: 600; color: var(--color-muted); }
        .of-label i { color: var(--color-danger); font-style: normal; }
        .of-input { padding: 9px 12px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); font-size: 13.5px; color: var(--color-text); background: var(--color-surface); outline: none; transition: border-color 0.15s, box-shadow 0.15s; }
        .of-input:focus { border-color: var(--color-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 10%, transparent); }
        .of-input--mono { font-family: var(--font-mono); font-size: 12.5px; }
        .of-textarea { resize: vertical; font-family: var(--font-sans); line-height: 1.45; }
        .of-hint { font-size: 12px; margin-top: 1px; }
        .of-hint--ok { color: var(--color-status-completed); }
        .of-hint--warn { color: var(--color-danger); }
        .of-hint--muted { color: var(--color-muted); }

        .of-declared { display: flex; align-items: baseline; gap: 10px; margin-top: 14px; padding: 12px 14px; border-radius: var(--radius-sm); background: var(--color-surface); border: 1px solid var(--color-border); }
        .of-declared-label { font-size: 12px; font-weight: 600; color: var(--color-muted); }
        .of-declared-val { font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--color-text); margin-left: auto; }
        .of-declared-hint { font-size: 11px; color: var(--color-muted); }

        .of-checks { display: flex; flex-direction: column; gap: 12px; }
        .of-check { display: inline-flex; align-items: center; gap: 9px; font-size: 13.5px; color: var(--color-text); cursor: pointer; }
        .of-check input { width: 16px; height: 16px; accent-color: var(--color-accent); cursor: pointer; }
        .of-check-hint { font-style: normal; font-size: 11.5px; color: var(--color-muted); margin-left: 4px; }
        .of-svc-note { margin: 12px 0 0; font-size: 11.5px; color: var(--color-muted); }
        .of-check--field { align-self: end; padding-bottom: 9px; }

        .of-actions { display: flex; justify-content: flex-end; }
        .of-submit { padding: 11px 24px; background: var(--color-accent); color: var(--color-accent-fg); border: none; border-radius: var(--radius-sm); font-size: 14px; font-weight: 600; cursor: pointer; transition: background 0.15s; }
        .of-submit:hover { background: var(--color-accent-hover); }

        @media (max-width: 640px) {
          .of-grid { grid-template-columns: 1fr; }
          .of-declared-val { margin-left: 0; }
        }
      `}</style>
    </form>
  );
}
