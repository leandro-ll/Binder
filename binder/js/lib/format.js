const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad2 = (n) => String(n).padStart(2, '0');

export function batchLabel(year) {
  return 'B' + pad2(year % 100);
}

export function formatTime(d) {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function dayLabel(d, now) {
  const dayDiff = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
  if (dayDiff === 0) return 'Today';
  if (dayDiff === 1) return 'Yesterday';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

const AVAILABILITY = { low: 'Low availability', medium: 'Medium availability', high: 'High availability' };
const COMMITMENT = { for_experience: 'For experience', to_win: 'To win' };

export const availabilityLabel = (level) => AVAILABILITY[level] ?? '';
export const commitmentLabel = (level) => COMMITMENT[level] ?? '';

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})/;

function shortDate(value) {
  const m = DATE_ONLY.exec(String(value ?? ''));
  if (!m) return '';
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${Number(m[3])} ${month} ${m[1]}` : '';
}

export function competitionDates(registrationDeadline, eventDate) {
  const reg = shortDate(registrationDeadline);
  const event = shortDate(eventDate);
  return [reg && `Register by ${reg}`, event && `Event ${event}`].filter(Boolean).join(' · ');
}

export const teamSizeLabel = (max) => (Number.isInteger(max) && max > 0 ? `Teams up to ${max}` : '');

const CATEGORIES = { tech: 'Tech', business: 'Business', design: 'Design', other: 'Other' };
export const categoryLabel = (category) => CATEGORIES[category] ?? 'Other';
