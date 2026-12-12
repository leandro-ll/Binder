import { supabase } from '../supabaseClient.js';
import { startUnreadBadge } from '../unread-badge.js';
import { handleError } from '../ui.js';

startUnreadBadge(supabase).catch((e) => handleError(e, 'Could not check new messages'));
