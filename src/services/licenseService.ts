/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * 3-Device Permanent Lock License Service (1 Phone + 1 Tablet + 1 Desktop) via Supabase,
 * with local encrypted/persisted active license cache and AndroidDevice ID bridge.
 */

import { getSupabaseClient } from './supabaseClient';
import { generateAppSerialNumber, parseTechnicalProfileFromUserAgent } from './deviceIdentity';
import {
  classifyDevicePlatform,
  evaluateLicenseSlot,
  formatDeviceSerialFromRawId,
  generateOnlineLicenseKey,
  getPlatformNameColumn,
  getPlatformSlotColumn,
  normalizeActivationCode,
  type ActiveOnlineLicenseState,
  type DevicePlatformSlot,
  type LicenseRecordRow,
  type OnlineLicensePlan,
} from '../utils/licenseLogic';

const DEVICE_ID_STORAGE_KEY = 'robvox_persistent_device_serial_v1';
const ACTIVE_ONLINE_LICENSE_STORAGE_KEY = 'robvox_active_online_license_v1';

/**
 * Resolves the current device's permanent RobVox Serial (`RVX-XXXX-XXXX`):
 * 1) On Android APK, reads `window.AndroidDevice.getDeviceId()` and deterministically formats it as `RVX-XXXX-XXXX`.
 * 2) On Desktop/Web, reads or persists a stable ID in `localStorage` formatted as `RVX-XXXX-XXXX`.
 */
export function resolvePersistentDeviceSerial(fallbackSerial?: string): string {
  if (typeof window !== 'undefined') {
    try {
      if (window.AndroidDevice && typeof window.AndroidDevice.getDeviceId === 'function') {
        const androidRaw = window.AndroidDevice.getDeviceId();
        if (androidRaw && androidRaw.trim()) {
          const formatted = formatDeviceSerialFromRawId(androidRaw);
          try {
            window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, formatted);
          } catch {
            // Ignore private mode storage failure
          }
          return formatted;
        }
      }
    } catch {
      // Fall through safely
    }

    try {
      const stored = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
      if (stored && stored.trim()) {
        return formatDeviceSerialFromRawId(stored);
      }
      const next = fallbackSerial
        ? formatDeviceSerialFromRawId(fallbackSerial)
        : generateAppSerialNumber();
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, next);
      return next;
    } catch {
      // Ignore storage restrictions
    }
  }

  return fallbackSerial ? formatDeviceSerialFromRawId(fallbackSerial) : generateAppSerialNumber();
}

export function detectCurrentDevicePlatformSlot(): DevicePlatformSlot {
  if (typeof window === 'undefined') return 'desktop';
  const hasAndroidBridge = Boolean(window.AndroidDevice || window.AndroidTTS);
  const screenWidth = window.screen?.width || window.innerWidth || 1024;
  const screenHeight = window.screen?.height || window.innerHeight || 768;
  return classifyDevicePlatform({
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    screenWidth,
    screenHeight,
    hasAndroidBridge,
  });
}

