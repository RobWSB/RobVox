/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 * Copyright (c) 2026 RWSB Ecossistema de Soluções Inteligentes. Todos os direitos reservados.
 *
 * Re-exporta o cliente único de `src/supabaseClient.js` para manter compatibilidade
 * com todos os serviços existentes sem duplicar instâncias do Supabase Auth.
 */

export {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  isSupabaseEnvConfigured,
  supabase,
  getSupabaseClient,
} from '../supabaseClient.js';
