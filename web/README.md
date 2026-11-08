# Kflasher — Browser Firmware Updater

Flashes FiiO K11 R2R firmware straight from a Chromium browser over
[WebHID](https://developer.mozilla.org/docs/Web/API/WebHID_API). No install, no
driver — the page talks to the device's GD32 USB HID IAP bootloader directly.
The protocol it speaks is documented in [`../docs/protocol.md`](../docs/protocol.md).

Live at **[kflasher.ishmail.dev](https://kflasher.ishmail.dev)**.

## Use it

1. Open [kflasher.ishmail.dev](https://kflasher.ishmail.dev) in **Chrome, Edge, or
   another Chromium browser** (WebHID is not in Firefox or Safari).
2. Put the K11 into upgrade mode so it enumerates as **GD32 USB IAP in FS Mode**
   (VID `0x28E9`, PID `0x028B`).
3. Click **Connect**, pick the device in the browser prompt.
4. Load a firmware `.hex`, confirm, flash. The page erases the app region, writes
   62 bytes per HID report, and reports progress; the 32 KB bootloader at
   `0x08000000` is never touched.

WebHID needs a **secure context** — serve over `https://` or `http://localhost`.
Opening `index.html` as a `file://` URL will not work.

## Safety

- Flashing writes only the application region (`0x08008000` and up). The
  bootloader is left intact, so a bad flash is recoverable by re-entering
  upgrade mode and flashing a known-good `.hex`.
- The page never jumps to the new firmware automatically — the device is left in
  the bootloader after writing. Power-cycle to boot the new image.
- Firmware `.hex` files are **not** redistributed here. Use the official FiiO
  release for your unit.

## Build & deploy

`styles.css` is a **production Tailwind build** from `src/input.css` (not the
Play CDN). Build locally:

```bash
npm install
npm run build        # writes styles.css (gitignored)
```

`styles.css` and `node_modules/` are gitignored; the build regenerates them.

For Cloudflare Pages (Git integration):

| Setting                 | Value                                    |
| ----------------------- | ---------------------------------------- |
| Build command           | `cd web && npm install && npm run build` |
| Build output directory  | `web`                                    |

CF serves everything in `web/` (`index.html`, built `styles.css`, `og.png`,
`_headers`). `_headers` sets `X-Content-Type-Options: nosniff` and a
`Referrer-Policy`.

## Files

| Path                | What                                            |
| ------------------- | ----------------------------------------------- |
| `index.html`        | the whole flasher — markup, Tailwind, WebHID logic |
| `src/input.css`     | Tailwind source (theme tokens, components)      |
| `tailwind.config.js`| Tailwind config (content, colors, fonts)        |
| `package.json`      | build/watch scripts                             |
| `_headers`          | Cloudflare Pages response headers               |
| `og.png`            | Open Graph preview image                        |
