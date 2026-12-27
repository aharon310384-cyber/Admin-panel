"use client";

// «Настройки» → «Печать стикеров»: язык меток на стикерах (中文 / English / Русский) и порядок важности меток
// маленькой клетки (печатается одна — первая из отмеченных у заказа). Метки правятся в карточках услуг.

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Loader2, Save } from "lucide-react";
import type { StickerLanguage } from "@prisma/client";
import { saveStickerSettings } from "@/actions/stickers";

const LANGUAGES: { value: StickerLanguage; label: string }[] = [
  { value: "ZH", label: "中文" },
  { value: "EN", label: "English" },
  { value: "RU", label: "Русский" },
];

export type SmallService = { code: string; name: string; label: string };

export default function StickerSettings({
  language,
  services,
  isAdmin,
}: {
  language: StickerLanguage;
  services: SmallService[]; // услуги маленькой клетки в текущем порядке важности
  isAdmin: boolean;
}) {
  const [lang, setLang] = useState(language);
  const [order, setOrder] = useState(services);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();

  const move = (index: number, step: -1 | 1) =>
    setOrder((now) => {
      const next = [...now];
      const [item] = next.splice(index, 1);
      next.splice(index + step, 0, item);
      return next;
    });

  return (
    <div className="ss">
      <p className="ss-hint">
        Стикеры заказа и трек-номера печатаются из «Склад → Заказы» кнопкой «Печать». Метки услуг — в карточках услуг
        («Справочники → Услуги»), вида опасности — в «Справочники → Виды опасности».
      </p>
      <label className="ss-row">
        <span>Язык стикеров</span>
        <select value={lang} onChange={(e) => setLang(e.target.value as StickerLanguage)} disabled={!isAdmin} className="ss-select">
          {LANGUAGES.map((l) => (
            <option key={l.value} value={l.value}>{l.label}</option>
          ))}
        </select>
      </label>
      <div className="ss-row ss-row--top">
        <span>Маленькая клетка — порядок важности</span>
        {order.length ? (
          <ol className="ss-list">
            {order.map((s, i) => (
              <li key={s.code}>
                <b className="ss-label">{s.label || "—"}</b> {s.name}
                {isAdmin && (
                  <span className="ss-move">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Выше"><ArrowUp size={13} /></button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === order.length - 1} aria-label="Ниже"><ArrowDown size={13} /></button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <span className="ss-muted">Нет услуг с местом «Маленькая клетка»</span>
        )}
      </div>
      {isAdmin && (
        <div>
          <button
            type="button"
            className="ss-btn"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setResult(await saveStickerSettings({ language: lang, smallOrder: order.map((s) => s.code) }));
              })
            }
          >
            {pending ? <Loader2 size={14} className="ss-spin" /> : <Save size={14} />} Сохранить
          </button>
        </div>
      )}
      {result && <p className={result.ok ? "ss-ok" : "ss-error"} role="status">{result.message}</p>}
      <style>{`
        .ss { display: flex; flex-direction: column; gap: 12px; font-size: 13px; }
        .ss-hint { margin: 0; color: var(--color-text-secondary); line-height: 1.5; }
        .ss-row { display: grid; grid-template-columns: 240px 1fr; align-items: center; gap: 12px; }
        .ss-row--top { align-items: start; }
        .ss-select { width: 180px; height: 30px; padding: 0 8px; border: 1px solid var(--color-border-strong); border-radius: 4px; background: #fff; font: inherit; }
        .ss-list { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; }
        .ss-label { display: inline-block; min-width: 44px; }
        .ss-move { display: inline-flex; gap: 2px; margin-left: 8px; vertical-align: middle; }
        .ss-move button { display: inline-flex; padding: 2px; border: 1px solid var(--color-border); border-radius: 4px; background: #fff; cursor: pointer; }
        .ss-move button:disabled { opacity: 0.35; cursor: default; }
        .ss-btn { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 14px; border: 1px solid var(--color-border-strong); border-radius: 4px; background: #fff; font: inherit; cursor: pointer; }
        .ss-muted { color: var(--color-muted); }
        .ss-ok { margin: 0; color: var(--color-success); font-weight: 600; }
        .ss-error { margin: 0; color: var(--color-danger); }
        .ss-spin { animation: ss-spin 1s linear infinite; }
        @keyframes ss-spin { to { transform: rotate(360deg); } }
        @media (max-width: 640px) { .ss-row { grid-template-columns: 1fr; } }
      `}</style>
    </div>
  );
}
