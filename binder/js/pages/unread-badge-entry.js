import { supabase } from '../supabaseClient.js';
import { startUnreadBadge } from '../unread-badge.js';

startUnreadBadge(supabase);
