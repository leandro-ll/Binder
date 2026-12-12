import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const IS_MOCK = SUPABASE_URL.includes('YOUR-PROJECT') || SUPABASE_ANON_KEY === 'YOUR-ANON-KEY';

if (IS_MOCK) console.info('Binder demo mode: running on in-browser demo data (no Supabase configured).');

export const supabase = IS_MOCK
  ? (await import('./dev/mock-supabase.js')).createMockClient()
  : (await import('https://esm.sh/@supabase/supabase-js@2')).createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
