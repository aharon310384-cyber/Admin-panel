"use client";

// Окно предпросмотра стикеров: кнопка «Печать» (печать браузера на термопринтер) и подгонка текста по клеткам:
// data-fit="trim" — сколько букв помещается тем же шрифтом, остальное отрезать, без «…» (имена, комментарий);
// data-fit="shrink" — уменьшить шрифт, пока не поместится (ячейка, трек).

import { useEffect } from "react";
import { Printer } from "lucide-react";

function fitAll() {
  document.querySelectorAll<HTMLElement>("[data-fit]").forEach((el) => {
    el.style.fontSize = "";
    if (el.dataset.fit === "trim") {
      const full = el.dataset.full ?? el.textContent ?? "";
      el.dataset.full = full;
      el.textContent = full;
      let text = full;
      while (text && el.scrollWidth > el.clientWidth) {
        text = [...text].slice(0, -1).join("");
        el.textContent = text;
      }
    } else {
      let size = parseFloat(getComputedStyle(el).fontSize);
      const min = size * 0.35;
      while (size > min && (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight)) {
        size *= 0.92;
        el.style.fontSize = `${size}px`;
      }
    }
  });
}

export default function PrintToolbar({ title, count, notes }: { title: string; count: number; notes: string[] }) {
  useEffect(() => {
    fitAll();
    document.fonts?.ready.then(fitAll).catch(() => {});
  }, []);

  return (
    <div className="st-toolbar">
      <b>{title}</b>
      <span>Стикеров: {count}</span>
      <button type="button" onClick={() => window.print()} disabled={count === 0}>
        <Printer size={15} /> Печать
      </button>
      {notes.map((note) => (
        <span key={note} className="st-note">{note}</span>
      ))}
    </div>
  );
}
