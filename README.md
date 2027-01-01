# FiiO K11 R2R

Reverse-engineering notes and a cross-platform firmware updater for the
**FiiO K11 R2R** DAC/amp. FiiO ships firmware updates as a Windows-only tool;
this repo documents how it works and provides a browser-based flasher for desktop
Chromium browsers (Chrome, Edge, Brave, Opera).

**▶ Live flasher: [kflasher.ishmail.dev](https://kflasher.ishmail.dev)**

## Layout

| Folder                   | What                                                           |
| ------------------------ | -------------------------------------------------------------- |
| [`docs/`](docs)          | Protocol & driver documentation                                |
| [`web/`](web)            | Kflasher — browser firmware updater (WebHID)                   |

### `docs/`

- [`protocol.md`](docs/protocol.md) — the **GD32 USB HID IAP** flashing protocol,
  reverse-engineered from FiiO's updater and confirmed byte-for-byte against a
  USB capture of the official tool.
- [`driver-reference.md`](docs/driver-reference.md) — the FiiO USB audio driver
  (a rebranded Thesycon TUSBAudio build): components, device IDs, and the
  control surface, with capture-verified findings.

### `web/`

**Kflasher** flashes K11 firmware from a Chromium browser over WebHID — no
install, no driver. Hosted at **[kflasher.ishmail.dev](https://kflasher.ishmail.dev)**.
See [`web/README.md`](web/README.md) for use, build, and deploy.

## Status

- The protocol has flashed firmware **M79** onto a real K11 R2R, using a
  command-line client on Windows.
- The browser flasher sends the same commands and is tested against a simulated
  device, but **hasn't been confirmed on real hardware yet**. Linux and macOS are
  untested too. Reports are welcome in the issues.

## Safety

Flash at your own risk. This is for the **K11 R2R only**, not the regular K11.
The flasher writes only the application region and leaves the 32 KB bootloader
alone, so a failed flash should be recoverable from upgrade mode. Firmware
`.hex` files are **not** redistributed here — use the official FiiO release for
your unit.

## License

[MIT](LICENSE)

> Not affiliated with or endorsed by FiiO.
