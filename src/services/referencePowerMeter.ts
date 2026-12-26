import type { ConnectionState } from '../types/ergometer';

const CYCLING_POWER_SERVICE_UUID = 0x1818;
const CYCLING_POWER_MEASUREMENT_UUID = 0x2a63;
const CYCLING_POWER_CONTROL_POINT_UUID = 0x2a66;
const CYCLING_SPEED_CADENCE_SERVICE_UUID = 0x1816;
const CSC_MEASUREMENT_UUID = 0x2a5b;
const DEVICE_INFORMATION_SERVICE_UUID = 0x180a;
const BATTERY_SERVICE_UUID = 0x180f;

interface BLECharacteristicLike {
  value?: DataView;
  startNotifications(): Promise<BLECharacteristicLike>;
  stopNotifications(): Promise<BLECharacteristicLike>;
  writeValueWithResponse?(value: BufferSource): Promise<void>;
  writeValue?(value: BufferSource): Promise<void>;
  addEventListener(type: string, listener: (e: Event) => void): void;
  removeEventListener(type: string, listener: (e: Event) => void): void;
}

interface BLEServiceLike {
  getCharacteristic(uuid: number | string): Promise<BLECharacteristicLike>;
}

interface BLEGattServerLike {
  connected: boolean;
  connect(): Promise<BLEGattServerLike>;
  disconnect(): void;
  getPrimaryService(uuid: number | string): Promise<BLEServiceLike>;
}

interface BLEDeviceLike {
  id: string;
  name?: string;
  gatt?: BLEGattServerLike;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

interface WebBluetoothLike {
  requestDevice(options: {
    filters?: Array<{ services?: Array<number | string>; namePrefix?: string }>;
    optionalServices?: Array<number | string>;
    acceptAllDevices?: boolean;
  }): Promise<BLEDeviceLike>;
}

export interface ReferencePowerReading {
  powerW: number;
  cadenceRpm: number | null;
  pedalBalancePct: number | null;
  packetCount: number;
  isStale: boolean;
  timestampMs: number;
}

export interface ReferencePowerStatusMeta {
  hasControlPoint: boolean;
}

export interface ReferencePowerCallbacks {
  onReading: (reading: ReferencePowerReading) => void;
  onStatusChange: (
    state: ConnectionState,
    deviceName: string,
    isSimulated: boolean,
    errorMsg?: string,
    meta?: ReferencePowerStatusMeta
  ) => void;
}

export interface ZeroOffsetResult {
  ok: boolean;
  message: string;
  offsetValue?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Connects to a secondary Bluetooth Cycling Power Meter (0x1818) — such as
 * Garmin Rally/Vector, Favero Assioma, Wahoo POWRLINK, SRM, Quarq, or Stages —
 * simultaneously alongside the primary smart trainer for dual-recording accuracy
 * and torque verification QC.
 */
export class ReferencePowerMeterManager {
  private callbacks: ReferencePowerCallbacks;
  private device: BLEDeviceLike | null = null;
  private cpChar: BLECharacteristicLike | null = null;
  private cpControlChar: BLECharacteristicLike | null = null;
  private cscChar: BLECharacteristicLike | null = null;

  private lastCrankRevs: number | null = null;
  private lastCrankEventTime: number | null = null;
  private lastCrankMotionAtMs = 0;
  private lastCadenceRpm: number | null = null;
  private lastCpCadenceAtMs = 0;

  private lastCscCrankRevs: number | null = null;
  private lastCscCrankEventTime: number | null = null;
  private lastCscMotionAtMs = 0;

  private lastPowerW = 0;
  private lastBalancePct: number | null = null;
  private packetCount = 0;
  private lastPacketAtMs = 0;

  private simTimer: number | null = null;
  private staleWatchdogTimer: number | null = null;
  private isSimulated = false;
  private isDisconnecting = false;
  private latestTrainerPowerFn: (() => number) | null = null;
  private zeroOffsetResolver: ((res: ZeroOffsetResult) => void) | null = null;

