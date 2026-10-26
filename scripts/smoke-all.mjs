/**
 * รัน smoke ทุกชุดเรียงกันทีละชุด แล้วสรุปท้ายว่าชุดไหนพัง
 *
 * รายชื่อชุดอ่านจาก `package.json` (ทุกสคริปต์ที่ขึ้นต้นด้วย `smoke:`) — เพิ่มชุดใหม่แล้วไม่ต้องมาแก้ไฟล์นี้
 * · รันทีละชุดโดยตั้งใจ ไม่รันขนาน เพราะหลายชุดใช้ฐาน dev ก้อนเดียวกัน (โต๊ะ/กะ/สาขาเดียวกัน) แล้วจะชนกันเอง
 * · ต้อง `npm run db:up` และ seed ฐานก่อน
 *
 *   npm run smoke:all                 ทุกชุด
 *   npm run smoke:all -- bill shift   เฉพาะชุดที่ชื่อมีคำเหล่านี้
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const scripts = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).scripts;
const filters = process.argv.slice(2);

const suites = Object.keys(scripts).filter(
  (name) =>
    name.startsWith("smoke:") &&
    name !== "smoke:all" &&
    (filters.length === 0 || filters.some((word) => name.includes(word))),
);

const failed = [];
const started = Date.now();

for (const suite of suites) {
  const t0 = Date.now();
  // shell: true เพราะบน Windows คำสั่งคือ npm.cmd
  const result = spawnSync("npm", ["run", "-s", suite], { shell: true, encoding: "utf8" });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const ok = result.status === 0;
  // บรรทัดสรุปของแต่ละชุดหน้าตาไม่เหมือนกัน ("รวม N เคส" / "N passed") · ชุดเก่าบางชุดไม่พิมพ์สรุป = เว้นว่าง
  const summary =
    output
      .split(/\r?\n/)
      .filter((line) => /รวม \d+ เคส|\d+ passed/.test(line))
      .pop()
      ?.trim() ?? "";

  console.log(`${ok ? "PASS" : "FAIL"}  ${suite.padEnd(24)} ${((Date.now() - t0) / 1000).toFixed(1)}s  ${summary}`);

  if (!ok) {
    failed.push(suite);
    // ชุดที่พังพิมพ์ท้าย output ให้ดูเลยโดยไม่ต้องรันซ้ำ
    console.log(output.split(/\r?\n/).slice(-25).join("\n"));
  }
}

console.log(
  `\n${suites.length - failed.length}/${suites.length} ชุดผ่าน · ${((Date.now() - started) / 1000).toFixed(0)}s` +
    (failed.length > 0 ? ` · พัง: ${failed.join(", ")}` : ""),
);

process.exit(failed.length > 0 ? 1 : 0);