export function getCurrentDeviceFriendlyName(): string {
  if (typeof window === 'undefined') return 'RobVox Device';
  try {
    if (window.AndroidDevice && typeof window.AndroidDevice.getDeviceName === 'function') {
      const nativeName = window.AndroidDevice.getDeviceName();
      if (nativeName && nativeName.trim()) return nativeName.trim().slice(0, 64);
    }
  } catch {
    // Ignore native bridge errors
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const parsed = parseTechnicalProfileFromUserAgent(ua);
  if (parsed.deviceModel) {
    return `${parsed.deviceModel} (${parsed.osName})`.slice(0, 64);
  }
  return `${parsed.osName} • ${parsed.browserName}`.slice(0, 64);
}

export function loadSavedOnlineLicense(): ActiveOnlineLicenseState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_ONLINE_LICENSE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveOnlineLicenseState>;
    if (
      !parsed ||
      typeof parsed.licenseKey !== 'string' ||
      (parsed.plan !== 'basic' && parsed.plan !== 'plus') ||
      typeof parsed.deviceId !== 'string'
    ) {
      return null;
    }
    return {
      licenseKey: parsed.licenseKey,
      plan: parsed.plan,
      boundPlatform:
        parsed.boundPlatform === 'phone' ||
        parsed.boundPlatform === 'tablet' ||
        parsed.boundPlatform === 'desktop'
          ? parsed.boundPlatform
          : detectCurrentDevicePlatformSlot(),
      deviceId: parsed.deviceId,
      activatedAt: typeof parsed.activatedAt === 'number' ? parsed.activatedAt : Date.now(),
      lastSyncedAt: typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : Date.now(),
      slots: {
        phone_device_id: parsed.slots?.phone_device_id ?? null,
        tablet_device_id: parsed.slots?.tablet_device_id ?? null,
        desktop_device_id: parsed.slots?.desktop_device_id ?? null,
        phone_device_name: parsed.slots?.phone_device_name ?? null,
        tablet_device_name: parsed.slots?.tablet_device_name ?? null,
        desktop_device_name: parsed.slots?.desktop_device_name ?? null,
      },
    };
  } catch {
    return null;
  }
}

export function saveOnlineLicenseState(record: ActiveOnlineLicenseState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_ONLINE_LICENSE_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota error
  }
}

export function clearSavedOnlineLicenseState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ACTIVE_ONLINE_LICENSE_STORAGE_KEY);
  } catch {
    // Ignore storage error
  }
}

function toActiveLicenseState(
  row: LicenseRecordRow,
  platform: DevicePlatformSlot,
  deviceId: string
): ActiveOnlineLicenseState {
  return {
    licenseKey: row.license_key,
    plan: row.plan === 'plus' ? 'plus' : 'basic',
    boundPlatform: platform,
    deviceId,
    activatedAt: Date.now(),
    lastSyncedAt: Date.now(),
    slots: {
      phone_device_id: row.phone_device_id ?? null,
      tablet_device_id: row.tablet_device_id ?? null,
      desktop_device_id: row.desktop_device_id ?? null,
      phone_device_name: row.phone_device_name ?? null,
      tablet_device_name: row.tablet_device_name ?? null,
      desktop_device_name: row.desktop_device_name ?? null,
    },
  };
}

/**
 * Queries Supabase `licenses` table for a given license key.
 */
export async function lookupOnlineLicense(
  rawKey: string
): Promise<{ ok: boolean; row?: LicenseRecordRow; error?: string }> {
  const key = normalizeActivationCode(rawKey);
  if (!key) {
    return { ok: false, error: 'Informe um código ou licença válido.' };
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('licenses')
      .select('*')
      .eq('license_key', key)
      .maybeSingle();

    if (error) {
      return {
        ok: false,
        error: 'Não foi possível validar a licença online agora. Verifique sua conexão e tente novamente.',
      };
    }

    if (!data) {
      return {
        ok: false,
        error: 'Licença não encontrada. Verifique o código digitado e tente novamente.',
      };
    }

    const row = data as LicenseRecordRow & { tier?: string | null };
    const dbPlan = String(row.plan ?? row.tier ?? '')
      .trim()
      .toLowerCase();
    const normalizedPlan: OnlineLicensePlan =
      dbPlan === 'plus'
        ? 'plus'
        : dbPlan === 'basic'
          ? 'basic'
          : key.startsWith('RVX-PLS')
            ? 'plus'
            : 'basic';

    return {
      ok: true,
      row: {
        ...row,
        plan: normalizedPlan,
        phone_device_id: row.phone_device_id ?? null,
        tablet_device_id: row.tablet_device_id ?? null,
        desktop_device_id: row.desktop_device_id ?? null,
      },
    };
  } catch {
    return {
      ok: false,
      error: 'Sem conexão com o servidor de licenças. Conecte-se à internet para ativar licenças online.',
    };
  }
}

/**
 * Permanently writes the current device ID (and friendly device name if column exists)
 * into the empty slot (`phone_device_id` | `tablet_device_id` | `desktop_device_id`)
 * using an atomic `.is(slotCol, null)` condition so an occupied slot can never be overwritten.
 */
