/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Automatic App Serial Number (`RVX-XXXX-XXXX`), Lightweight Technical Device Profile,
 * and Conditional User Registration utilities.
 */

// Uppercase alphanumeric excluding visually ambiguous characters (0/O, 1/I/L)
export const SERIAL_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const SERIAL_REGEX = /^RVX-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

export interface DeviceIdentityRecord {
  serialNumber: string;
  installedAt: number;
}

export interface UserRegistrationRecord {
  fullName: string;
  firstName: string;
  email: string;
  serialNumber: string;
  registeredAt: number;
  updatedAt: number;
}

export interface TechnicalDeviceProfile {
  osName: string;
  osVersion: string;
  browserName: string;
  deviceModel: string;
  viewport: string;
  screenResolution: string;
  platform: string;
}

/**
 * Generates a cryptographically strong, readable unique serial number (`RVX-XXXX-XXXX`).
 */
export function generateAppSerialNumber(randomBytesProvider?: (len: number) => Uint8Array): string {
  const bytes = randomBytesProvider
    ? randomBytesProvider(16)
    : (() => {
        const arr = new Uint8Array(16);
        if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
          crypto.getRandomValues(arr);
        } else {
          for (let i = 0; i < arr.length; i += 1) {
            arr[i] = Math.floor(Math.random() * 256);
          }
        }
        return arr;
      })();

  const chars: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    const idx = bytes[i] % SERIAL_ALPHABET.length;
    chars.push(SERIAL_ALPHABET[idx]);
  }
  return `RVX-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
}

/**
 * Normalizes and auto-formats a typed or pasted serial number (`RVX-XXXX-XXXX`).
 */
export function normalizeSerialNumber(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const withoutPrefix = cleaned.startsWith('RVX') ? cleaned.slice(3) : cleaned;
  const body = withoutPrefix.slice(0, 8);
  if (body.length === 0) return '';
  if (body.length <= 4) return `RVX-${body}`;
  return `RVX-${body.slice(0, 4)}-${body.slice(4, 8)}`;
}

export function isValidSerialNumber(serial: string): boolean {
  return SERIAL_REGEX.test(serial.trim().toUpperCase());
}

/**
 * Extracts a clean displayable first name for personalized greetings (e.g. "Maria").
 */
export function extractFirstName(fullName: string): string {
  const cleaned = fullName.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned.split(' ')[0].slice(0, 32);
}

/**
 * Validates standard user email format cleanly without ReDoS risk.
 */
export function validateEmailFormat(email: string): boolean {
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 160) return false;
  if (/\s/.test(trimmed)) return false;
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0 || atIdx !== trimmed.lastIndexOf('@')) return false;
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  if (!local || !domain || domain.startsWith('.') || domain.endsWith('.')) return false;
  const dotIdx = domain.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx >= domain.length - 2) return false;
  return true;
}

export function parseTechnicalProfileFromUserAgent(ua: string): {
  osName: string;
  osVersion: string;
  browserName: string;
  deviceModel: string;
} {
  let osName = 'Desconhecido';
  let osVersion = '';
  let deviceModel = '';

  const androidMatch = ua.match(/Android\s+([\d.]+)/i);
  if (androidMatch) {
    osName = 'Android';
    osVersion = androidMatch[1];
    const modelMatch = ua.match(/Android\s+[\d.]+;\s*([^;)]+?)(?:\s+Build\/|;|\))/i);
    if (modelMatch && modelMatch[1] && modelMatch[1].trim().toUpperCase() !== 'K') {
      deviceModel = modelMatch[1].trim();
    }
  } else if (/iPhone|iPad|iPod/i.test(ua)) {
    osName = /iPad/i.test(ua) ? 'iPadOS' : 'iOS';
    const iosMatch = ua.match(/OS\s+([\d_]+)/i);
    if (iosMatch) osVersion = iosMatch[1].replace(/_/g, '.');
    deviceModel = /iPad/i.test(ua) ? 'iPad' : 'iPhone';
  } else if (/Windows NT/i.test(ua)) {
    osName = 'Windows';
    const winMatch = ua.match(/Windows NT\s+([\d.]+)/i);
    if (winMatch) osVersion = winMatch[1];
  } else if (/Mac OS X/i.test(ua)) {
    osName = 'macOS';
    const macMatch = ua.match(/Mac OS X\s+([\d_]+)/i);
    if (macMatch) osVersion = macMatch[1].replace(/_/g, '.');
  } else if (/Linux/i.test(ua)) {
    osName = 'Linux';
  }

  let browserName = 'Navegador';
  if (/EdgA?\/([\d.]+)/i.test(ua)) {
    browserName = 'Edge';
  } else if (/OPR\/([\d.]+)/i.test(ua)) {
    browserName = 'Opera';
  } else if (/Chrome\/([\d.]+)/i.test(ua) && !/Edg/i.test(ua)) {
    browserName = 'Chrome';
  } else if (/Firefox\/([\d.]+)/i.test(ua)) {
    browserName = 'Firefox';
  } else if (/Safari\/([\d.]+)/i.test(ua) && !/Chrome/i.test(ua)) {
    browserName = 'Safari';
  }

  return { osName, osVersion, browserName, deviceModel };
}

interface NavigatorUAData {
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<{
    model?: string;
    platform?: string;
    platformVersion?: string;
  }>;
}

/**
 * Lightweight technical device profile collector with safe high-entropy Client Hints
 * (`navigator.userAgentData.getHighEntropyValues`) and automatic `navigator.userAgent` fallback.
 */
export async function getDeviceProfile(): Promise<TechnicalDeviceProfile> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const parsed = parseTechnicalProfileFromUserAgent(ua);
  const viewport =
    typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '0x0';
  const screenResolution =
    typeof window !== 'undefined' && window.screen
      ? `${window.screen.width}x${window.screen.height}`
      : '0x0';

  let osName = parsed.osName;
  let osVersion = parsed.osVersion;
  let deviceModel = parsed.deviceModel;
  let platform = typeof navigator !== 'undefined' ? navigator.platform || osName : osName;

  try {
    const navWithUaData = navigator as Navigator & { userAgentData?: NavigatorUAData };
    if (navWithUaData?.userAgentData?.getHighEntropyValues) {
      const hints = await navWithUaData.userAgentData.getHighEntropyValues([
        'model',
        'platform',
        'platformVersion',
      ]);
      if (hints.platform) {
        osName = hints.platform;
        platform = hints.platform;
      }
      if (hints.platformVersion) {
        osVersion = hints.platformVersion;
      }
      if (hints.model && hints.model.trim()) {
        deviceModel = hints.model.trim();
      }
    }
  } catch {
    // Gracefully keep UA-parsed fallback when high-entropy hints are restricted
  }

  return {
    osName,
    osVersion,
    browserName: parsed.browserName,
    deviceModel: deviceModel || (osName === 'Android' ? 'Android Device' : `${osName} Web`),
    viewport,
    screenResolution,
    platform,
  };
}
