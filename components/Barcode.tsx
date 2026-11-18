import { code128Modules } from "@/lib/barcode";

/** Scannable Code 128 barcode of the tracking number, drawn as SVG. */
export function Barcode({ value, height = 56 }: { value: string; height?: number }) {
  let modules: string;
  try {
    modules = code128Modules(value);
  } catch {
    return null;
  }
  const quiet = 10;
  const width = modules.length + quiet * 2;
  const rects: Array<[number, number]> = [];
  for (let i = 0; i < modules.length; ) {
    if (modules[i] === "1") {
      let j = i;
      while (modules[j] === "1") j++;
      rects.push([i, j - i]);
      i = j;
    } else i++;
  }
  return (
    <svg
      className="barcode"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Barcode for ${value}`}
      shapeRendering="crispEdges"
    >
      <rect width={width} height={height} fill="#fff" />
      {rects.map(([x, w]) => (
        <rect key={x} x={x + quiet} y={0} width={w} height={height} fill="#000" />
      ))}
    </svg>
  );
}
