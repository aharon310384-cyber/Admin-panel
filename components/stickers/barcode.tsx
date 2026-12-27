import { code128Bars } from "@/lib/code128";

/** Штрихкод Code128 на всю ширину и высоту рамки. Не ASCII-текст — штрихкода нет. */
export default function Barcode({ value, className }: { value: string | null; className?: string }) {
  const code = value ? code128Bars(value) : null;
  if (!code) return <div className={className} />;
  return (
    <svg
      className={className}
      viewBox={`0 0 ${code.width} 100`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      role="img"
      aria-label={value ?? undefined}
    >
      {code.bars.map(([x, w]) => (
        <rect key={x} x={x} y={0} width={w} height={100} fill="#000" />
      ))}
    </svg>
  );
}
