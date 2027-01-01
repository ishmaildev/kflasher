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
4. Download the official firmware with the button on the page, then drop the zip
   onto it. You can also load your own `.hex`.
5. Confirm and flash. It takes about two minutes.
6. When it's done, short-press the K11's knob → **Y** to restart.

WebHID needs a **secure context** — serve over `https://` or `http://localhost`.
Opening `index.html` as a `file://` URL will not work.

### Linux

Linux usually blocks browsers from opening USB HID devices. If the page finds the
K11 but can't open it, add a udev rule for the K11's upgrade mode:

```bash
echo 'KERNEL=="hidraw*", ATTRS{idVendor}=="28e9", ATTRS{idProduct}=="028b", MODE="0660", TAG+="uaccess"' | sudo tee /etc/udev/rules.d/70-fiio-k11.rules
sudo udevadm control --reload-rules && sudo udevadm trigger
```

Then unplug the K11, plug it back in, and enter upgrade mode again. Snap and
Flatpak browsers may still be blocked by their sandbox.

## If something goes wrong

Every error on the page comes with a **Copy report** button. Paste the report into a
[new issue](https://github.com/ishmaildev/kflasher/issues/new?template=flash-error.yml).
It contains the error, your browser version, the firmware file's name and
fingerprint, and the recent log.

## Safety

- Flashing writes only the application region (`0x08008000` and up). The
  bootloader is left intact, so a failed flash should be recoverable by
  re-entering upgrade mode and flashing a known-good `.hex`.
- Before erasing, the page checks that the K11 answers with the expected app base.
- Files that are damaged, incomplete, or not bootable are rejected.
- Official firmware is recognised by its SHA-256 (currently **M79**). Anything else
  can still be flashed after a warning, but the page can't tell which model it's
  for, so make sure it's for the K11 R2R.
- The page never jumps to the new firmware by itself; you restart from the knob.
- The live site uses Cloudflare's cookieless page analytics and Google Fonts.
  Firmware files are never uploaded.
- Firmware is **not** redistributed here. The download button links to FiiO's own
  server.

## Build & deploy

`styles.css` is a **production Tailwind build** from `src/input.css` (not the
Play CDN). Build locally:

```bash
npm install
npm run build        # writes styles.css (gitignored)
npm test             # parser and flash flow against a simulated K11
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
| `test.mjs`          | tests for the page's script (Node, no dependencies) |
| `_headers`          | Cloudflare Pages response headers               |
| `og.png`            | Open Graph preview image                        |
