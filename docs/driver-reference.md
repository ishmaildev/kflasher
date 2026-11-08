# FiiO USB Audio Driver Reference

Technical reference for the **FiiO USB audio driver** as distributed for the
FiiO K11 R2R DAC/amp. The FiiO driver is a rebranded build of the **Thesycon
TUSBAudio** driver; this document describes its components, the devices it
supports, the host-side control API it exposes (`TUSBAUDIO_API`), the audio
formats the hardware accepts, the control-panel surface, and how volume maps to
hardware.

Documented against **driver 5.74.2.15341 (2025-07-04)**, device **FiiO K11 R2R**
(`USB\VID_2972&PID_0099`), on Windows.

---

## Contents

- [Overview](#overview)
- [Installed components](#installed-components)
- [Supported devices & USB IDs](#supported-devices--usb-ids)
- [Identifiers](#identifiers)
- [Control API (`TUSBAUDIO_API`)](#control-api-tusbaudio_api)
  - [Call flow](#call-flow)
  - [Call reference by transport](#call-reference-by-transport)
- [Supported audio formats](#supported-audio-formats)
- [Control-panel surface](#control-panel-surface)
- [Volume control behavior](#volume-control-behavior)
- [Verified by USB capture](#verified-by-usb-capture)
- [Reading state without the SDK (Core Audio)](#reading-state-without-the-sdk-core-audio)
- [Device characteristics](#device-characteristics)
- [Limitations](#limitations)

---

## Overview

The FiiO driver is not a bare USB Audio Class (UAC) driver. It is the Thesycon
TUSBAudio stack, which adds:

- A **control API** (`fiio_usbaudioapi_x64.dll`, exporting `TUSBAUDIO_*`) for
  host applications to query and control the device.
- A **raw USB control-transfer primitive** (`TUSBAUDIO_ClassVendorRequestIn/Out`)
  for arbitrary vendor requests to the device.
- An **ASIO** driver and a **control-panel** application.

Two integration paths exist:

| Path | Interface | Requirement |
|------|-----------|-------------|
| Vendor API | `TUSBAUDIO_API` (the DLL) | Thesycon TUSBAudio SDK header (`TUSBAudioApi.h`), not shipped with the driver |
| Windows Core Audio | `IAudioEndpointVolume` / `IAudioClient` | None — built into Windows |

---

## Installed components

Location: `C:\Program Files\FiiO\FiiO_Driver\x64`

| File | Role |
|------|------|
| `fiio_usbaudio.sys` | Main USB-audio class driver |
| `fiio_usbaudioks.sys` | Kernel-streaming filter |
| `fiio_usbaudioapi_x64.dll` | Control API DLL (`TUSBAUDIO_API`) |
| `fiio_usbaudioasio_x64.dll` | ASIO driver |
| `FiiOCplApp.exe` | Control-panel app (built on the API DLL) |
| `custom.ini`, `FiiOCplApp.xml` | Driver / control-panel configuration |
| `fiio_usbaudio.inf`, `fiio_usbaudioks.inf` | Install manifests |

---

## Supported devices & USB IDs

The driver installs for USB vendor ID **`2972`** (FiiO). `fiio_usbaudio.inf`
binds roughly **130 product IDs** across the range `PID_0001`–`PID_0157` (not
contiguous — there are gaps), i.e. a single driver package covers FiiO's entire
USB-audio lineup rather than one model.

| Item | Value |
|------|-------|
| USB vendor ID | `2972` (FiiO) |
| PID range in INF | `0001`–`0157`, ~130 IDs, with gaps |
| This device (K11 R2R) | `USB\VID_2972&PID_0099` |
| Custom enumerator | `TUSBAUDIO_ENUM\VID_2972&PID_0099&KS` |
| Driver version | `5.74.2.15341`, dated `2025-07-04` |

The device appears twice in PnP: once on the standard USB node
(`USB\VID_2972&PID_0099`) and once under the driver's private kernel-streaming
enumerator (`TUSBAUDIO_ENUM\…&KS`), which is how the control API locates it.

---

## Identifiers

From `custom.ini` and `FiiOCplApp.xml`:

```ini
Driver interface GUID : {167E584E-F108-451D-99C9-12A16696681B}
ASIO driver GUID      : {6B3BA606-8664-4426-8994-0F1E6FE6199F}
ASIO display name     : "FiiO ASIO Driver"
Driver version        : 5.74.2
```

The **driver interface GUID** identifies the driver to the API; pass it to
locate and open the device.

---

## Control API (`TUSBAUDIO_API`)

`fiio_usbaudioapi_x64.dll` exports ~70 `TUSBAUDIO_*` functions. A host
application links against the DLL and supplies the Thesycon TUSBAudio SDK header
(`TUSBAudioApi.h`) for signatures and status codes. The header is **not**
included in the driver distribution.

### Call flow

```c
TUSBAUDIO_EnumerateDevices(&INTERFACE_GUID, &count);
TUSBAUDIO_OpenDeviceByIndex(0, &handle);
    // raw control transfer (SETUP packet) to the device:
    TUSBAUDIO_ClassVendorRequestOut(handle, bmRequestType, bRequest,
                                    wValue, wIndex, buf, len, ...);
TUSBAUDIO_CloseDevice(handle);
```

### Call reference by transport

Only a subset of the exports generate USB bus traffic. The rest read cached
descriptors, PnP/registry identity, or driver state.

**Device transactions (packets on the USB bus)**

| Function(s) | Purpose |
|-------------|---------|
| `ClassVendorRequestIn` / `ClassVendorRequestOut` | Raw SETUP control transfers — the primitive all device access builds on |
| `AudioControlRequestGet` / `AudioControlRequestSet` | UAC class requests (feature units, clock entities) |
| `SetVolume` / `SetMute` | Feature-unit `SET_CUR` |
| `GetDspProperty` / `SetDspProperty` | Vendor DSP control (filters, gain) |
| `SetSampleRate`, `SetCurrentClockSource`, `SetCurrentStreamFormat` | Clock / endpoint / alt-setting |
| `GetClockSourceStatus` | Clock-valid bit (`GET_CUR`) |
| `EnablePeakMeters` / `GetPeakMeters` / `DisablePeakMeters` | Level metering |
| `StartDfuDownload` / `StartDfuUpload` / `GetDfuStatus` / `StartDfuRevertToFactoryImage` / `EndDfuProc` | Firmware (DFU) |

**Live state, usually served from the driver cache** (often no fresh transfer)

`GetVolume`, `GetMute`, `GetCurrentSampleRate`, `GetCurrentClockSource`,
`GetCurrentStreamFormat`, `GetDeviceUsbMode`, `ReadDeviceNotification`.

**Cached descriptors (captured at enumeration, no live traffic)**

`GetUsbConfigDescriptor`, `GetUsbStringDescriptorString`, `GetCustomString`,
`GetExtendedInfo`, `GetSupportedSampleRates`, `GetSupportedClockSources`,
`GetSupportedStreamFormats`, `GetStreamChannelCount/Ids`, `GetVolumeMuteInfo`,
`GetChannelInfo/Properties`.

**Host / driver-side only (never reach the device)**

`EnumerateDevices`, `GetDeviceCount`, `OpenDeviceBy*`, `CloseDevice`,
`GetApiVersion`, `CheckApiVersion`, `GetDriverInfo`, `GetClientInfo`, all
`*ASIO*`, `Register/UnregisterPnpNotification`, `Query*Statistics`,
`ResetDriverStatistics`, `GetControlPanelOptions`, `SetHwChannelHiddenFlags`,
`Get/SetDeviceStreamingMode`, `SetSoundDeviceProfile`,
`SetVirtualSoundDeviceProfile`, the firmware-image-in-memory calls
(`GetFirmwareImage(Size)`, `LoadFirmwareImageFrom*`, `UnloadFirmwareImage`),
`StatusCodeStringA/W`.

> General-purpose device access goes through `ClassVendorRequestIn/Out` and
> `AudioControlRequestGet/Set`; the Set-family and DSP calls route through them.
> A USB capture (below) confirms volume/mute as `SET_CUR` on the bus and shows
> the host issuing `GET_CUR` readbacks after each change.

---

## Supported audio formats

PCM formats accepted by the K11 R2R in **WASAPI exclusive mode**, probed with
`IAudioClient::IsFormatSupported` (stereo, `WAVE_FORMAT_EXTENSIBLE` / PCM):

| Sample rate | 16-bit | 24-bit | 32-bit |
|------------:|:------:|:------:|:------:|
| 44.1 kHz | ✅ | ✅ | ✅ |
| 48 kHz | ✅ | ✅ | ✅ |
| 88.2 kHz | ✅ | ✅ | ✅ |
| 96 kHz | ✅ | ✅ | ✅ |
| 176.4 kHz | ✅ | ✅ | ✅ |
| 192 kHz | ✅ | ✅ | ✅ |
| 352.8 kHz | ✅ | ✅ | ✅ |
| 384 kHz | ✅ | ✅ | ✅ |
| 705.6 kHz | ❌ | ❌ | ❌ |
| 768 kHz | ❌ | ❌ | ❌ |

- **Maximum PCM: 384 kHz**, all three bit depths (16 / 24 / 32).
- 24-bit is accepted in both a packed 24-bit container and a 24-in-32 container.
- **DSD is out of scope for this probe** — WASAPI cannot express native DSD;
  DSD-over-PCM (DoP) would appear as high-rate PCM (DoP64 ≈ 176.4 kHz,
  DoP128 ≈ 352.8 kHz, both within the supported range above).
- These are the rates the device *accepts* for a stream; the active rate in
  shared mode is whatever Windows is mixing to (see
  [Device characteristics](#device-characteristics)).

---

## Control-panel surface

`FiiOCplApp.exe` is the stock Thesycon TUSBAudio control panel. From
`FiiOCplApp.xml` and the string tables (`FiiOCplApp.strings/en.txt`), it exposes
these pages:

| Page | Purpose |
|------|---------|
| Status | Current sample rate, serial number |
| Options | Driver options |
| Stream Formats | Advertised stream formats |
| Sample Rate | Current / selectable sample rate |
| Clock Source | Clock selection + validity (`stable` / `not valid`) |
| ASIO Device | ASIO device selection |
| Buffer Settings | ASIO buffer size (in samples), Safe Mode |
| Volume | Endpoint volume / mute |
| Info | Manufacturer, product, VID/PID, revision, serial |
| About | Driver version (`5.74.2`) |

**Notable:** there is **no DSP, digital-filter, or gain page**. The control
panel is standard UAC/ASIO plumbing only. The K11 R2R's digital-filter choice,
gain mode, and output routing are set on the **device hardware** (front
knob/menu), not through the driver — consistent with there being no desktop FiiO
app for this unit.

---

## Volume control behavior

Volume on this device is **hardware-backed**. Windows reports
`ENDPOINT_HARDWARE_SUPPORT_VOLUME` via
`IAudioEndpointVolume::QueryHardwareSupport`, meaning the Windows volume control
is bound to the device's UAC volume feature unit rather than applied as a
software mixer gain.

Consequences:

- **Setting volume writes the device.** A volume change sends a UAC `SET_CUR`
  over USB; the DAC updates its internal digital volume register. The Windows
  slider mirrors that hardware value, so the two always agree. A
  `TUSBAUDIO_SetVolume` call targets the same feature unit.
- **This is not the physical knob.** The feature-unit volume is a digital stage
  inside the DAC (64 steps, −63…0 dB). The front knob is a separate downstream
  stage (~112 steps) and cannot be moved by software.
- **Bus unit vs. hardware grid.** The host sends volume in UAC2 units of 1/256 dB
  (signed 16-bit — see [Verified by USB capture](#verified-by-usb-capture)), but
  the DAC quantizes to its 64-step, 1 dB grid. So sub-dB requests snap to the
  nearest step (e.g. −3.0 and −3.4 dB land on the same −3 dB step); the captured
  writes are whole-dB only because Windows stepped the slider on that same grid.
- **Attenuation below 0 dB is digital.** Values under 0 dB discard resolution
  (quieter, slightly reduced effective bit depth). Keeping the USB/software
  volume at 0 dB and using the knob avoids this.

---

## Verified by USB capture

The volume/mute path was confirmed on the wire with **USBPcap** (capturing the
device's root hub) while driving `IAudioEndpointVolume`, decoded with `tshark`.
The K11 R2R enumerated as USB device address 1 (`VID_2972 & PID_0099`).

**Volume and mute are real USB transactions.** Each change is a UAC2 class
request on endpoint 0 (`URB_FUNCTION_CLASS_INTERFACE`):

- `bmRequestType = 0x21` (host→device, class, interface), `bRequest = CUR (0x01)`
- Target: **AudioControl interface 1, Feature Unit entity ID 10** (`wIndex = 0x0A01`)
- **Volume:** control selector `0x02` (VOLUME), sent per channel (channel 1 and
  channel 2), `wLength = 2`, value = signed 16-bit in **1/256 dB**.
- **Mute:** control selector `0x01` (MUTE), `wLength = 1`, value `01`/`00`.

Observed volume writes (Windows scalar → value on the bus):

| Windows volume | Bytes (LE) | Decoded |
|---------------:|:----------:|--------:|
| 80 % | `00 FD` | −3.00 dB |
| 50 % | `00 F6` | −10.00 dB |
| 20 % | `00 E8` | −24.00 dB |
| 100 % | `00 00` | 0.00 dB |

Other observations:

- **After each change the host issues a `GET_CUR` readback** (`bmRequestType =
  0xA1`) ≈1 s later — so the `Get*` family does reach the bus, at least when
  prompted by a change.
- **No vendor requests.** Request tally for the device during the session:
  `0x80` (GET_DESCRIPTOR) ×2, `0x00` (SET_CONFIGURATION) ×1, `0x21` ×10,
  `0xA1` ×10, vendor (`0x40`/`0xC0`) **×0**. Volume and mute use standard USB
  Audio Class control, **not** proprietary FiiO opcodes.

**Scope:** this capture exercised only volume and mute. The sample-rate,
clock-source, DSP, and firmware paths were not triggered, so whether any of those
use vendor requests remains unverified.

---

## Reading state without the SDK (Core Audio)

Without the Thesycon header, device state can be read through the Windows Core
Audio endpoint, which reflects the same UAC feature unit:

- `IMMDeviceEnumerator` → enumerate active render endpoints
- `IAudioEndpointVolume` → volume, mute, `QueryHardwareSupport`, `GetVolumeRange`
- `IAudioClient::GetMixFormat` → current shared-mode sample rate / bit depth
- `IAudioClient::IsFormatSupported` (exclusive) → supported format matrix

Note that `GetMixFormat` returns the shared-mode mix format (what the Windows
audio engine feeds the DAC), not the device's maximum capability and not the
rate negotiated during exclusive/ASIO playback.

---

## Device characteristics

Observed for the FiiO K11 R2R under driver 5.74.2.15341:

| Property | Value |
|----------|-------|
| Endpoint name | `Speakers (4- FiiO K11 R2R)` |
| USB ID | `VID_2972 & PID_0099` |
| UAC Feature Unit entity ID | 10 (AudioControl interface 1) |
| Volume units on the bus | signed 16-bit, 1/256 dB (UAC2) |
| Hardware volume support | Yes |
| Hardware mute support | Yes |
| Hardware peak meter | No |
| Volume range | −63.0 … 0.0 dB, 1.0 dB step (64 steps) |
| Channels | 2 |
| Max PCM | 384 kHz, up to 32-bit |
| Shared-mode mix format | 48 000 Hz, 32-bit float, stereo |

---

## Limitations

- The Thesycon TUSBAudio SDK header (`TUSBAudioApi.h`) is required to call the
  API directly and is not part of the driver distribution.
- No desktop FiiO control application ships for the K11 (the phone "FiiO
  Control" app targets the portable KA11). Volume and mute were confirmed to use
  standard UAC with no vendor requests (see [Verified by USB
  capture](#verified-by-usb-capture)), but the sample-rate, clock, DSP, and
  firmware paths were not exercised — any proprietary vendor opcodes there remain
  undocumented and would need a capture while those actions run.
- The format matrix covers PCM only; native DSD cannot be probed via WASAPI.
- True device-side sample rate / clock during exclusive or ASIO playback is only
  available through the API (`TUSBAUDIO_GetCurrentSampleRate`,
  `GetCurrentClockSource`), not through the Core Audio shared-mode mix format.
- The INF PID range lists what the *driver* binds to, not which models are
  commercially released; a PID being present does not confirm a shipping product.
