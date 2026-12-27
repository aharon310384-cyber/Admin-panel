"use client";

// «Справочники» → «Виды опасности»: название, метки на стикере (中文 / English / Русский), «по умолчанию»
// (вид заказа, у которого вид не выбран), «действует», порядок. Меняет администратор.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { saveHazardClass, type HazardInput } from "@/actions/stickers";

export type HazardRow = {
  id: string;
  name: string;
  stickerZh: string;
  stickerEn: string;
  stickerRu: string;
  isDefault: boolean;
  active: boolean;
  sortOrder: number;
  orders: number;
};

const EMPTY: Omit<HazardRow, "id" | "orders"> = { name: "", stickerZh: "", stickerEn: "", stickerRu: "", isDefault: false, active: true, sortOrder: 100 };

function Line({ row, isAdmin, onSaved }: { row: HazardRow | null; isAdmin: boolean; onSaved: () => void }) {
  const [v, setV] = useState(row ?? { ...EMPTY, id: "", orders: 0 });
  const [pending, start] = useTransition();
  const set = (patch: Partial<HazardRow>) => setV((now) => ({ ...now, ...patch }));
  const save = () =>
    start(async () => {
      const input: HazardInput = { ...v, id: row?.id, sortOrder: v.sortOrder };
      const result = await saveHazardClass(input);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      if (!row) setV({ ...EMPTY, id: "", orders: 0 });
      onSaved();
    });
  const text = (key: "name" | "stickerZh" | "stickerEn" | "stickerRu", label: string) => (
    <input className="hz-input" value={v[key]} onChange={(e) => set({ [key]: e.target.value })} disabled={!isAdmin} aria-label={label} placeholder={row ? "" : label} />
  );
  return (
    <tr className={row ? undefined : "hz-new"}>
      <td>{text("name", "Название")}</td>
      <td>{text("stickerZh", "中文")}</td>
      <td>{text("stickerEn", "English")}</td>
      <td>{text("stickerRu", "Русский")}</td>
      <td className="hz-c"><input type="checkbox" checked={v.isDefault} onChange={(e) => set({ isDefault: e.target.checked })} disabled={!isAdmin} aria-label="По умолчанию" /></td>
      <td className="hz-c"><input type="checkbox" checked={v.active} onChange={(e) => set({ active: e.target.checked })} disabled={!isAdmin} aria-label="Действует" /></td>
      <td><input className="hz-input hz-num" type="number" min={0} value={v.sortOrder} onChange={(e) => set({ sortOrder: Number(e.target.value) || 0 })} disabled={!isAdmin} aria-label="Порядок" /></td>
      <td className="hz-muted">{row ? row.orders : ""}</td>
      <td>
        {isAdmin && (
          <button type="button" className="hz-btn" onClick={save} disabled={pending || !v.name.trim()}>
            {pending ? <Loader2 size={13} className="hz-spin" /> : row ? <Save size={13} /> : <Plus size={13} />} {row ? "Сохранить" : "Добавить"}
          </button>
        )}
      </td>
    </tr>
  );
}

export default function HazardClasses({ rows, isAdmin }: { rows: HazardRow[]; isAdmin: boolean }) {
  const router = useRouter();
  return (
    <div className="card">
      <div className="hz-wrap">
        <table className="hz">
          <thead>
            <tr>
              <th>Название</th><th>Метка 中文</th><th>Метка English</th><th>Метка Русский</th>
              <th>По умолчанию</th><th>Действует</th><th>Порядок</th><th>Заказов</th><th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <Line key={`${row.id}-${row.name}-${row.isDefault}`} row={row} isAdmin={isAdmin} onSaved={() => router.refresh()} />
            ))}
            {isAdmin && <Line row={null} isAdmin onSaved={() => router.refresh()} />}
          </tbody>
        </table>
      </div>
      <style>{`
        .card { background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-md); box-shadow: var(--shadow-card); padding: 4px 0; }
        .hz-wrap { overflow-x: auto; }
        .hz { width: 100%; min-width: 900px; border-collapse: collapse; font-size: 13px; }
        .hz th { text-align: left; padding: 8px 10px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--color-muted); border-bottom: 1px solid var(--color-border); white-space: nowrap; }
        .hz td { padding: 6px 10px; border-bottom: 1px solid var(--color-border); vertical-align: middle; }
        .hz tr:last-child td { border-bottom: none; }
        .hz-new td { background: color-mix(in oklch, var(--color-muted-bg) 45%, transparent); }
        .hz-input { width: 100%; min-width: 80px; height: 28px; padding: 0 8px; border: 1px solid var(--color-border); border-radius: 4px; background: var(--color-surface); font: inherit; }
        .hz-num { width: 70px; min-width: 70px; }
        .hz-c { text-align: center; }
        .hz-c input { accent-color: var(--color-accent); }
        .hz-muted { color: var(--color-muted); font-variant-numeric: tabular-nums; }
        .hz-btn { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px; border: 1px solid var(--color-border-strong); border-radius: 4px; background: var(--color-surface); font: inherit; cursor: pointer; white-space: nowrap; }
        .hz-btn:disabled { opacity: 0.55; cursor: default; }
        .hz-spin { animation: hz-spin 1s linear infinite; }
        @keyframes hz-spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
