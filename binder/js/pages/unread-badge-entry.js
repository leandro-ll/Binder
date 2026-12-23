import { api } from '../apiClient.js';
import { startUnreadBadge } from '../unread-badge.js';
import { handleError } from '../ui.js';

startUnreadBadge(api).catch((e) => handleError(e, 'Could not check new messages'));
