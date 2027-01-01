// Runs the page's real script against a stub DOM and a simulated K11 bootloader.
//   node test.mjs [official firmware .hex or .zip]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { deflateRawSync } from "node:zlib";
import { createHash } from "node:crypto";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const source = html.match(/<script>\s*("use strict"[\s\S]*?)<\/script>/)[1];
const BASE = 0x08008000, SIZE = 192912; // same size as M79

class El {
  constructor(id) {
    this.id = id; this.textContent = id?.startsWith("g-") ? "1" : ""; this.className = ""; this.hidden = false;
    this.dataset = {}; this.style = {}; this.children = []; const c = new Set();
    this.classList = { add: (...x) => x.forEach(v => c.add(v)), remove: (...x) => x.forEach(v => c.delete(v)),
      toggle: (v, on = !c.has(v)) => (on ? c.add(v) : c.delete(v)), contains: v => c.has(v) };
  }
  append(...x) { this.children.push(...x); } appendChild(x) { this.children.push(x); }
  replaceChildren(...x) { this.children = x; } addEventListener() {} after(x) { x.anchor = this.id; }
  get text() { return this.textContent + this.children.map(c => c.text).join(" "); }
}

function page({ ua = "Windows", open, picked = true, noClipboard, ...sim } = {}) {
  let copied = null;
  const els = {}, on = {}, doc = { title: "Kflasher", getElementById: id => (els[id] ??= new El(id)), createElement: () => new El() };
  const k11 = { vendorId: 0x28e9, productId: 0x028b, opened: false, collections: [{ outputReports: [{ reportId: 1 }] }],
    cmds: [], flash: [], size: 0, pages: 0, async open() { if (open) throw new Error(open); this.opened = true; }, async close() { this.opened = false; },
    reply(bytes, now) { const b = new Uint8Array(16); b.set(bytes);
      const send = () => this.oninputreport({ reportId: 2, data: new DataView(b.buffer) }); now ? send() : setTimeout(send, 1); },
    async sendReport(id, p) {
      assert.equal(id, 1); assert.equal(p.length, 63);
      if (sim.dropAt && this.flash.length >= sim.dropAt) { await ctx.disconnect(); throw new Error("Failed to write the report."); }
      if (p[0] !== 3) this.cmds.push(Buffer.from(p.slice(0, 10)).toString("hex"));
      if (p[0] === 5 && !sim.mute) this.reply(sim.base ?? [0, 0x80, 0, 8]);
      if (p[0] === 1 && !sim.mute) this.reply([9, 9]);
      if (p[0] === 2) { const v = new DataView(p.buffer, p.byteOffset); this.pages = p[5]; this.size = v.getUint32(6, true); this.reply([sim.eraseFail ? 0xee : 1]); }
      if (p[0] === 3) { this.flash.push(...p.slice(1)); if (this.flash.length >= this.size) this.reply([sim.writeFail ? 0xee : 2], sim.fastAck); }
    } };
  const ctx = vm.createContext({ document: doc, setTimeout, clearTimeout, TextDecoder, Blob, DecompressionStream, crypto: globalThis.crypto, location: {}, addEventListener: (type, fn) => { on[type] = fn; },
    getSelection: () => ({ selectAllChildren() {} }),
    navigator: { userAgent: ua, clipboard: { writeText: async t => { if (noClipboard) throw new Error("denied"); copied = t; } }, hid: { getDevices: async () => [], requestDevice: async () => (picked ? [k11] : []), addEventListener() {} } } });
  vm.runInContext(source, ctx);
  const get = id => doc.getElementById(id);
  const leaving = () => { let blocked = false; on.beforeunload({ preventDefault() { blocked = true; } }); return blocked; };
  return { ctx, k11, get, doc, leaving, copied: () => copied, v: x => vm.runInContext(x, ctx), load: (data, name = "k11R2R_app1_m79.hex") => { const b = Uint8Array.from(Buffer.from(data, "latin1"));
      return ctx.loadFile({ name, size: b.length, arrayBuffer: async () => b.buffer }); } };
}

const line = (addr, type, bytes) => { const b = [bytes.length, addr >> 8 & 255, addr & 255, type, ...bytes];
  return ":" + Buffer.from([...b, -b.reduce((a, x) => a + x, 0) & 255]).toString("hex").toUpperCase(); };
