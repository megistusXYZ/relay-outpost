/**
 * A post, profile or article is somebody else's text. Written into the page as
 * HTML it can carry a script, and a script in the page can sign as the reader
 * and read whatever the browser holds for them. So text from outside is drawn
 * as text. The few places that do write HTML are listed here with how many
 * times each does it; a new one fails until someone has looked at it and added
 * it. Lower a number when a use goes away.
 *
 * The same goes for the two article renderers that accept HTML inside
 * Markdown (they must clean it), and for the rule the server sends telling the
 * browser which scripts may run.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const SRC = path.resolve(import.meta.dirname);
const SERVER_INDEX = path.resolve(SRC, "../../server/index.ts");

/** file → how many times it writes HTML or runs text as code, and why that is safe. */
const ALLOWED: Record<string, number> = {
  "components/ui/chart.tsx": 1, // chart colours as a style block, built from our own config
  "pages/RSSFeed.tsx": 3, // News comments and articles, each cleaned first (lib/feed-html.ts)
  "components/preview/DeviceFrame.tsx": 1, // an empty frame for the composer preview
  "lib/article-enrich.ts": 1, // our own play icon, a fixed drawing
};

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...files(full));
    else if (/\.tsx?$/.test(name) && !/ \d+\.tsx?$/.test(name) && !/\.test\./.test(name)) out.push(full);
  }
  return out;
}

const SINK = /dangerouslySetInnerHTML\s*=|\.innerHTML\s*=(?!=)|\.outerHTML\s*=(?!=)|\binsertAdjacentHTML\s*\(|\bdocument\.write(ln)?\s*\(|\bcreateContextualFragment\s*\(|\bsrcDoc\s*=|\bsrcdoc\s*=|\beval\s*\(|\bnew Function\s*\(|\bset(Timeout|Interval)\s*\(\s*["'`]/;

/** Lines that write HTML into the page or run text as code. Comments do not count. */
export function rawHtmlLines(text: string): number[] {
  const hits: number[] = [];
  text.split("\n").forEach((line, i) => {
    const code = line.replace(/^\s*(\/\/|\*|\/\*).*$/, "").replace(/\s\/\/ .*$/, "");
    if (SINK.test(code)) hits.push(i + 1);
  });
  return hits;
}

/** True when a file that lets HTML through Markdown also cleans it. */
export function rawMarkdownIsCleaned(text: string): boolean {
  if (!/\brehypeRaw\b/.test(text.replace(/^\s*\/\/.*$/gm, ""))) return true;
  return /rehypePlugins=\{\[\s*rehypeRaw\s*,\s*\[\s*rehypeSanitize\s*,/.test(text);
}

/** The scripts the server lets a browser run in production, as written in server/index.ts. */
export function productionScriptSources(text: string): string | null {
  const m = text.match(/const scriptSources = process\.env\.NODE_ENV === "production"\s*\?\s*(\[[^\]]*\])/);
  return m ? m[1] : null;
}

describe("no raw HTML from outside", () => {
  it("the check can fail: it catches each way in and leaves ordinary code alone", () => {
    expect(rawHtmlLines(`<div dangerouslySetInnerHTML={{ __html: post.content }} />`)).toEqual([1]);
    expect(rawHtmlLines(`el.innerHTML = about;`)).toEqual([1]);
    expect(rawHtmlLines(`node.insertAdjacentHTML("beforeend", html);`)).toEqual([1]);
    expect(rawHtmlLines(`<iframe srcDoc={article} />`)).toEqual([1]);
    expect(rawHtmlLines(`const run = new Function(code);`)).toEqual([1]);
    expect(rawHtmlLines(`eval(text);`)).toEqual([1]);
    expect(rawHtmlLines(`setTimeout("go()", 10);`)).toEqual([1]);
    expect(rawHtmlLines(`// never use dangerouslySetInnerHTML= here\nif (el.innerHTML === "") return;\nsetTimeout(() => go(), 10);\n<p>{post.content}</p>`)).toEqual([]);
  });

  it("the check can fail: Markdown that lets HTML through must clean it", () => {
    expect(rawMarkdownIsCleaned(`rehypePlugins={[rehypeRaw]}`)).toBe(false);
    expect(rawMarkdownIsCleaned(`rehypePlugins={[rehypeRaw, rehypeSanitizeStyles]}`)).toBe(false);
    expect(rawMarkdownIsCleaned(`rehypePlugins={[rehypeRaw, [rehypeSanitize, schema], rehypeSanitizeStyles]}`)).toBe(true);
    expect(rawMarkdownIsCleaned(`remarkPlugins={[remarkGfm]}`)).toBe(true);
  });

  it("the check can fail: it reads the production script rule and sees a loosened one", () => {
    const loose = `const scriptSources = process.env.NODE_ENV === "production"\n  ? ["'self'", "'unsafe-inline'"]\n  : ["'self'"];`;
    expect(productionScriptSources(loose)).toContain("unsafe-inline");
    expect(productionScriptSources("const other = 1;")).toBeNull();
  });

  it("only the listed files write HTML into the page, and no more often than listed", () => {
    const found: Record<string, number> = {};
    for (const f of files(SRC)) {
      const n = rawHtmlLines(readFileSync(f, "utf8")).length;
      if (n) found[path.relative(SRC, f)] = n;
    }
    const over = Object.entries(found).filter(([f, n]) => n > (ALLOWED[f] ?? 0)).map(([f, n]) => `${f}: ${n} (allowed ${ALLOWED[f] ?? 0})`);
    expect(over, "new raw HTML: draw text as text, or clean it and list it in ALLOWED").toEqual([]);
    // A number above the real count is room for a new one to land unnoticed.
    const slack = Object.entries(ALLOWED).filter(([f, n]) => (found[f] ?? 0) < n).map(([f, n]) => `${f}: ${found[f] ?? 0} (listed ${n})`);
    expect(slack, "lower the number in ALLOWED").toEqual([]);
  });

  it("every renderer that lets HTML through Markdown cleans it", () => {
    const dirty = files(SRC).filter((f) => !rawMarkdownIsCleaned(readFileSync(f, "utf8"))).map((f) => path.relative(SRC, f));
    expect(dirty).toEqual([]);
  });

  it("in production the browser runs only our own files and the build's own inline scripts", () => {
    const text = readFileSync(SERVER_INDEX, "utf8");
    const prod = productionScriptSources(text);
    expect(prod, "the production script rule moved: point this test at it").not.toBeNull();
    expect(prod).toContain("'self'");
    expect(prod).not.toMatch(/unsafe-inline|unsafe-eval|unsafe-hashes|https?:|\*|data:|blob:/);
    // Scripts written into an element's attributes (onerror, onclick) stay off:
    // helmet sends script-src-attr 'none' unless someone sets it.
    expect(text).not.toMatch(/scriptSrcAttr|script-src-attr/);
    expect(text).not.toMatch(/useDefaults:\s*false/);
  });
});
