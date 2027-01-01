# GD32 USB HID IAP Protocol — FiiO K11 R2R

Reverse-engineered from `GD32_MCU_HID_IAP_Programmer.exe` (shipped in FiiO's
K11 R2R **M79** firmware package) by static decompilation (Ghidra via REA), then
**confirmed byte-for-byte against a USBPcap capture of the official tool flashing
M79** (see "Confirmed on hardware" below). This is the protocol FiiO's
Windows-only updater speaks; it is plain USB HID and reimplementable on
Linux/macOS/Windows with `hidapi`.

## Device identification (upgrade mode)

The DAC is put into upgrade mode on-device (menu → UPDATE → Y). It then
enumerates as a **USB HID** device. The tool finds it by:

- HID class enumeration (`SetupDiGetClassDevs` with the HID GUID).
- **Filter: `UsagePage == 0x01` AND `Usage == 0x00`** (`HidP_GetCaps`).
- **No VID/PID filter.** Matching devices are listed by **product string**
  (`HidD_GetProductString`); the user picks `"GD32 USB IAP in FS Mode"`.

For a cross-platform tool: match on `usage_page == 1 && usage == 0` and/or a
product string containing `"IAP"`/`"GD32"`. Confirmed on the real K11 R2R in
upgrade mode: **VID `0x28E9`, PID `0x028B`, product string `GD32 USB IAP in FS
Mode`, usage page 1 / usage 0**.

## Transport

- **USB HID**, interrupt OUT endpoint `0x01` (commands + data), interrupt IN
  endpoint `0x81` (responses).
- **Wire report = 64 bytes**: `[0]` = frame marker (`0x01` host→device), `[1]` =
  command, `[2..63]` = payload. Responses are `[0]` = `0x02` + data.
- With `hidapi` you pass a **65-byte** buffer (`OutputReportByteLength`; the
  leading byte is the report-ID byte hidapi consumes), so **write-data carries
  62 payload bytes per report** (64 − marker − cmd). Confirmed from capture.
- Send = `WriteFile` (overlapped), receive = `ReadFile` (overlapped);
  `IO_PENDING`/`IO_INCOMPLETE` treated as success. **`Sleep(200 ms)` between
  send and read.** `FlushFileBuffers` after writes.
- Unused tail bytes zero-padded to the full report length.

### OUT report (host → device)

| offset | field |
|-------|-------|
| 0 | report ID `0x01` |
| 1 | command |
| 2.. | payload (command-specific), zero-padded |

### IN report (device → host)

| offset | field |
|-------|-------|
| 0 | `0x02` (ACK/response marker) |
| 1.. | status / data |

## Commands (byte[1])

| cmd | name | request payload | response |
|----|------|-----------------|----------|
| `0x01` | get info A | — | `[0]=0x02`, 16 bytes @ `[1]` (boot/version ID) |
| `0x02` | **erase** | addr LE `[2:6]`, page count `[6]`, size LE `[7:11]` | `[0]=0x02, [1]=0x01` = OK |
| `0x03` | **write data** | firmware bytes `[2..63]`, **62 bytes** per report | *(none — streamed)* |
| `0x04` | **jump / leave IAP** | — | runs the application |
| `0x05` | get min write address | — | `[0]=0x02`, u32 LE @ `[1]` (`0x08008000` on the K11 R2R) |
| `0x06` | get info B | — | `[0]=0x02`, 16 bytes @ `[1]` (option/ID) — ⚠ **unanswered on the K11, see note** |
| *(read)* | final status | *(ReadFile only)* | `[0]=0x02, [1]=0x02` = success |

Notes:
- **Write data is sequential and unacknowledged per chunk.** The device writes
  from the address given to `erase`, auto-incrementing. Overall success is read
  once at the end (`02 02`).
- Erase `page count` = `ceil(size / 2048)` — the **page size is 2048 bytes**
  (confirmed: the official tool erased **95 pages** for the 192912-byte M79 app).
  `size` is the total byte length.
- **Do not send `0x06` (get info B) on the K11 R2R.** The device never answers
  it; the host's timed-out HID read then **halts the OUT endpoint**
  (`ERROR_IO_PENDING` / `0x3E5`), which jams the `erase` and `write` reports that
  follow and makes the flash fail until the device re-enters upgrade mode. `0x06`
  appears in the official tool, but the K11 leaves it unanswered — read identity
  with `0x05` + `0x01` only. (Seen on hardware from a Windows `hidapi` client.)

## Flash sequence

1. Put device in upgrade mode; open the HID device (UsagePage 1 / Usage 0, report ID 1).
2. `0x05` min write address, expect `0x08008000` (the official tool sends this
   right before erasing). `0x01` info is optional; **don't send `0x06`** (it hangs the
   OUT endpoint on the K11; see the note under Commands).
3. `0x02` **erase**(start = `0x08008000`, page count, size).
4. `0x03` **write data** — stream the firmware in `reportLen − 2` byte chunks.
5. Read **final status**, expect `02 02`.
6. Exit upgrade mode. The official tool sends **no** `0x04` jump; the user exits
   via the device menu (knob → Y → restart). `0x04` works but is optional.

## Firmware file

- **Intel HEX** (`k11R2R_app1_m79.hex`). App region **`0x08008000`–`0x08037190`**
  (~188 KB). GD32F103-class Cortex-M (reset vector/SP verified).
- **Bootloader (`0x08000000`–`0x08008000`, 32 KB) is never written.** A failed
  or interrupted app flash is re-flashable; FiiO's own note says the device
  re-enters upgrade mode on power loss. This is why the operation is hard to brick.

## Confirmed on hardware

Validated against a USBPcap capture of the official `GD32_MCU_HID_IAP_Programmer`
flashing M79 to a real K11 R2R:

- device: VID `0x28E9`, PID `0x028B`, `GD32 USB IAP in FS Mode`, usage 1/0.
- `cmd 5` → `0x08008000` (min write address = app base).
- `erase` = `01 02 | 00 80 00 08 | 5F | 90 F1 02 00` → addr `0x08008000`,
  **95 pages**, size 192912.
- `write` reports carry **62 data bytes**; first bytes `10 B4 00 20 E1 81 00 08`
  = initial SP `0x2000B410` + reset vector `0x080081E1` (the firmware's own
  vector table).
- final status `02 02` = success; no jump command in the official flow.

## Source functions (GD32_MCU_HID_IAP_Programmer.exe)

| function | role |
|----------|------|
| `FUN_00403f90` | download orchestrator (erase → program → status) |
| `FUN_00417d00` | HID enumerate + `HidP_GetCaps` + UsagePage/Usage filter |
| `FUN_00417fa0` | read a device's product string |
| `FUN_0042e740` / `FUN_0042e790` | `WriteFile` / `ReadFile` report I/O |
| `FUN_0042e820` | cmd `0x01` get info A |
| `FUN_0042ec60` | cmd `0x02` erase |
| `FUN_0042ee20` | cmd `0x03` write data |
| `FUN_00404e00` | cmd `0x04` jump / leave IAP |
| `FUN_0042eab0` | cmd `0x05` get min write address |
| `FUN_0042e960` | cmd `0x06` get info B |
| `FUN_0042ef00` | read final status (`02 02`) |
