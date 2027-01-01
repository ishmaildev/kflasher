// Runs the page's real script against a stub DOM and a simulated K11 bootloader.
//   node test.mjs [firmware.hex]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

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
  replaceChildren(...x) { this.children = x; } addEventListener() {}
  get text() { return this.textContent + this.children.map(c => c.text).join(" "); }
}

function page({ ua = "Windows", open, picked = true, ...sim } = {}) {
  const els = {}, doc = { getElementById: id => (els[id] ??= new El(id)), createElement: () => new El() };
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
  const ctx = vm.createContext({ document: doc, setTimeout, clearTimeout, location: {}, addEventListener() {},
    navigator: { userAgent: ua, hid: { getDevices: async () => [], requestDevice: async () => (picked ? [k11] : []), addEventListener() {} } } });
  vm.runInContext(source, ctx);
  const get = id => doc.getElementById(id);
  return { ctx, k11, get, v: x => vm.runInContext(x, ctx), load: (text, name = "k11R2R_app1_m79.hex") => ctx.loadHex({ name, text: async () => text }) };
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
  async "warns when the name isn't a K11 R2R file"() { const p = await ready(); await p.load(good, "k7_app.hex");
    assert.match(p.get("hexrows").text, /doesn't say K11 R2R/); p.ctx.flashIntent(); assert.equal(p.get("confirmName").hidden, false); },
  async "explains connection problems"() {
    let p = page({ picked: false }); await p.ctx.connect(); assert.match(p.get("connMsg").textContent, /No device selected/);
    p = page({ open: "Failed to open the device.", ua: "X11; Linux x86_64" }); await p.ctx.connect();
    assert.match(p.get("connMsg").textContent, /udev/); assert.equal(p.get("linuxHelp").hidden, false); assert.equal(p.v("device"), null);
  },
};
if (process.argv[2]) tests["accepts " + process.argv[2]] = async () => { const p = await ready(); await p.load(readFileSync(process.argv[2], "latin1")); assert.ok(p.v("firmware"), p.get("fileMsg").textContent); };

const results = await Promise.allSettled(Object.values(tests).map(t => t()));
results.forEach((r, i) => console.log(r.status === "fulfilled" ? "ok  " : "FAIL", Object.keys(tests)[i], r.reason?.stack ?? ""));
process.exitCode = results.some(r => r.status === "rejected") ? 1 : 0;
