# FiiO K11 R2R

Reverse-engineering notes and a cross-platform firmware updater for the
**FiiO K11 R2R** DAC/amp. FiiO ships firmware updates as a Windows-only tool;
this repo documents how it works and provides a browser-based flasher that runs
anywhere Chromium does.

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

## Safety

The flasher writes only the application region; the 32 KB bootloader is never
touched, so a bad flash is recoverable by re-entering upgrade mode. Firmware
`.hex` files are **not** redistributed here — use the official FiiO release for
your unit.

> Not affiliated with or endorsed by FiiO.
