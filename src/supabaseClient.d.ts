import type { SupabaseClient } from '@supabase/supabase-js';

export declare const isSupabaseEnvConfigured: boolean;
export declare const SUPABASE_URL: string;
export declare const SUPABASE_ANON_KEY: string;
export declare const supabase: SupabaseClient;
export declare function getSupabaseClient(): SupabaseClient;
