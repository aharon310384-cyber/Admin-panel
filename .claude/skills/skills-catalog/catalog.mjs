#!/usr/bin/env node
// Поиск и загрузка скиллов из каталога https://iiuniversitet.ru/skills/all/
//   node catalog.mjs search <слова> [--limit N]
//   node catalog.mjs get <id|SK-0000> [--accept-changed]
// Скиллы скачиваются во временную папку и ничего не запускают.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const BASE = "https://iiuniversitet.ru/skills/";
const HERE = dirname(fileURLToPath(import.meta.url));

// Невидимые символы, которыми прячут текст: нулевая ширина, смена направления,
// теги Unicode, пустые буквы, управляющие коды, серии селекторов начертания.
const HIDDEN =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u115F\u1160\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u2800\u3164\uFFA0\uFFF9-\uFFFB\u{E0000}-\u{E01EF}]|(?!^)\uFEFF|[\uFE00-\uFE0E]|\uFE0F{2,}/gu;

function load() {
  const [head, ...lines] = readFileSync(join(HERE, "catalog.tsv"), "utf8").trimEnd().split(/\r?\n/);
  const keys = head.split("\t");
  return lines.map((l) => Object.fromEntries(l.split("\t").map((v, i) => [keys[i], v])));
}

const norm = (s) => s.toLowerCase().replaceAll("ё", "е");
// Грубая основа слова: «миграции» и «миграцию» должны совпасть.
const stem = (w) => (w.length > 5 ? w.slice(0, Math.max(5, w.length - 3)) : w.length > 4 ? w.slice(0, 4) : w);

const STOP = new Set("для или при без под над как что это the and for with".split(" "));

function search(words, limit) {
  const code = /^sk[-\s]?0*(\d{1,4})$/i.exec(words.join(" ").trim());
  const want = code && `SK-${code[1].padStart(4, "0")}`;
  const stems = norm(words.join(" ")).split(/[^\p{L}\p{N}+#]+/u).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
  if (!stems.length) throw new Error("Нужны слова для поиска");
  const starts = (text, st) => norm(text).split(/[^\p{L}\p{N}+#]+/u).some((w) => w.startsWith(st));
  const found = load()
    .map((r) => {
      if (want) return { r, score: 0, hits: r.code === want ? 1 : 0 };
      let score = 0;
      let hits = 0;
      for (const st of stems) {
        const s =
          (starts(r.title, st) || starts(r.id, st) ? 5 : 0) + (starts(r.summary, st) ? 3 : 0) + (starts(r.when, st) ? 2 : 0);
        if (s) hits += 1;
        score += s;
      }
      // Подробная инструкция полезнее короткой заготовки при равном совпадении.
      return { r, score: score * hits + Math.min(Number(r.chars) / 10000, 1) - (r.service ? 3 : 0), hits };
    })
    .filter((x) => x.hits)
    .sort((a, b) => b.score - a.score);
  console.log(`Найдено: ${found.length}, показано: ${Math.min(limit, found.length)}`);
  for (const { r } of found.slice(0, limit)) {
    console.log(`\n${r.code} ${r.id} — ${r.title} [${r.owner}, ${r.license}, ${r.chars} зн.${r.service ? ", служебный" : ""}]`);
    console.log(`  ${r.summary}`);
    if (r.needs) console.log(`  Нужно: ${r.needs}`);
  }
}

function unzip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e -= 1;
  if (e < 0) throw new Error("Это не ZIP-архив");
  const files = [];
  let p = buf.readUInt32LE(e + 16);
  for (let n = buf.readUInt16LE(e + 10); n > 0; n -= 1) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Архив повреждён");
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    const local = buf.readUInt32LE(p + 42);
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    if (name.endsWith("/")) continue;
    if (method !== 0 && method !== 8) throw new Error(`Неизвестное сжатие: ${name}`);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    files.push({ name, data: method === 8 ? inflateRawSync(raw, { maxOutputLength: 50_000_000 }) : raw });
  }
  return files;
}

function hiddenIn({ name, data }) {
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data);
  } catch {
    return []; // картинка или шрифт
  }
  return [...`${name}\n`.matchAll(HIDDEN), ...text.matchAll(HIDDEN)].map((m) => `U+${m[0].codePointAt(0).toString(16).toUpperCase()}`);
}

function get(key, acceptChanged) {
  const r = load().find((x) => x.id === key || x.code === key.toUpperCase());
  if (!r) throw new Error(`Нет в каталоге: ${key}`);
  const buf = execFileSync("curl", ["-sSfL", "--retry", "4", "--retry-all-errors", "--max-time", "60", BASE + r.zip], {
    maxBuffer: 100_000_000,
  });
  if (createHash("sha256").update(buf).digest("hex") !== r.sha256 && !acceptChanged) {
    throw new Error(`Архив ${r.id} изменился после проверки. Скажите пользователю; загрузить всё равно: --accept-changed`);
  }
  const files = unzip(buf);
  const root = join(tmpdir(), "skills-catalog", r.id);
  for (const f of files) {
    if (!resolve(root, f.name).startsWith(root + sep)) throw new Error(`Опасный путь в архиве: ${f.name}`);
    const bad = hiddenIn(f);
    if (bad.length) throw new Error(`Невидимые символы в ${f.name}: ${[...new Set(bad)].join(", ")}. Скилл не распакован`);
  }
  rmSync(root, { recursive: true, force: true });
  for (const f of files) {
    const path = resolve(root, f.name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, f.data);
    console.log(path);
  }
}

const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === "search") {
    const i = args.indexOf("--limit");
    const limit = i >= 0 ? Number(args.splice(i, 2)[1]) || 12 : 12;
    search(args, limit);
  } else if (cmd === "get" && args[0]) {
    get(args[0], args.includes("--accept-changed"));
  } else {
    throw new Error("Использование: search <слова> [--limit N] | get <id|SK-0000> [--accept-changed]");
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