function toHex(img, start = BASE) {
  const out = []; let hi = -1;
  for (let o = 0; o < img.length; o += 16) { const a = start + o;
    if (a >>> 16 !== hi) { hi = a >>> 16; out.push(line(0, 4, [hi >> 8, hi & 255])); }
    out.push(line(a & 0xffff, 0, [...img.slice(o, o + 16)])); }
  return [...out, line(0, 5, [8, 0, 0x81, 0xe1]), ":00000001FF", ""].join("\r\n");
}
function zip(files, { method = 8, flags = 0 } = {}) {
  const parts = [], dir = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), raw = Buffer.from(text), d = method === 8 ? deflateRawSync(raw) : raw;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(flags, 8); c.writeUInt16LE(method, 10);
    c.writeUInt32LE(d.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, d); dir.push(c, n); at += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0);
  e.writeUInt16LE(dir.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, cd, e]);
}
const image = Uint8Array.from({ length: SIZE }, (_, i) => i * 7 & 255);
image.set([0x10, 0xb4, 0, 0x20, 0xe1, 0x81, 0, 8]);
const good = toHex(image);

const ready = async opts => { const p = page(opts); await p.ctx.connect(); await p.load(good); p.ctx.goStep(3); return p; };
const tests = {
  async "flashes a full-size image exactly"() {
    const p = await ready(); p.ctx.flashIntent(); await p.ctx.doFlash();
    assert.deepEqual(p.k11.cmds, ["05000000000000000000", "02008000085f90f10200"]); // as captured from FiiO's tool
    assert.equal(p.k11.pages, 95); assert.deepEqual(Uint8Array.from(p.k11.flash.slice(0, SIZE)), image);
    assert.match(p.get("status").textContent, /^Done/); assert.match(p.get("oledMain").textContent, /DONE/);
    await p.ctx.disconnect(); // the K11 restarts: the result must stay on screen
    assert.match(p.get("status").textContent, /^Done/); assert.equal(p.v("step"), 3);
  },
  async "warns before leaving only while flashing"() {
    for (const o of [{}, { writeFail: true }]) { const p = await ready(o); assert.equal(p.leaving(), false);
      const flash = p.ctx.doFlash(); assert.equal(p.leaving(), true); assert.match(p.doc.title, /don't close/);
      await flash; assert.equal(p.leaving(), false); assert.equal(p.doc.title, "Kflasher"); }
  },
  async "accepts a reply that arrives early"() { const p = await ready({ fastAck: true }); await p.ctx.doFlash(); assert.match(p.get("status").textContent, /^Done/); },
  async "never erases if the K11 is silent or answers wrongly"() {
    for (const o of [{ base: [0, 0, 0, 8] }, { mute: true }]) { const p = await ready(o); await p.ctx.doFlash();
      assert.deepEqual(p.k11.cmds.filter(c => c.startsWith("02")), []); assert.match(p.get("status").textContent, /Nothing was erased/); }
  },
  async "link check fails when the K11 is silent"() { const p = await ready({ mute: true }); await p.ctx.readInfo();
    assert.equal(p.get("g-info").dataset.state, "error"); assert.match(p.get("oledMain").textContent, /ERR/); },
  async "link check passes on a K11"() { const p = await ready(); await p.ctx.readInfo(); assert.match(p.get("oledMain").textContent, /LINK OK/); },
  async "reports erase, write and unplug failures and stays put"() {
    for (const o of [{ eraseFail: true }, { writeFail: true }, { dropAt: 60000 }]) { const p = await ready(o); await p.ctx.doFlash();
      assert.match(p.get("status").textContent, /^Flash failed.*upgrade mode/); assert.equal(p.v("step"), 3); assert.equal(p.get("again").hidden, false); }
  },
  async "rejects bad files and forgets the previous one"() {
    const l = good.split("\r\n"), other = Uint8Array.from(image); other.fill(0xaa, 0, 8);
    const bad = { "no end marker": l.slice(0, 6000).join("\n"), "cut mid-line": good.slice(0, 200001), "bad checksum": good.replace(":10801000", ":10801001"),
      "not hex": "PK\u0003\u0004", empty: "", "wrong address": toHex(image, 0x08000000), "not bootable": toHex(other), "too large": toHex(new Uint8Array(600000)) };
    const p = await ready();
    for (const [name, text] of Object.entries(bad)) { await p.load(good); assert.ok(p.v("firmware")); await p.load(text);
      assert.equal(p.v("firmware"), null, name); assert.match(p.get("fileMsg").textContent, /^Can't use/, name); assert.equal(p.get("flash").disabled, true); }
  },
  async "recognises official firmware and warns about anything else"() {
    const p = await ready(); p.ctx.flashIntent();
    assert.match(p.get("hexrows").text, /Not recognised/); assert.equal(p.get("confirmUnknown").hidden, false); // still allowed
    p.v(`KNOWN["${createHash("sha256").update(image).digest("hex")}"] = "M1"`); await p.load(good); p.ctx.flashIntent();
    assert.match(p.get("hexrows").text, /Official K11 R2R M1/); assert.equal(p.get("confirmUnknown").hidden, true);
  },
  async "loads the .hex out of a zip"() {
    const files = { "K11 R2R/": "", "K11 R2R/tool.exe": "MZ", "__MACOSX/._a.hex": "x", "K11 R2R/k11R2R_app1_m80.hex": good };
    for (const method of [0, 8]) { const p = await ready(); await p.load(zip(files, { method }), "fw.zip");
      assert.equal(p.get("fileMsg").textContent, ""); assert.deepEqual(Uint8Array.from(p.v("firmware").data), image); assert.match(p.get("hexrows").text, /k11R2R_app1_m80\.hex/); }
  },
  async "rejects bad zips"() {
    const ok = zip({ "a.hex": good }), flipped = Buffer.from(ok); flipped.fill(0xff, 200, 400);
    const bomb = zip({ "a.hex": ":".repeat(5e6) }), lying = Buffer.from(bomb); lying.writeUInt32LE(1000, lying.length - 22 - 51 + 24);
    const p = await ready();
    for (const [name, [data, why]] of Object.entries({ empty: [zip({ "readme.txt": "hi" }), /no \.hex/], several: [zip({ "a.hex": good, "b.hex": good }), /more than one/],
      encrypted: [zip({ "a.hex": good }, { flags: 1 }), /isn't supported/], truncated: [ok.subarray(0, ok.length - 60), /damaged/], corrupt: [flipped, /Can't use/],
      "header only": [Buffer.from("PK\x03\x04"), /damaged/], bomb: [bomb, /too large/], "lying size": [lying, /damaged/] })) {
      await p.load(good); await p.load(data, "x.zip"); assert.equal(p.v("firmware"), null, name); assert.match(p.get("fileMsg").textContent, why, name); assert.equal(p.v("busy"), false); }
  },
  async "offers a useful report for every error, and only then"() {
    const check = async (p, anchor, ...wanted) => { assert.equal(p.get("report").hidden, false, anchor); assert.equal(p.get("report").anchor, anchor);
      await p.ctx.copyReport(); assert.match(p.get("copyMsg").textContent, /Copied/); for (const w of wanted) assert.match(p.copied(), w); };
    let p = page({ open: "Failed to open the device." }); await p.ctx.connect(); await check(p, "linuxHelp", /where: +connecting/, /Failed to open the device/, /browser: +Windows/);
    p = await ready({ mute: true }); assert.equal(p.get("report").hidden, true); await p.ctx.readInfo(); await check(p, "inforows", /link check/, /didn't reply/);
    await p.load("junk", "bad.hex"); await check(p, "fileMsg", /loading bad\.hex/, /none loaded/); await p.load(good); assert.equal(p.get("report").hidden, true);
    p = await ready({ dropAt: 60000 }); p.get("log").textContent = ""; await p.ctx.doFlash();
    assert.match(p.get("status").textContent, /^Flash failed: lost contact with the K11\. /);
    await check(p, "status", /lost contact with the K11 \(Failed to write the report\.\)/, /flashing, \d+ of 192912 B sent/, /not recognised, k11R2R_app1_m79\.hex, 192912 B, sha256 [0-9a-f]{64}/, /cmd=2 \[0102008000085f90f10200/, /writes: +9\d\d sent/);
    assert.ok(p.copied().length < 5000, "report too long: " + p.copied().length);
    p = await ready({ noClipboard: true, writeFail: true }); await p.ctx.doFlash(); await p.ctx.copyReport();
    assert.match(p.get("copyMsg").textContent, /by hand/); assert.equal(p.get("reportDetails").open, true);
    p = await ready(); await p.ctx.doFlash(); assert.equal(p.get("report").hidden, true);
  },
  async "explains connection problems"() {
    let p = page({ picked: false }); await p.ctx.connect(); assert.match(p.get("connMsg").textContent, /No device selected/);
    p = page({ open: "Failed to open the device.", ua: "X11; Linux x86_64" }); await p.ctx.connect();
    assert.match(p.get("connMsg").textContent, /udev/); assert.equal(p.get("linuxHelp").hidden, false); assert.equal(p.v("device"), null);
  },
};
if (process.argv[2]) tests["accepts " + process.argv[2]] = async () => { const p = await ready(); await p.load(readFileSync(process.argv[2]), process.argv[2]); assert.ok(p.v("firmware")?.version, p.get("fileMsg").textContent || "not recognised"); };

const results = await Promise.allSettled(Object.values(tests).map(t => t()));
results.forEach((r, i) => console.log(r.status === "fulfilled" ? "ok  " : "FAIL", Object.keys(tests)[i], r.reason?.stack ?? ""));
process.exitCode = results.some(r => r.status === "rejected") ? 1 : 0;