  constructor(callbacks: ReferencePowerCallbacks) {
    this.callbacks = callbacks;
  }

  public static isWebBluetoothSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  public supportsZeroOffset(): boolean {
    return this.cpControlChar !== null && !this.isSimulated;
  }

  public async connectBluetooth(acceptAll = false): Promise<void> {
    if (!ReferencePowerMeterManager.isWebBluetoothSupported()) {
      this.callbacks.onStatusChange(
        'error',
        '',
        false,
        'Web Bluetooth requires desktop Google Chrome or Microsoft Edge.'
      );
      return;
    }

    const bt = (navigator as unknown as { bluetooth: WebBluetoothLike }).bluetooth;

    // CRITICAL: Call requestDevice() immediately on the user click BEFORE any async
    // disconnect/cleanup so Chrome never expires the transient user-gesture token.
    let selectedDevice: BLEDeviceLike;
    try {
      selectedDevice = await bt.requestDevice(
        acceptAll
          ? {
              acceptAllDevices: true,
              optionalServices: [
                CYCLING_POWER_SERVICE_UUID,
                CYCLING_SPEED_CADENCE_SERVICE_UUID,
                DEVICE_INFORMATION_SERVICE_UUID,
                BATTERY_SERVICE_UUID,
              ],
            }
          : {
              filters: [
                { services: [CYCLING_POWER_SERVICE_UUID] },
                { namePrefix: 'Garmin' },
                { namePrefix: 'GARMIN' },
                { namePrefix: 'Rally' },
                { namePrefix: 'RALLY' },
                { namePrefix: 'Vector' },
                { namePrefix: 'VECTOR' },
                { namePrefix: 'V3' },
                { namePrefix: 'ASSIOMA' },
                { namePrefix: 'Assioma' },
                { namePrefix: 'FAVERO' },
                { namePrefix: 'POWRLINK' },
                { namePrefix: 'Stages' },
                { namePrefix: 'Quarq' },
                { namePrefix: 'SRM' },
                { namePrefix: '4iiii' },
                { namePrefix: 'ROTOR' },
                { namePrefix: 'INPEAK' },
                { namePrefix: 'Magene' },
                { namePrefix: 'Sigeyi' },
                { namePrefix: 'XCADEY' },
              ],
              optionalServices: [
                CYCLING_POWER_SERVICE_UUID,
                CYCLING_SPEED_CADENCE_SERVICE_UUID,
                DEVICE_INFORMATION_SERVICE_UUID,
                BATTERY_SERVICE_UUID,
              ],
            }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Power meter pairing cancelled.';
      // Keep existing connection untouched if user simply closed the picker
      if (!this.device && !this.isSimulated) {
        this.callbacks.onStatusChange('disconnected', '', false, msg);
      }
      return;
    }

    // Cleanly release any previous sensor now that we have the chosen device
    await this.cleanupConnection(false);

    const name = selectedDevice.name || 'Reference Power Meter';
    this.callbacks.onStatusChange('connecting', `Connecting ${name}…`, false);
    this.device = selectedDevice;
    selectedDevice.addEventListener('gattserverdisconnected', this.handleGattDisconnected);

    try {
      const { server, service, cpChar } = await this.connectAndSubscribeWithRetry(selectedDevice, 3);

      this.cpChar = cpChar;
      this.isSimulated = false;
      this.resetTelemetryCounters();

      // Optional: Cycling Power Control Point (0x2A66) for Zero-Offset calibration
      try {
        const ctrlChar = await service.getCharacteristic(CYCLING_POWER_CONTROL_POINT_UUID);
        ctrlChar.addEventListener('characteristicvaluechanged', this.handleControlPointIndication);
        await ctrlChar.startNotifications();
        this.cpControlChar = ctrlChar;
      } catch {
        this.cpControlChar = null;
      }

      // Optional: Cycling Speed & Cadence (0x1816 / 0x2A5B) as fallback cadence source
      try {
        const cscService = await server.getPrimaryService(CYCLING_SPEED_CADENCE_SERVICE_UUID);
        const cscChar = await cscService.getCharacteristic(CSC_MEASUREMENT_UUID);
        cscChar.addEventListener('characteristicvaluechanged', this.handleCscMeasurement);
        await cscChar.startNotifications();
        this.cscChar = cscChar;
      } catch {
        this.cscChar = null;
      }

      this.startStaleWatchdog();

      // Emit an initial zeroed state so UI clears any previous pedal values immediately
      this.callbacks.onReading({
        powerW: 0,
        cadenceRpm: null,
        pedalBalancePct: null,
        packetCount: 0,
        isStale: false,
        timestampMs: Date.now(),
      });

      this.callbacks.onStatusChange('connected', name, false, undefined, {
        hasControlPoint: this.cpControlChar !== null,
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Unable to connect to power meter.';
      const friendlyMsg = rawMsg.toLowerCase().includes('no services matching')
        ? `${name} connected, but did not expose Cycling Power (0x1818). Spin cranks to wake pedals, enable "Open Connections" in Garmin Connect, and disconnect them from any head unit/phone.`
        : rawMsg.toLowerCase().includes('disconnected') || rawMsg.toLowerCase().includes('gatt')
          ? `Bluetooth handshake with ${name} failed. Spin cranks to wake pedals, ensure Garmin Connect is set to "Open Connections" (not Secure), and disconnect from other apps/head units.`
          : rawMsg;

      await this.cleanupConnection(false);
      this.callbacks.onStatusChange('disconnected', '', false, friendlyMsg, {
        hasControlPoint: false,
      });
    }
  }

  /**
   * Garmin Rally / Vector pedals frequently renegotiate BLE connection parameters right
   * after gatt.connect(), causing an immediate getPrimaryService() or startNotifications()
   * call to fail transiently. A brief settle delay + retry resolves this reliably.
   */
  private async connectAndSubscribeWithRetry(
    device: BLEDeviceLike,
    maxAttempts: number
  ): Promise<{
    server: BLEGattServerLike;
    service: BLEServiceLike;
    cpChar: BLECharacteristicLike;
  }> {
    if (!device.gatt) {
      throw new Error('Selected Bluetooth device does not expose a GATT server.');
    }

    let lastError: unknown = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
        // Give Garmin / dual-sided pedals a brief moment to complete BLE param update
        await sleep(attempt === 1 ? 200 : 400);

        if (!server.connected) {
          throw new Error('GATT Server disconnected during handshake.');
        }

        const service = await server.getPrimaryService(CYCLING_POWER_SERVICE_UUID);
        const cpChar = await service.getCharacteristic(CYCLING_POWER_MEASUREMENT_UUID);
        cpChar.removeEventListener('characteristicvaluechanged', this.handleMeasurement);
        cpChar.addEventListener('characteristicvaluechanged', this.handleMeasurement);
        await cpChar.startNotifications();

        return { server, service, cpChar };
      } catch (err) {
        lastError = err;
        if (attempt < maxAttempts) {
          await sleep(350);
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('GATT handshake failed after multiple attempts.');
  }

  /**
   * Triggers Bluetooth SIG Cycling Power Control Point OpCode 0x0C (Start Offset Compensation)
   * on pedals that expose 0x2A66 (including Garmin Rally / Vector, Assioma, Quarq, Stages).
   */
  public async triggerZeroOffset(): Promise<ZeroOffsetResult> {
    if (!this.cpControlChar || !this.device?.gatt?.connected) {
      return {
        ok: false,
        message: 'This power meter does not expose BLE Zero-Offset Control Point (0x2A66). Zero-offset via the Garmin Connect app.',
      };
    }

    return new Promise<ZeroOffsetResult>((resolve) => {
      const timeoutId = window.setTimeout(() => {
        if (this.zeroOffsetResolver) {
          this.zeroOffsetResolver = null;
          resolve({
            ok: false,
            message: 'Zero-offset timed out. Keep feet off pedals and cranks vertical, then retry.',
          });
        }
      }, 9000);

      this.zeroOffsetResolver = (res) => {
        window.clearTimeout(timeoutId);
        this.zeroOffsetResolver = null;
        resolve(res);
      };

      const cmd = new Uint8Array([0x0c]); // OpCode 0x0C = Start Offset Compensation
      const writePromise = this.cpControlChar!.writeValueWithResponse
        ? this.cpControlChar!.writeValueWithResponse(cmd)
        : this.cpControlChar!.writeValue?.(cmd);

      Promise.resolve(writePromise).catch((err) => {
        window.clearTimeout(timeoutId);
        this.zeroOffsetResolver = null;
        resolve({
          ok: false,
          message:
            err instanceof Error
              ? `Zero-offset command failed: ${err.message}`
              : 'Zero-offset command rejected by pedals.',
        });
      });
    });
  }

  /**
   * Simulated reference pedal stream (for previewing cross-check workflow alongside Bench Simulator).
   * Models a realistic ~1.8% drivetrain offset (pedals read slightly higher than rear-hub trainer)
   * with natural stroke-to-stroke noise.
   */
  public connectSimulated(getTrainerPowerW: () => number): void {
    this.cleanupConnection(false).catch(() => {});
    this.isSimulated = true;
    this.latestTrainerPowerFn = getTrainerPowerW;
    this.resetTelemetryCounters();

    this.callbacks.onStatusChange('connected', 'Simulated Reference Pedals', true, undefined, {
      hasControlPoint: false,
    });

    this.simTimer = window.setInterval(() => {
      const trainerW = this.latestTrainerPowerFn ? this.latestTrainerPowerFn() : 0;
      const noise = (Math.random() - 0.5) * 6;
      const refW = trainerW > 5 ? Math.max(0, Math.round(trainerW * 1.018 + noise)) : 0;
      this.packetCount += 1;
      this.lastPacketAtMs = Date.now();
      this.callbacks.onReading({
        powerW: refW,
        cadenceRpm: trainerW > 5 ? 90 : 0,
        pedalBalancePct: 50,
        packetCount: this.packetCount,
        isStale: false,
        timestampMs: this.lastPacketAtMs,
      });
    }, 250);
  }

  public async disconnect(): Promise<void> {
    await this.cleanupConnection(true);
  }

  private async cleanupConnection(notifyDisconnected: boolean): Promise<void> {
    this.isDisconnecting = true;

    if (this.simTimer !== null) {
      window.clearInterval(this.simTimer);
      this.simTimer = null;
    }
    if (this.staleWatchdogTimer !== null) {
      window.clearInterval(this.staleWatchdogTimer);
      this.staleWatchdogTimer = null;
    }
    if (this.zeroOffsetResolver) {
      this.zeroOffsetResolver({ ok: false, message: 'Disconnected during zero-offset.' });
      this.zeroOffsetResolver = null;
    }

    this.isSimulated = false;
    this.latestTrainerPowerFn = null;

    if (this.cpChar) {
      try {
        this.cpChar.removeEventListener('characteristicvaluechanged', this.handleMeasurement);
        await this.cpChar.stopNotifications();
      } catch {
        // Ignore
      }
      this.cpChar = null;
    }

    if (this.cpControlChar) {
      try {
        this.cpControlChar.removeEventListener(
          'characteristicvaluechanged',
          this.handleControlPointIndication
        );
        await this.cpControlChar.stopNotifications();
      } catch {
        // Ignore
      }
      this.cpControlChar = null;
    }

    if (this.cscChar) {
      try {
        this.cscChar.removeEventListener('characteristicvaluechanged', this.handleCscMeasurement);
        await this.cscChar.stopNotifications();
      } catch {
        // Ignore
      }
      this.cscChar = null;
    }

    if (this.device) {
      try {
        this.device.removeEventListener?.('gattserverdisconnected', this.handleGattDisconnected);
        if (this.device.gatt?.connected) {
          this.device.gatt.disconnect();
        }
      } catch {
        // Ignore
      }
      this.device = null;
    }

    this.resetTelemetryCounters();
    this.isDisconnecting = false;

    if (notifyDisconnected) {
      this.callbacks.onStatusChange('disconnected', '', false, undefined, {
        hasControlPoint: false,
      });
    }
  }

  private resetTelemetryCounters(): void {
    this.lastCrankRevs = null;
    this.lastCrankEventTime = null;
    this.lastCrankMotionAtMs = 0;
    this.lastCadenceRpm = null;
    this.lastCpCadenceAtMs = 0;
    this.lastCscCrankRevs = null;
    this.lastCscCrankEventTime = null;
    this.lastCscMotionAtMs = 0;
    this.lastPowerW = 0;
    this.lastBalancePct = null;
    this.packetCount = 0;
    this.lastPacketAtMs = 0;
  }

  private startStaleWatchdog(): void {
    if (this.staleWatchdogTimer !== null) {
      window.clearInterval(this.staleWatchdogTimer);
    }
    this.staleWatchdogTimer = window.setInterval(() => {
      if (this.isSimulated || !this.device) return;
      const now = Date.now();
      if (this.lastPacketAtMs > 0 && now - this.lastPacketAtMs > 3500) {
        if (this.lastPowerW !== 0 || (this.lastCadenceRpm !== null && this.lastCadenceRpm > 0)) {
          this.lastPowerW = 0;
          this.lastCadenceRpm = 0;
          this.callbacks.onReading({
            powerW: 0,
            cadenceRpm: 0,
            pedalBalancePct: this.lastBalancePct,
            packetCount: this.packetCount,
            isStale: true,
            timestampMs: now,
          });
        }
      }
    }, 1000);
  }

  private handleGattDisconnected = (): void => {
    if (this.isDisconnecting || this.isSimulated) return;
    if (this.staleWatchdogTimer !== null) {
      window.clearInterval(this.staleWatchdogTimer);
      this.staleWatchdogTimer = null;
    }
    this.cpChar = null;
    this.cpControlChar = null;
    this.cscChar = null;
    this.device = null;
    this.callbacks.onStatusChange(
      'disconnected',
      '',
      false,
      'Reference power meter disconnected (pedals may have gone to sleep or out of range).',
      { hasControlPoint: false }
    );
  };

  private handleControlPointIndication = (event: Event): void => {
    const target = event.target as unknown as BLECharacteristicLike;
    const data = target.value;
    if (!data || data.byteLength < 3) return;

    const responseOpCode = data.getUint8(0);
    const requestOpCode = data.getUint8(1);
    const resultValue = data.getUint8(2);

    if (responseOpCode === 0x20 && requestOpCode === 0x0c && this.zeroOffsetResolver) {
      if (resultValue === 0x01) {
        const offsetValue = data.byteLength >= 5 ? data.getInt16(3, true) : undefined;
        this.zeroOffsetResolver({
          ok: true,
          offsetValue,
          message:
            offsetValue !== undefined
              ? `Zero-offset calibrated (offset: ${offsetValue}).`
              : 'Zero-offset calibrated.',
        });
      } else {
        this.zeroOffsetResolver({
          ok: false,
          message: `Pedals reported zero-offset error (code ${resultValue}). Keep feet unclipped and retry.`,
        });
      }
    }
  };

  private handleMeasurement = (event: Event): void => {
    const target = event.target as unknown as BLECharacteristicLike;
    const data = target.value;
    if (!data || data.byteLength < 4) return;

    const now = Date.now();
    const flags = data.getUint16(0, true);
    const powerW = Math.max(0, data.getInt16(2, true));
    let offset = 4;

    // Bit 0 (0x0001): Pedal Power Balance Present (uint8, 0.5% resolution)
    if (flags & 0x0001) {
      if (data.byteLength >= offset + 1) {
        const rawBal = data.getUint8(offset) * 0.5;
        if (rawBal >= 0 && rawBal <= 100) {
          this.lastBalancePct = Number(rawBal.toFixed(1));
        }
      }
      offset += 1;
    }

    // Bit 2 (0x0004): Accumulated Torque Present (uint16, 1/32 N·m)
    if (flags & 0x0004) offset += 2;

    // Bit 4 (0x0010): Wheel Revolution Data Present (uint32 + uint16)
    if (flags & 0x0010) offset += 6;

    // Bit 5 (0x0020): Crank Revolution Data Present (uint16 revs + uint16 event time @ 1/1024s)
    if ((flags & 0x0020) && data.byteLength >= offset + 4) {
      const crankRevs = data.getUint16(offset, true);
      const crankEventTime = data.getUint16(offset + 2, true);
      this.lastCpCadenceAtMs = now;

      if (this.lastCrankRevs !== null && this.lastCrankEventTime !== null) {
        const revDelta = (crankRevs - this.lastCrankRevs + 65536) % 65536;
        const timeDelta = (crankEventTime - this.lastCrankEventTime + 65536) % 65536;
        if (revDelta > 0 && timeDelta > 0) {
          const rpm = (revDelta / (timeDelta / 1024)) * 60;
          if (rpm >= 10 && rpm <= 240) {
            this.lastCadenceRpm = Math.round(rpm);
            this.lastCrankMotionAtMs = now;
          }
        } else if (this.lastCrankMotionAtMs > 0 && now - this.lastCrankMotionAtMs > 2500) {
          // Rider stopped pedaling; clear stale cadence instead of freezing last RPM
          this.lastCadenceRpm = 0;
        }
      } else {
        this.lastCrankMotionAtMs = now;
      }

      this.lastCrankRevs = crankRevs;
      this.lastCrankEventTime = crankEventTime;
    }

    this.lastPowerW = powerW;
    this.packetCount += 1;
    this.lastPacketAtMs = now;

    this.callbacks.onReading({
      powerW,
      cadenceRpm: this.lastCadenceRpm,
      pedalBalancePct: this.lastBalancePct,
      packetCount: this.packetCount,
      isStale: false,
      timestampMs: now,
    });
  };

  /**
   * Optional fallback cadence parser for pedals that publish crank revolutions on CSC (0x2A5B)
   * instead of inside Cycling Power Measurement (0x2A63).
   */
  private handleCscMeasurement = (event: Event): void => {
    const now = Date.now();
    // Prefer 0x2A63 crank data when actively arriving
    if (this.lastCpCadenceAtMs > 0 && now - this.lastCpCadenceAtMs < 4000) return;

    const target = event.target as unknown as BLECharacteristicLike;
    const data = target.value;
    if (!data || data.byteLength < 1) return;

    const flags = data.getUint8(0);
    let offset = 1;
    if (flags & 0x01) offset += 6; // Wheel revolution data
    if ((flags & 0x02) && data.byteLength >= offset + 4) {
      const crankRevs = data.getUint16(offset, true);
      const crankEventTime = data.getUint16(offset + 2, true);
      if (this.lastCscCrankRevs !== null && this.lastCscCrankEventTime !== null) {
        const revDelta = (crankRevs - this.lastCscCrankRevs + 65536) % 65536;
        const timeDelta = (crankEventTime - this.lastCscCrankEventTime + 65536) % 65536;
        if (revDelta > 0 && timeDelta > 0) {
          const rpm = (revDelta / (timeDelta / 1024)) * 60;
          if (rpm >= 10 && rpm <= 240) {
            this.lastCadenceRpm = Math.round(rpm);
            this.lastCscMotionAtMs = now;
          }
        } else if (this.lastCscMotionAtMs > 0 && now - this.lastCscMotionAtMs > 2500) {
          this.lastCadenceRpm = 0;
        }
      } else {
        this.lastCscMotionAtMs = now;
      }
      this.lastCscCrankRevs = crankRevs;
      this.lastCscCrankEventTime = crankEventTime;
    }
  };
}