export async function bindDeviceSlotPermanently(params: {
  licenseKey: string;
  platform: DevicePlatformSlot;
  deviceId: string;
  deviceName: string;
}): Promise<{ ok: boolean; activeState?: ActiveOnlineLicenseState; error?: string }> {
  const key = normalizeActivationCode(params.licenseKey);
  const slotCol = getPlatformSlotColumn(params.platform);
  const nameCol = getPlatformNameColumn(params.platform);
  const supabase = getSupabaseClient();

  try {
    // Attempt update with both device_id and device_name columns
    let result = await supabase
      .from('licenses')
      .update({
        [slotCol]: params.deviceId,
        [nameCol]: params.deviceName,
      })
      .eq('license_key', key)
      .is(slotCol, null)
      .select('*')
      .maybeSingle();

    // Fallback gracefully if optional `*_device_name` column does not exist in user's table
    if (result.error && /column|schema/i.test(result.error.message || '')) {
      result = await supabase
        .from('licenses')
        .update({
          [slotCol]: params.deviceId,
        })
        .eq('license_key', key)
        .is(slotCol, null)
        .select('*')
        .maybeSingle();
    }

    if (result.error) {
      return {
        ok: false,
        error: 'Não foi possível vincular este aparelho agora. Tente novamente em instantes.',
      };
    }

    // Re-check row if atomic `.is(slotCol, null)` matched 0 rows (could already be bound to this or another device)
    const row = (result.data as LicenseRecordRow | null) ?? (await lookupOnlineLicense(key)).row;
    if (!row) {
      return { ok: false, error: 'Licença não encontrada durante a vinculação.' };
    }

    const evaluation = evaluateLicenseSlot(row, params.platform, params.deviceId);
    if (evaluation.status === 'already-bound-here') {
      const activeState = toActiveLicenseState(row, params.platform, params.deviceId);
      saveOnlineLicenseState(activeState);
      return { ok: true, activeState };
    }

    if (evaluation.status === 'occupied-by-other') {
      return { ok: false, error: evaluation.message };
    }

    return {
      ok: false,
      error: 'Não foi possível concluir a vinculação permanente deste aparelho.',
    };
  } catch {
    return {
      ok: false,
      error: 'Erro de conexão ao registrar este aparelho na licença.',
    };
  }
}

/**
 * Refreshes slot statuses of an already-active online license from Supabase so
 * the "Dispositivos Vinculados à Licença" panel always reflects all 3 devices.
 */
export async function refreshOnlineLicenseFromCloud(
  current: ActiveOnlineLicenseState
): Promise<ActiveOnlineLicenseState | null> {
  const lookup = await lookupOnlineLicense(current.licenseKey);
  if (!lookup.ok || !lookup.row) {
    return current;
  }

  const evaluation = evaluateLicenseSlot(lookup.row, current.boundPlatform, current.deviceId);
  if (evaluation.status === 'inactive' || evaluation.status === 'occupied-by-other') {
    clearSavedOnlineLicenseState();
    return null;
  }

  const refreshed = toActiveLicenseState(lookup.row, current.boundPlatform, current.deviceId);
  refreshed.activatedAt = current.activatedAt;
  saveOnlineLicenseState(refreshed);
  return refreshed;
}

/**
 * Server-verified admin helper: requires an authenticated Supabase session and delegates
 * license issuance strictly to a privileged server-side RPC (`admin_create_license`).
 * Never trusts direct client-side `INSERT` into `public.licenses`.
 */
