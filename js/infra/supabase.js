/**
 * @module
 * @remarks
 * Configuración y cliente compartido para acceder a Supabase.
 */

import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = "https://ypjqxvkqsuyouoriddsk.supabase.co";
const SUPABASE_KEY = "sb_publishable_Abw6VRU3DRyyZImLyg0w-A_94w0qIND";
const supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY);

export { SUPABASE_URL, SUPABASE_KEY, supabaseClient };
