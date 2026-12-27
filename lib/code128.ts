// Штрихкод Code128 для стикеров (решение владельца 2026-12-23: как в 1С, читают обычные складские сканеры).
// Набор B для букв и знаков, набор C для длинных серий цифр (короче штрихкод). Только печатные символы ASCII.

// Ширины полос и пробелов каждого символа 0…105 (по 11 модулей); 106 — «стоп» (13 модулей).
const PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];
const START_B = 104;
const START_C = 105;
const TO_C = 99; // из набора B в C
const TO_B = 100; // из набора C в B
const STOP = 106;
const QUIET = 10; // тихая зона слева и справа, модулей

/** Символы штрихкода (без стопа): старт, данные, контрольный. null — в тексте есть не ASCII-символ. */
export function code128Symbols(text: string): number[] | null {
  if (!text || [...text].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) > 126)) return null;
  const digitsAt = (i: number) => {
    let n = 0;
    while (i + n < text.length && text[i + n] >= "0" && text[i + n] <= "9") n += 1;
    return n;
  };
  const symbols: number[] = [];
  let i = 0;
  let set: "B" | "C";
  const lead = digitsAt(0);
  if (lead === text.length && lead % 2 === 0) set = "C";
  else if (lead >= 4) set = "C";
  else set = "B";
  symbols.push(set === "C" ? START_C : START_B);
  while (i < text.length) {
    const run = digitsAt(i);
    if (set === "C") {
      if (run >= 2) {
        symbols.push(Number(text.slice(i, i + 2)));
        i += 2;
        continue;
      }
      symbols.push(TO_B);
      set = "B";
    }
    // В наборе B серию цифр выгодно отдать набору C: от 6 цифр в середине, от 4 — в конце.
    const atEnd = i + run === text.length;
    if (run >= 6 || (atEnd && run >= 4)) {
      if (run % 2 === 1) {
        symbols.push(text.charCodeAt(i) - 32);
        i += 1;
      }
      symbols.push(TO_C);
      set = "C";
      continue;
    }
    symbols.push(text.charCodeAt(i) - 32);
    i += 1;
  }
  const check = symbols.reduce((sum, value, index) => sum + value * (index === 0 ? 1 : index), 0) % 103;
  symbols.push(check);
  return symbols;
}

/** Полосы штрихкода: [x, ширина] в модулях, и общая ширина с тихими зонами. */
export function code128Bars(text: string): { bars: [number, number][]; width: number } | null {
  const symbols = code128Symbols(text);
  if (!symbols) return null;
  const widths = [...symbols, STOP].flatMap((s) => [...PATTERNS[s]].map(Number));
  const bars: [number, number][] = [];
  let x = QUIET;
  widths.forEach((w, index) => {
    if (index % 2 === 0) bars.push([x, w]);
    x += w;
  });
  return { bars, width: x + QUIET };
}
