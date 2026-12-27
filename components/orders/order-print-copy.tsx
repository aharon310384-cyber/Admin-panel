"use client";

// Кнопки «Печать ▾» и «Скопировать» заказов (docs/product/задание-стикеры.md), слева от «Связанные документы».
// В списке — по отмеченным строкам (галочки), без отмеченных — по текущей строке; в карточке — по самому заказу.
// «Печать» открывает предпросмотр стикеров в новой вкладке; «Скопировать» — новый заказ, заполненный из выбранного
// (отмечено несколько — неактивна: копируется один заказ).

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Copy, Printer } from "lucide-react";
import { toast } from "sonner";

const KINDS = [
  { kind: "s60", label: "Стикер заказа 80×60" },
  { kind: "s80", label: "Стикер заказа 80×80" },
  { kind: "track", label: "Стикер трек-номера" },
] as const;

/** Отмеченные строки списка (в порядке на экране), иначе текущая строка. */
function chosenInList(): { checked: string[]; current: string | null } {
  const checked = [...document.querySelectorAll<HTMLInputElement>(".form-pages input[data-order-id]:checked")].map(
    (el) => el.dataset.orderId ?? "",
  );
  const current = document.querySelector<HTMLElement>('.form-pages tr[data-current][data-doc="order"]')?.dataset.docId ?? null;
  return { checked: checked.filter(Boolean), current };
}

export default function OrderPrintCopy({ orderId }: { orderId?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [checkedCount, setCheckedCount] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  // В списке «Скопировать» неактивна, когда отмечено несколько строк: следим за галочками.
  useEffect(() => {
    if (orderId) return;
    const recount = () => requestAnimationFrame(() => setCheckedCount(chosenInList().checked.length));
    document.addEventListener("change", recount);
    document.addEventListener("click", recount);
    recount();
    return () => {
      document.removeEventListener("change", recount);
      document.removeEventListener("click", recount);
    };
  }, [orderId]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const esc = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc, true);
    };
  }, [open]);

  const targets = (): string[] => {
    if (orderId) return [orderId];
    const { checked, current } = chosenInList();
    return checked.length ? checked : current ? [current] : [];
  };

  const print = (kind: string) => {
    setOpen(false);
    const ids = targets();
    if (!ids.length) {
      toast.error("Отметьте заказы галочками или щёлкните по строке");
      return;
    }
    window.open(`/print/orders?kind=${kind}&ids=${ids.join(",")}`, "_blank");
  };

  const copy = () => {
    const ids = targets();
    if (ids.length !== 1) {
      toast.error(ids.length ? "Копируется один заказ — отметьте одну строку" : "Щёлкните по строке заказа, который скопировать");
      return;
    }
    router.push(`/orders/new?copy=${ids[0]}`);
  };

  return (
    <>
      <div ref={boxRef} className="opc" data-command="print" data-label="Печать">
        <button type="button" className="cmd" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
          <Printer size={15} /> Печать <ChevronDown size={13} />
        </button>
        {open && (
          <div className="opc-menu" role="menu">
            {KINDS.map((k) => (
              <button key={k.kind} type="button" role="menuitem" onClick={() => print(k.kind)}>
                {k.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        type="button"
        className="cmd"
        data-command="copy"
        onClick={copy}
        disabled={!orderId && checkedCount > 1}
        title={!orderId && checkedCount > 1 ? "Отмечено несколько заказов — копируется один" : "Новый заказ, заполненный из выбранного"}
      >
        <Copy size={15} /> Скопировать
      </button>
      <style>{`
        .opc { position: relative; display: inline-flex; }
        .opc-menu { position: absolute; top: calc(100% + 4px); left: 0; z-index: 40; min-width: 220px; display: flex; flex-direction: column; padding: 4px; background: #fffcf6; border: 1px solid var(--color-border); border-radius: var(--radius-md); box-shadow: var(--shadow-dropdown); }
        .opc-menu button { padding: 7px 10px; border: none; border-radius: 4px; background: none; font: inherit; font-size: 13px; text-align: left; color: var(--color-text); cursor: pointer; white-space: nowrap; }
        .opc-menu button:hover { background: var(--color-muted-bg); }
      `}</style>
    </>
  );
}