export async function createOnlineLicenseInSupabase(
  plan: OnlineLicensePlan
): Promise<{ ok: boolean; row?: LicenseRecordRow; error?: string }> {
  const licenseKey = generateOnlineLicenseKey(plan);
  const supabase = getSupabaseClient();

  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData?.session?.user) {
      return {
        ok: false,
        error:
          'Sessão administrativa autenticada obrigatória. A emissão de licenças só é permitida por backend/RPC autorizado.',
      };
    }

    const { data, error } = await supabase.rpc('admin_create_license', {
      p_license_key: licenseKey,
      p_plan: plan,
    });

    if (error || !data) {
      return {
        ok: false,
        error:
          'Ação bloqueada pelo servidor: crie licenças apenas via RPC administrativo autenticado ou webhook backend (service_role).',
      };
    }

    const row = (Array.isArray(data) ? data[0] : data) as LicenseRecordRow;
    return {
      ok: true,
      row: {
        ...row,
        plan: row.plan === 'plus' || plan === 'plus' ? 'plus' : 'basic',
        phone_device_id: row.phone_device_id ?? null,
        tablet_device_id: row.tablet_device_id ?? null,
        desktop_device_id: row.desktop_device_id ?? null,
      },
    };
  } catch {
    return {
      ok: false,
      error: 'Não foi possível contactar o serviço administrativo de licenças no servidor.',
    };
  }
}

/**
 * Server-verified admin helper: requires an authenticated Supabase session and delegates
 * listing strictly to a privileged server-side RPC (`admin_list_licenses`).
 * Never exposes `public.licenses` directly to unauthenticated browser clients.
 */
export async function listOnlineLicensesFromSupabase(
  limit = 40
): Promise<{ ok: boolean; rows: LicenseRecordRow[]; error?: string }> {
  const supabase = getSupabaseClient();
  const safeLimit = Math.min(100, Math.max(1, Math.round(limit)));

  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData?.session?.user) {
      return {
        ok: false,
        rows: [],
        error:
          'Sessão administrativa autenticada obrigatória para consultar licenças no servidor.',
      };
    }

    const { data, error } = await supabase.rpc('admin_list_licenses', {
      p_limit: safeLimit,
    });

    if (error) {
      return {
        ok: false,
        rows: [],
        error:
          'Acesso negado pelo servidor: a listagem administrativa requer RPC `admin_list_licenses` com validação de permissão.',
      };
    }

    const rows = ((Array.isArray(data) ? data : []) as Array<
      LicenseRecordRow & { tier?: string | null }
    >).map((r) => {
      const dbPlan = String(r.plan ?? r.tier ?? '')
        .trim()
        .toLowerCase();
      const resolvedPlan: OnlineLicensePlan =
        dbPlan === 'plus'
          ? 'plus'
          : dbPlan === 'basic'
            ? 'basic'
            : r.license_key?.startsWith('RVX-PLS')
              ? 'plus'
              : 'basic';
      return {
        ...r,
        plan: resolvedPlan,
        phone_device_id: r.phone_device_id ?? null,
        tablet_device_id: r.tablet_device_id ?? null,
        desktop_device_id: r.desktop_device_id ?? null,
      };
    });

    return { ok: true, rows };
  } catch {
    return {
      ok: false,
      rows: [],
      error: 'Erro ao consultar licenças administrativas no servidor.',
    };
  }
}

/**
 * Verifies administrative privileges directly against the Supabase server (JWT + privileged RPC).
 * Never trusts client-side flags, localStorage, or local IndexedDB state to unlock admin UI.
 */
export async function verifyServerAdminAccess(): Promise<{
  ok: boolean;
  email?: string;
  error?: string;
}> {
  const supabase = getSupabaseClient();
  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const user = sessionData?.session?.user;
    if (sessionError || !user) {
      return {
        ok: false,
        error:
          'Entre com uma conta administradora autenticada no Supabase para acessar o painel administrativo.',
      };
    }

    const { error: rpcError } = await supabase.rpc('admin_list_licenses', {
      p_limit: 1,
    });
    if (rpcError) {
      return {
        ok: false,
        error:
          'Acesso negado pelo servidor: esta conta não possui permissão administrativa autorizada no Supabase.',
      };
    }

    return {
      ok: true,
      email: user.email ?? undefined,
    };
  } catch {
    return {
      ok: false,
      error: 'Não foi possível verificar a autorização administrativa no servidor.',
    };
  }
}
