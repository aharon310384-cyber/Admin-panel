"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Loader2, Trash2, Plus, AlertTriangle, Copy, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { parseOrderText, createOrdersBulk, createRecipientQuick } from "@/actions/order-import";
import { serviceName, type ServiceHints } from "@/lib/tariff-format";

type CustomerOpt = { id: string; code: string | null; name: string };
type RecipientOpt = { id: string; customerId: string; name: string; country: string | null; countryCode?: string | null };
type ProductNameOpt = { id: string; code: string; nameRu: string; category: string | null; hsCode: string | null };
type CountryOpt = { code: string; nameRu: string };

type DeliveryValue = "" | "AIR" | "SEA" | "TRAIN" | "TRUCK";

export type Row = {
  productNameText: string;
  quantity: number;
  unitPriceUsd: number | null;
  unitPriceCny: number | null;
  trackNumber: string | null;
  customerComment: string | null;
  internalComment: string | null;
  productUrl: string | null; // не видны в окне, переносятся при «Скопировать»
  imageUrl: string | null;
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

type ServiceField =
  | "detailedCheckRequested"
  | "keepOriginalPackaging"
  | "consolidationRequested"
  | "compactPackRequested"
  | "standardCheckRequested"
  | "reinforcedPackRequested"
  | "courierBoxRequested"
  | "boxPackRequested"
  | "brandBatchRequested";

// Услуги заказа в строке: названия — из «Логистика → Тарифы» (serviceHints), здесь — запасные.
const ROW_SERVICES: { field: ServiceField; code: string; fallback: string }[] = [
  { field: "detailedCheckRequested", code: "DETAILED_CHECK", fallback: "Детальная проверка и фотоотчёт" },
  { field: "keepOriginalPackaging", code: "KEEP_ORIGINAL_PACK", fallback: "Оставить оригинальную упаковку" },
  { field: "consolidationRequested", code: "CONSOLIDATION", fallback: "Консолидация" },
  { field: "compactPackRequested", code: "COMPACT_PACK", fallback: "Компактная упаковка" },
  { field: "standardCheckRequested", code: "STANDARD_CHECK", fallback: "Стандартная проверка" },
  { field: "reinforcedPackRequested", code: "REINFORCED_PACK", fallback: "Усиленная упаковка" },
  { field: "courierBoxRequested", code: "COURIER_BOX", fallback: "Оставить курьерскую коробку" },
  { field: "boxPackRequested", code: "BOX_PACK", fallback: "Упаковка коробка" },
  { field: "brandBatchRequested", code: "BRAND_BATCH", fallback: "Партия Бренд" },
];

const DELIVERY_OPTS: { value: DeliveryValue; label: string }[] = [
  { value: "", label: "—" },
  { value: "AIR", label: "Авиа" },
  { value: "SEA", label: "Море" },
  { value: "TRAIN", label: "Ж/Д" },
  { value: "TRUCK", label: "Авто" },
];

const norm = (s: string) => s.trim().toLowerCase();
/** Трек для сравнения: без пробелов по краям, без разницы в регистре. */
const trackKey = (track: string | null) => (track ?? "").trim().toUpperCase();

/**
 * Начальные значения окна: «+ Товар в этот трек» из карточки заказа (`/orders/new?from=…`) или
 * «Скопировать» (`/orders/new?copy=…`) — строка заполнена из выбранного заказа, ещё не сохранена.
 */
export type BulkInitial = {
  customerId?: string;
  recipientId?: string;
  deliveryType?: DeliveryValue;
  trackNumber?: string;
  row?: Partial<Row>;
  copiedFrom?: string;
};

function emptyRow(): Row {
  return {
    productNameText: "",
    quantity: 1,
    unitPriceUsd: null,
    unitPriceCny: null,
    trackNumber: null,
    customerComment: null,
    internalComment: null,
    productUrl: null,
    imageUrl: null,
    detailedCheckRequested: false,
    keepOriginalPackaging: true,
    consolidationRequested: false,
    compactPackRequested: false,
    standardCheckRequested: false,
    reinforcedPackRequested: false,
    courierBoxRequested: false,
    boxPackRequested: false,
    brandBatchRequested: false,
    hazardClassId: null,
    isBranded: false,
  };
}

export default function OrderBulkImport({
  customers,
  recipients,
  productNames = [],
  countries = [],
  deliveryTypesByCountry = {},
  serviceHints = {},
  hazardClasses = [],
  initial,
}: {
  customers: CustomerOpt[];
  recipients: RecipientOpt[];
  productNames?: ProductNameOpt[];
  countries?: CountryOpt[];
  deliveryTypesByCountry?: Record<string, string[]>; // по тарифам из базы: «US» → ["AIR"]
  serviceHints?: ServiceHints; // названия услуг из «Логистика → Тарифы»
  hazardClasses?: { id: string; name: string; isDefault: boolean }[];
  initial?: BulkInitial;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [customerId, setCustomerId] = useState(initial?.customerId ?? "");
  const [recipientId, setRecipientId] = useState(initial?.recipientId ?? "");
  const [deliveryType, setDeliveryType] = useState<DeliveryValue>(initial?.deliveryType ?? "");
  const [recipientList, setRecipientList] = useState<RecipientOpt[]>(recipients);
  const [rows, setRows] = useState<Row[]>([{ ...emptyRow(), trackNumber: initial?.trackNumber ?? null, ...initial?.row }]);
  const [rate, setRate] = useState<number | null>(null);
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);
  const [pendingRecipient, setPendingRecipient] = useState<{ name: string; country: string } | null>(null);
  const [parsing, startParse] = useTransition();
  const [saving, startSave] = useTransition();
  const [creatingRecipient, startCreateRecipient] = useTransition();

  const customerRecipients = useMemo(
    () => recipientList.filter((r) => r.customerId === customerId),
    [recipientList, customerId],
  );

  const recipientCountry = useMemo(
    () => recipientList.find((r) => r.id === recipientId)?.country ?? null,
    [recipientList, recipientId],
  );

  // Единственный вид доставки для страны по тарифам (если вариант ровно один); страна — по коду или названию.
  const soleDeliveryType = (country: string | null, countryCode?: string | null): DeliveryValue | null => {
    const code = countryCode ?? countries.find((c) => c.code === country?.trim().toUpperCase() || norm(c.nameRu) === norm(country ?? ""))?.code;
    const types = code ? deliveryTypesByCountry[code] ?? [] : [];
    return types.length === 1 ? (types[0] as DeliveryValue) : null;
  };

  const onParse = () => {
    setError(null);
    if (!text.trim()) {
      const message = "Вставьте текст заказа";
      toast.error(message);
      setError({ message });
      return;
    }
    startParse(async () => {
      const res = await parseOrderText(text);
      if (!res.ok) {
        toast.error(res.error);
        setError({ message: res.error, detail: res.detail });
        return;
      }
      setRate(res.rateCnyPerUsd);

      // Получатель → клиент (пп. 5, 10): ищем получателя по имени во всём списке.
      let nextCustomerId = customerId;
      let nextRecipientId = recipientId;
      let country = recipientCountry;
      let countryCode = recipientList.find((r) => r.id === recipientId)?.countryCode ?? null;
      let pending: { name: string; country: string } | null = null;
      const recName = res.orders.map((o) => o.recipientNameText).find(Boolean) ?? null;

      // 1) по имени, которое извлёк ИИ (точное совпадение).
      let match: RecipientOpt | null = recName
        ? recipientList.find((r) => norm(r.name) === norm(recName)) ?? null
        : null;

      // 2) запасной вариант: если ИИ не извлёк получателя или не нашли по имени —
      //    ищем известного получателя прямо в исходном тексте (по вхождению ФИО).
      //    Берём самое длинное совпадение, чтобы не цепляться за короткие обрывки.
      if (!match) {
        const haystack = norm(text);
        match =
          recipientList
            .filter((r) => {
              const n = norm(r.name);
              return n.length >= 4 && haystack.includes(n);
            })
            .sort((a, b) => b.name.length - a.name.length)[0] ?? null;
      }

      if (match) {
        nextCustomerId = match.customerId;
        nextRecipientId = match.id;
        country = match.country;
        countryCode = match.countryCode ?? null;
      } else if (recName) {
        pending = { name: recName, country: "" };
      }

      // Вид доставки (общий): приоритет — из текста, иначе единственный по стране.
      const sole = soleDeliveryType(country, countryCode);
      const aiDelivery = res.orders.map((o) => o.deliveryType).find(Boolean) ?? null;
      const nextDelivery = (aiDelivery ?? sole ?? deliveryType) as DeliveryValue;

      const nextRows: Row[] = res.orders.map((o) => ({
        ...emptyRow(),
        productNameText: o.productNameText,
        quantity: o.quantity,
        unitPriceUsd: o.unitPriceUsd,
        unitPriceCny: o.unitPriceCny,
        trackNumber: o.trackNumber,
        customerComment: o.customerComment,
        detailedCheckRequested: o.detailedCheckRequested,
        keepOriginalPackaging: o.keepOriginalPackaging,
      }));

      setCustomerId(nextCustomerId);
      setRecipientId(nextRecipientId);
      setDeliveryType(nextDelivery);
      setRows(nextRows);
      setPendingRecipient(pending);
      toast.success(`Распознано заказов: ${res.orders.length}`);
    });
  };

  const copyError = async () => {
    if (!error) return;
    const payload = error.detail ? `${error.message}\n\n${error.detail}` : error.message;
    try {
      await navigator.clipboard.writeText(payload);
      toast.success("Скопировано");
    } catch {
      toast.error("Не удалось скопировать");
    }
  };

  const onCustomerChange = (id: string) => {
    setCustomerId(id);
    setRecipientId("");
    setPendingRecipient(null);
  };

  const onRecipientChange = (id: string) => {
    setRecipientId(id);
    const recipient = recipientList.find((r) => r.id === id);
    const sole = soleDeliveryType(recipient?.country ?? null, recipient?.countryCode);
    if (sole) setDeliveryType((prev) => prev || sole);
  };

  const onCreateRecipient = () => {
    if (!pendingRecipient) return;
    if (!customerId) {
      toast.error("Сначала выберите клиента для получателя");
      return;
    }
    startCreateRecipient(async () => {
      const res = await createRecipientQuick({
        customerId,
        name: pendingRecipient.name,
        country: pendingRecipient.country || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const created: RecipientOpt = res.recipient;
      setRecipientList((prev) => [...prev, created]);
      setRecipientId(created.id);
      setPendingRecipient(null);
      const sole = soleDeliveryType(created.country);
      if (sole) setDeliveryType((prev) => prev || sole);
      toast.success(`Получатель создан: ${created.name}`);
    });
  };

  const updateRow = (i: number, patch: Partial<Row>) => {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  };
  const removeRow = (i: number) => {
    setRows((prev) => prev.filter((_, idx) => idx !== i));
  };
  const addRow = () => {
    setRows((prev) => [...prev, emptyRow()]);
  };
  // Ещё товар в ту же коробку: новая строка сразу под этой, трек и услуги — как у неё (каждый товар — свой заказ).
  const addToTrack = (i: number) => {
    setRows((prev) => {
      const base = prev[i];
      const next: Row = {
        ...emptyRow(),
        trackNumber: base.trackNumber,
        detailedCheckRequested: base.detailedCheckRequested,
        keepOriginalPackaging: base.keepOriginalPackaging,
      };
      return [...prev.slice(0, i + 1), next, ...prev.slice(i + 1)];
    });
  };
  // Первый заказ с тем же треком выше этой строки — подпись «тот же трек, что у заказа N».
  const sameTrackAs = (i: number) => {
    const key = trackKey(rows[i].trackNumber);
    if (!key) return null;
    const first = rows.findIndex((r) => trackKey(r.trackNumber) === key);
    return first >= 0 && first < i ? first : null;
  };

  const matchedName = (value: string) => {
    const t = norm(value);
    return t ? productNames.find((p) => norm(p.nameRu) === t) ?? null : null;
  };

  const onSave = () => {
    if (!customerId) {
      toast.error("Выберите клиента");
      return;
    }
    if (rows.length === 0) {
      toast.error("Добавьте хотя бы один заказ");
      return;
    }
    if (rows.some((r) => !r.productNameText.trim())) {
      toast.error("У каждого заказа должно быть наименование");
      return;
    }
    startSave(async () => {
      const res = await createOrdersBulk({
        customerId,
        recipientId: recipientId || null,
        deliveryType: deliveryType || null,
        orders: rows,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Создано заказов: ${res.created}`);
      router.push("/orders");
      router.refresh();
    });
  };

  return (
    <section className="bi">
      {initial?.copiedFrom && (
        <p className="bi-copied" role="status">
          Копия заказа <b>{initial.copiedFrom}</b>: номер, дата и статус — новые; вес, приём и посылка не копируются. Проверьте и нажмите «Создать все».
        </p>
      )}
      <div className="bi-head">
        <span className="bi-icon"><Sparkles size={16} /></span>
        <div>
          <h2 className="bi-title">ИИ-разбор заказов</h2>
          <p className="bi-sub">Вставьте список товаров одним текстом — ИИ разложит его по заказам и заполнит поля ниже</p>
        </div>
      </div>

      <textarea
        className="bi-textarea"
        placeholder={"Например:\nИванов Иван. Куртка зимняя, 2 шт, 250¥, трек YT1234567890CN, с фотоотчётом\nКроссовки Nike 42, 280¥, трек SF987654321CN"}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
      />

      <div className="bi-actions">
        <button type="button" className="bi-parse" onClick={onParse} disabled={parsing}>
          {parsing ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
          {parsing ? "Разбираю…" : "Разобрать"}
        </button>
      </div>

      {error && (
        <div className="bi-error" role="alert">
          <div className="bi-error-head">
            <AlertTriangle size={15} className="bi-error-ic" />
            <span className="bi-error-msg">{error.message}</span>
            <button type="button" className="bi-error-copy" onClick={copyError}>
              <Copy size={13} /> Скопировать
            </button>
          </div>
          {error.detail && <pre className="bi-error-log">{error.detail}</pre>}
        </div>
      )}

      <div className="bi-result">
        <div className="bi-assign">
          <label className="bi-field">
            <span className="bi-label">Клиент <i>*</i></span>
            <select className="bi-input" value={customerId} onChange={(e) => onCustomerChange(e.target.value)}>
              <option value="">— выберите —</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ""}{c.name}</option>
              ))}
            </select>
          </label>
          <label className="bi-field">
            <span className="bi-label">Получатель</span>
            <select className="bi-input" value={recipientId} onChange={(e) => onRecipientChange(e.target.value)} disabled={!customerId}>
              <option value="">— не выбран —</option>
              {customerRecipients.map((r) => (
                <option key={r.id} value={r.id}>{r.name}{r.country ? ` · ${r.country}` : ""}</option>
              ))}
            </select>
          </label>
          <label className="bi-field">
            <span className="bi-label">Вид доставки</span>
            <select className="bi-input" value={deliveryType} onChange={(e) => setDeliveryType(e.target.value as DeliveryValue)}>
              {DELIVERY_OPTS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
        </div>

        {pendingRecipient && (
          <div className="bi-newrec">
            <div className="bi-newrec-head">
              <UserPlus size={15} className="bi-newrec-ic" />
              <span>Получатель «{pendingRecipient.name}» не найден — создать?</span>
              <button type="button" className="bi-newrec-close" onClick={() => setPendingRecipient(null)} aria-label="Отмена">
                <X size={14} />
              </button>
            </div>
            <div className="bi-newrec-grid">
              <label className="bi-field">
                <span className="bi-label">Имя получателя <i>*</i></span>
                <input className="bi-input" value={pendingRecipient.name} onChange={(e) => setPendingRecipient({ ...pendingRecipient, name: e.target.value })} />
              </label>
              <label className="bi-field">
                <span className="bi-label">Страна</span>
                <select className="bi-input" value={pendingRecipient.country} onChange={(e) => setPendingRecipient({ ...pendingRecipient, country: e.target.value })}>
                  <option value="">— выберите —</option>
                  {countries.map((c) => (
                    <option key={c.code} value={c.nameRu}>{c.nameRu}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="bi-newrec-actions">
              {!customerId && <span className="bi-newrec-hint">Сначала выберите клиента</span>}
              <button type="button" className="bi-newrec-save" onClick={onCreateRecipient} disabled={creatingRecipient || !customerId || !pendingRecipient.name.trim()}>
                {creatingRecipient ? <Loader2 size={14} className="spin" /> : <UserPlus size={14} />}
                Создать получателя
              </button>
            </div>
          </div>
        )}

        <div className="bi-rows">
          {rows.map((r, i) => {
            const matched = matchedName(r.productNameText);
            const declared = (r.unitPriceUsd ?? 0) * (r.quantity || 0);
            const same = sameTrackAs(i);
            return (
              <div className="bi-row" key={i}>
                <div className="bi-row-head">
                  <span className="bi-row-num">
                    Заказ {i + 1}
                    {same != null && <span className="bi-row-same">тот же трек, что у заказа {same + 1}</span>}
                  </span>
                  <span className="bi-row-tools">
                    {r.trackNumber?.trim() && (
                      <button type="button" className="bi-same" onClick={() => addToTrack(i)}>
                        <Plus size={13} /> Ещё товар в этот трек
                      </button>
                    )}
                    <button type="button" className="bi-del" onClick={() => removeRow(i)} aria-label="Удалить заказ">
                      <Trash2 size={14} />
                    </button>
                  </span>
                </div>
                <div className="bi-row-grid">
                  <label className="bi-field bi-field--wide">
                    <span className="bi-label">Наименование <i>*</i></span>
                    <input
                      className="bi-input"
                      value={r.productNameText}
                      onChange={(e) => updateRow(i, { productNameText: e.target.value })}
                      placeholder="Начните вводить — выбор из справочника"
                      list="pn-list-bulk"
                      autoComplete="off"
                    />
                    {matched ? (
                      <span className="bi-hint bi-hint--ok">Из справочника · {matched.category ?? "без группы"}{matched.hsCode ? ` · HS ${matched.hsCode}` : ""}</span>
                    ) : r.productNameText.trim() ? (
                      <span className="bi-hint bi-hint--muted">Свободный ввод (нет в справочнике)</span>
                    ) : null}
                  </label>
                  <label className="bi-field bi-field--wide">
                    <span className="bi-label">Входящий трек-номер</span>
                    <input className="bi-input bi-input--mono" value={r.trackNumber ?? ""} onChange={(e) => updateRow(i, { trackNumber: e.target.value || null })} placeholder="SF…" />
                  </label>
                  <label className="bi-field bi-field--wide">
                    <span className="bi-label">Комментарии клиента</span>
                    <textarea className="bi-input bi-textarea" rows={2} value={r.customerComment ?? ""} onChange={(e) => updateRow(i, { customerComment: e.target.value || null })} placeholder="№ заказа, пожелания клиента…" />
                  </label>
                  <label className="bi-field bi-field--wide">
                    <span className="bi-label">Внутренний комментарий</span>
                    <textarea className="bi-input bi-textarea" rows={1} value={r.internalComment ?? ""} onChange={(e) => updateRow(i, { internalComment: e.target.value || null })} placeholder="Для сотрудников, клиент не видит; печатается на стикере 80×80" />
                  </label>
                  <label className="bi-field">
                    <span className="bi-label">Количество <i>*</i></span>
                    <input className="bi-input" type="number" min={1} value={r.quantity} onChange={(e) => updateRow(i, { quantity: Number(e.target.value) || 1 })} />
                  </label>
                  <label className="bi-field">
                    <span className="bi-label">Цена за ед., $</span>
                    <input className="bi-input" type="number" min={0} step="0.01" value={r.unitPriceUsd ?? ""} onChange={(e) => updateRow(i, { unitPriceUsd: e.target.value === "" ? null : Number(e.target.value) })} placeholder="0.00" />
                    {r.unitPriceCny != null && <span className="bi-hint bi-hint--muted">≈ {r.unitPriceCny}¥{rate ? ` по курсу ${rate}` : ""}</span>}
                  </label>
                  <div className="bi-field bi-row-total">
                    <span className="bi-label">Итого стоимость товаров</span>
                    <div className="bi-row-total-box">
                      <span className="bi-row-total-val">{declared ? `$${declared.toFixed(2)}` : "—"}</span>
                      <span className="bi-row-total-hint">цена × количество</span>
                    </div>
                  </div>
                </div>

                <div className="bi-services">
                  <span className="bi-services-title">Доп. услуги</span>
                  <div className="bi-checks">
                    {ROW_SERVICES.map((svc) => (
                      <label key={svc.field} className="bi-check">
                        <input type="checkbox" checked={r[svc.field]} onChange={(e) => updateRow(i, { [svc.field]: e.target.checked })} />
                        <span>{serviceName(serviceHints, svc.code, svc.fallback)}</span>
                      </label>
                    ))}
                  </div>
                  <div className="bi-extra">
                    <label className="bi-field">
                      <span className="bi-label">Вид опасности</span>
                      <select className="bi-input" value={r.hazardClassId ?? ""} onChange={(e) => updateRow(i, { hazardClassId: e.target.value || null })}>
                        <option value="">{hazardClasses.find((h) => h.isDefault)?.name ?? "—"}</option>
                        {hazardClasses.filter((h) => !h.isDefault).map((h) => (
                          <option key={h.id} value={h.id}>{h.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="bi-check">
                      <input type="checkbox" checked={r.isBranded} onChange={(e) => updateRow(i, { isBranded: e.target.checked })} />
                      <span>Брендовый</span>
                    </label>
                  </div>
                </div>
              </div>
            );
          })}
          {rows.length === 0 && (
            <div className="bi-empty">Нет заказов — добавьте вручную или разберите текст</div>
          )}
        </div>

        <datalist id="pn-list-bulk">
          {productNames.map((p) => (
            <option key={p.id} value={p.nameRu}>
              {p.code}{p.hsCode ? ` · HS ${p.hsCode}` : ""}
            </option>
          ))}
        </datalist>

        <div className="bi-foot">
          <button type="button" className="bi-add" onClick={addRow}>
            <Plus size={15} /> Добавить заказ
          </button>
          <button type="button" className="bi-save" onClick={onSave} disabled={saving || rows.length === 0}>
            {saving ? <Loader2 size={15} className="spin" /> : <Plus size={15} />}
            {saving ? "Создаю…" : `Создать все (${rows.length})`}
          </button>
        </div>
      </div>

      <style>{`
        .bi { display: flex; flex-direction: column; gap: 14px; padding: 20px; background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-md); box-shadow: var(--shadow-card); }
        .bi-head { display: flex; align-items: center; gap: 12px; }
        .bi-icon { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 10px; color: var(--color-accent); background: color-mix(in srgb, var(--color-accent) 10%, transparent); flex-shrink: 0; }
        .bi-title { margin: 0; font-size: 16px; font-weight: 700; color: var(--color-text); }
        .bi-sub { margin: 2px 0 0; font-size: 12.5px; color: var(--color-muted); }
        .bi-textarea { width: 100%; padding: 12px 14px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); font-size: 13.5px; font-family: var(--font-sans); color: var(--color-text); background: var(--color-surface); resize: vertical; outline: none; transition: border-color 0.15s; }
        .bi-textarea:focus { border-color: var(--color-accent); }
        .bi-actions { display: flex; }
        .bi-parse { display: inline-flex; align-items: center; gap: 7px; padding: 9px 16px; border: 1px solid var(--color-accent); border-radius: var(--radius-sm); background: var(--color-accent); color: var(--color-accent-fg); font-size: 13.5px; font-weight: 600; cursor: pointer; transition: opacity 0.15s; }
        .bi-parse:hover { opacity: 0.9; }
        .bi-parse:disabled { opacity: 0.6; cursor: not-allowed; }

        .bi-error { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border: 1px solid color-mix(in oklch, var(--color-danger) 45%, var(--color-border)); border-radius: var(--radius-sm); background: color-mix(in oklch, var(--color-danger) 8%, var(--color-surface)); }
        .bi-error-head { display: flex; align-items: center; gap: 8px; }
        .bi-error-ic { color: var(--color-danger); flex-shrink: 0; }
        .bi-error-msg { font-size: 13px; font-weight: 600; color: var(--color-danger); }
        .bi-error-copy { display: inline-flex; align-items: center; gap: 5px; margin-left: auto; padding: 5px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface); color: var(--color-muted); font-size: 12px; font-weight: 600; cursor: pointer; transition: color 0.15s, border-color 0.15s; }
        .bi-error-copy:hover { color: var(--color-text); border-color: var(--color-accent); }
        .bi-error-log { margin: 0; padding: 10px 12px; max-height: 260px; overflow: auto; border-radius: var(--radius-sm); background: var(--color-muted-bg); border: 1px solid var(--color-border); font-family: var(--font-mono); font-size: 11.5px; line-height: 1.5; color: var(--color-text); white-space: pre-wrap; word-break: break-word; }

        .bi-result { display: flex; flex-direction: column; gap: 14px; padding-top: 4px; border-top: 1px solid var(--color-border); }
        .bi-assign { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
        .bi-field { display: flex; flex-direction: column; gap: 5px; }
        .bi-field--wide { grid-column: 1 / -1; }
        .bi-label { font-size: 12px; font-weight: 600; color: var(--color-muted); }
        .bi-label i { color: var(--color-danger); font-style: normal; }
        .bi-input { padding: 9px 12px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); font-size: 13.5px; color: var(--color-text); background: var(--color-surface); outline: none; transition: border-color 0.15s; }
        .bi-input:focus { border-color: var(--color-accent); }
        .bi-input--mono { font-family: var(--font-mono); font-size: 12.5px; }
        .bi-textarea { resize: vertical; font-family: var(--font-sans); line-height: 1.45; }
        .bi-hint { font-size: 11.5px; }
        .bi-hint--ok { color: var(--color-status-completed); }
        .bi-hint--muted { color: var(--color-muted); }

        .bi-newrec { display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; border: 1px solid color-mix(in oklch, var(--color-accent) 40%, var(--color-border)); border-radius: var(--radius-sm); background: color-mix(in oklch, var(--color-accent) 6%, var(--color-surface)); }
        .bi-newrec-head { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: var(--color-text); }
        .bi-newrec-ic { color: var(--color-accent); flex-shrink: 0; }
        .bi-newrec-close { margin-left: auto; display: inline-flex; padding: 4px; border: none; background: transparent; color: var(--color-muted); cursor: pointer; border-radius: var(--radius-sm); }
        .bi-newrec-close:hover { color: var(--color-danger); }
        .bi-newrec-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .bi-newrec-actions { display: flex; align-items: center; justify-content: flex-end; gap: 12px; }
        .bi-newrec-hint { font-size: 12px; color: var(--color-danger); }
        .bi-newrec-save { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border: 1px solid var(--color-accent); border-radius: var(--radius-sm); background: var(--color-accent); color: var(--color-accent-fg); font-size: 13px; font-weight: 600; cursor: pointer; }
        .bi-newrec-save:disabled { opacity: 0.6; cursor: not-allowed; }

        .bi-rows { display: flex; flex-direction: column; gap: 12px; }
        .bi-row { border: 1px solid var(--color-border); border-radius: var(--radius-md); padding: 14px; background: color-mix(in oklch, var(--color-muted-bg) 35%, var(--color-surface)); }
        .bi-row-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
        .bi-row-num { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--color-accent); }
        .bi-row-same { margin-left: 8px; font-size: 11.5px; font-weight: 500; text-transform: none; letter-spacing: 0; color: var(--color-muted); }
        .bi-row-tools { display: inline-flex; align-items: center; gap: 8px; }
        .bi-same { display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 10px; border: 1px dashed var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface); color: var(--color-text); font-size: 12.5px; font-weight: 600; cursor: pointer; transition: border-color 0.15s, color 0.15s; }
        .bi-same:hover { border-color: var(--color-accent); color: var(--color-accent); }
        .bi-row-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
        .bi-del { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface); color: var(--color-muted); cursor: pointer; transition: color 0.15s, border-color 0.15s; }
        .bi-del:hover { color: var(--color-danger); border-color: color-mix(in oklch, var(--color-danger) 40%, transparent); }

        .bi-row-total { display: flex; flex-direction: column; gap: 5px; }
        .bi-row-total-box { display: flex; align-items: baseline; gap: 8px; padding: 8px 12px; border-radius: var(--radius-sm); background: var(--color-surface); border: 1px solid var(--color-border); }
        .bi-row-total-val { font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--color-text); }
        .bi-row-total-hint { font-size: 11px; color: var(--color-muted); margin-left: auto; }

        .bi-services { display: flex; flex-direction: column; gap: 10px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--color-border); }
        .bi-services-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--color-muted); }
        .bi-checks { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px 16px; }
        .bi-extra { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 10px 18px; }
        .bi-extra .bi-field { min-width: 220px; }
        .bi-copied { margin: 0 0 12px; padding: 9px 12px; border: 1px solid color-mix(in srgb, var(--color-accent) 35%, transparent); border-radius: var(--radius-sm); background: color-mix(in srgb, var(--color-accent) 7%, transparent); font-size: 13px; }
        .bi-check { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--color-text); cursor: pointer; }
        .bi-check input { width: 15px; height: 15px; accent-color: var(--color-accent); cursor: pointer; }
        .bi-empty { text-align: center; padding: 18px; color: var(--color-muted); border: 1px dashed var(--color-border); border-radius: var(--radius-sm); }

        .bi-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
        .bi-add { display: inline-flex; align-items: center; gap: 6px; padding: 9px 14px; border: 1px dashed var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface); color: var(--color-text); font-size: 13px; font-weight: 600; cursor: pointer; transition: border-color 0.15s; }
        .bi-add:hover { border-color: var(--color-accent); color: var(--color-accent); }
        .bi-save { display: inline-flex; align-items: center; gap: 7px; padding: 10px 20px; border: none; border-radius: var(--radius-sm); background: var(--color-accent); color: var(--color-accent-fg); font-size: 14px; font-weight: 600; cursor: pointer; transition: opacity 0.15s; }
        .bi-save:hover { opacity: 0.9; }
        .bi-save:disabled { opacity: 0.6; cursor: not-allowed; }

        .spin { animation: spin 0.8s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }

        @media (max-width: 640px) { .bi-assign, .bi-row-grid, .bi-newrec-grid { grid-template-columns: 1fr; } }
      `}</style>
    </section>
  );
}
