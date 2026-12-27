import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { orderStickers, trackStickers } from "@/lib/stickers";
import Barcode from "@/components/stickers/barcode";
import PrintToolbar from "@/components/stickers/print-toolbar";

export const metadata: Metadata = { title: "Печать стикеров" };

// Печать стикеров из «Склад → Заказы» (docs/product/задание-стикеры.md), по образцу печатных форм 1С:
// s60 — стикер заказа 80×60, s80 — 80×80 (плюс оператор и комментарий), track — стикер трек-номера (80×60).
// Каждый стикер — своя страница нужного размера без полей; печать браузера на термопринтер.

type Kind = "s60" | "s80" | "track";
const TITLES: Record<Kind, string> = {
  s60: "Стикер заказа 80×60",
  s80: "Стикер заказа 80×80",
  track: "Стикер трек-номера",
};
const STAFF = ["ADMIN", "MANAGER", "WAREHOUSE"];

export default async function PrintOrdersPage({ searchParams }: { searchParams: Promise<{ kind?: string; ids?: string }> }) {
  const session = await auth();
  if (!session?.user || !STAFF.includes(session.user.role ?? "")) redirect("/login");
  const params = await searchParams;
  const kind: Kind = params.kind === "s80" || params.kind === "track" ? params.kind : "s60";
  const ids = [...new Set((params.ids ?? "").split(",").map((id) => id.trim()).filter(Boolean))].slice(0, 200);

  const notes: string[] = [];
  let body: React.ReactNode;
  let count = 0;
  if (kind === "track") {
    const { stickers, withoutTrack } = await trackStickers(ids);
    count = stickers.length;
    if (withoutTrack.length) notes.push(`Без входящего трека, не печатаются: ${withoutTrack.join(", ")}`);
    body = stickers.map((s) => (
      <section key={s.track} className="stk stk--track">
        <div className="t-track" data-fit="shrink">{s.track}</div>
        <Barcode value={s.track} className="t-bc" />
        <ol className="t-list" data-fit="shrink">
          {s.numbers.map((number, i) => (
            <li key={`${number}-${i}`}><span className="t-no">{i + 1}.</span> {number}</li>
          ))}
        </ol>
      </section>
    ));
  } else {
    const stickers = await orderStickers(ids);
    count = stickers.length;
    const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { name: true } });
    const operator = user?.name ?? session.user.name ?? "";
    body = stickers.map((s) => (
      <section key={s.id} className={`stk stk--order ${kind === "s80" ? "stk--80" : ""}`}>
        <div className="r1">
          <div className="c-cell" data-fit="shrink">{s.cell}</div>
          <div className="c-tail">{s.trackTail}</div>
        </div>
        <div className="r2">
          <div className="c-code">
            <Barcode value={s.number} className="bc" />
            <div className="c-num" data-fit="shrink">{s.number ?? ""}</div>
          </div>
          <div className="c-side">
            <div className="s-date">{s.receivedAt}</div>
            <div className="s-wq">
              <span className="s-w">{s.weight}</span>
              <span className="s-q">{s.quantity}</span>
            </div>
            <div className="s-op" data-fit="shrink">{s.operation}</div>
            <div className="s-rcv" data-fit="trim">{s.receiver}</div>
          </div>
        </div>
        <div className="r3">
          <div className="c-frame" data-fit="shrink">{s.frame}</div>
          <div className="c-haz">{s.hazard}</div>
          <div className="c-brand">{s.brand}</div>
        </div>
        <div className="r4">
          <div className="c-bottom">
            {s.bottom.map((label, i) => (
              <span key={label} className={i >= 2 ? "b-small" : undefined}>{label}</span>
            ))}
          </div>
          <div className="c-client" data-fit="shrink">{s.clientCode}</div>
        </div>
        {kind === "s80" && (
          <div className="r5">
            <div className="c-oper" data-fit="trim">{operator}</div>
            <div className={`c-comment ${s.comment ? "" : "c-comment--empty"}`} data-fit="trim">{s.comment}</div>
          </div>
        )}
      </section>
    ));
  }
  if (ids.length === 0) notes.push("Не выбраны заказы");

  const height = kind === "s80" ? 80 : 60;
  return (
    <div className="st-page">
      <PrintToolbar title={TITLES[kind]} count={count} notes={notes} />
      <div className="st-sheets">{body}</div>
      <style>{`
        @page { size: 80mm ${height}mm; margin: 0; }
        html, body { margin: 0; background: #e7e7e7 !important; }
        .st-page { font-family: Arial, "Helvetica Neue", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Noto Sans SC", sans-serif; color: #000; }
        .st-toolbar { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; flex-wrap: wrap; gap: 8px 14px; padding: 10px 16px; background: #fff; border-bottom: 1px solid #ccc; font-size: 13px; }
        .st-toolbar button { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 14px; border: none; border-radius: 4px; background: #bb5a2c; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
        .st-toolbar button:disabled { opacity: 0.5; cursor: default; }
        .st-note { color: #a33; }
        .st-sheets { display: flex; flex-wrap: wrap; gap: 6mm; padding: 6mm; }

        .stk { box-sizing: border-box; width: 80mm; height: ${height}mm; padding: 1mm; background: #fff; overflow: hidden; display: grid; box-shadow: 0 1px 4px rgba(0,0,0,.25); }
        .stk * { box-sizing: border-box; }
        .stk--order > div { display: grid; min-width: 0; min-height: 0; border: 0.3mm solid #000; border-top-width: 0; }
        .stk--order > div:first-child { border-top-width: 0.3mm; }
        .stk--order > div > div { min-width: 0; min-height: 0; overflow: hidden; }
        [data-fit] { white-space: nowrap; overflow: hidden; }

        .stk--order { grid-template-rows: 9mm 25mm 11mm 1fr; }
        .stk--80 { grid-template-rows: 9mm 25mm 11mm 12mm 1fr; }
        .r1 { grid-template-columns: 1fr 17mm; }
        .c-cell { display: flex; align-items: center; padding: 0 1.2mm; font-size: 6mm; font-weight: 700; line-height: 1; }
        .c-tail { display: flex; align-items: center; justify-content: center; border-left: 0.3mm solid #000; font-size: 5mm; font-weight: 700; }
        .r2 { grid-template-columns: 1fr 22mm; }
        .c-code { display: grid; grid-template-rows: 1fr 7mm; padding: 1mm 1.5mm 0; }
        .bc { width: 100%; height: 100%; display: block; }
        .c-num { display: flex; align-items: center; justify-content: center; font-size: 5.6mm; font-weight: 700; letter-spacing: 0.2mm; }
        .c-side { display: grid; grid-template-rows: 5mm 7mm 7mm 1fr; border-left: 0.3mm solid #000; }
        .c-side > div { overflow: hidden; border-bottom: 0.3mm solid #000; }
        .c-side > div:last-child { border-bottom: none; }
        .s-date { display: flex; align-items: center; justify-content: center; font-size: 2.6mm; white-space: nowrap; }
        .s-wq { display: grid; grid-template-columns: 1fr 7mm; }
        .s-w { display: flex; align-items: center; justify-content: center; font-size: 4mm; font-weight: 700; }
        .s-q { display: flex; align-items: center; justify-content: center; border-left: 0.3mm solid #000; font-size: 4mm; font-weight: 700; }
        .s-op { display: flex; align-items: center; justify-content: center; font-size: 4.2mm; font-weight: 700; }
        .s-rcv { display: flex; align-items: center; padding: 0 1mm; font-size: 3mm; }
        .r3 { grid-template-columns: 1fr 11mm 11mm; }
        .c-frame { display: flex; align-items: center; justify-content: center; margin: 0.8mm; border: 0.6mm solid #000; font-size: 6.5mm; font-weight: 700; line-height: 1; }
        .c-frame:empty { border-color: transparent; }
        .c-haz, .c-brand { display: flex; align-items: center; justify-content: center; border-left: 0.3mm solid #000; font-size: 6mm; font-weight: 700; }
        .r4 { grid-template-columns: 1fr 22mm; }
        .c-bottom { display: flex; align-items: center; gap: 2.5mm; padding: 0 1.2mm; font-size: 4.2mm; font-weight: 700; white-space: nowrap; }
        .c-bottom .b-small { font-size: 2.8mm; }
        .c-client { display: flex; align-items: center; justify-content: center; border-left: 0.3mm solid #000; font-size: 5mm; font-weight: 700; }
        .r5 { grid-template-columns: 24mm 1fr; }
        .c-oper { display: block; padding: 1.5mm 1mm; font-size: 3.2mm; }
        .c-comment { display: block; padding: 1.5mm 1mm; border-left: 0.3mm solid #000; font-size: 3.2mm; }
        .c-comment--empty { background: repeating-linear-gradient(45deg, #fff 0 1.4mm, #bbb 1.4mm 1.7mm); }

        .stk--track { grid-template-rows: 13mm 15mm 1fr; }
        .stk--track > * { border: 0.3mm solid #000; border-top-width: 0; min-height: 0; }
        .stk--track > :first-child { border-top-width: 0.3mm; }
        .t-track { display: flex; align-items: center; justify-content: center; padding: 0 1.5mm; font-size: 7mm; font-weight: 700; }
        .t-bc { width: 100%; height: 100%; display: block; padding: 1.2mm 2mm; }
        .t-list { margin: 0; padding: 1.5mm 2mm; list-style: none; columns: 3; column-gap: 3mm; font-size: 3.4mm; font-weight: 700; line-height: 1.35; white-space: normal; }
        .t-list li { display: block; white-space: nowrap; break-inside: avoid; }
        .t-no { font-weight: 400; }

        @media print {
          html, body { background: #fff !important; }
          .st-toolbar { display: none; }
          .st-sheets { display: block; padding: 0; }
          .stk { box-shadow: none; break-after: page; page-break-after: always; }
          .stk:last-child { break-after: auto; page-break-after: auto; }
        }
      `}</style>
    </div>
  );
}
