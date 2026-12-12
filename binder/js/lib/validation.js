export const MAX_PHOTO_BYTES = 2097152;
export const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const MAX_MESSAGE_LENGTH = 1000;
const MAX_BIO_LENGTH = 300;
const MIN_PASSWORD_LENGTH = 8;
const BINUS_EMAIL = /^[^\s@]+@binus\.ac\.id$/i;

export function isBinusEmail(email) {
  return typeof email === 'string' && BINUS_EMAIL.test(email.trim());
}

const present = (v) => v !== undefined && v !== null && String(v).trim() !== '';

export function validateRegistration(f = {}) {
  const errors = {};
  if (!present(f.full_name)) errors.full_name = 'Enter your full name';
  if (!isBinusEmail(f.email)) errors.email = 'Use your @binus.ac.id email';
  if (typeof f.password !== 'string' || f.password.length < MIN_PASSWORD_LENGTH) {
    errors.password = 'Password must be at least 8 characters';
  }
  if (!present(f.campus_id)) errors.campus_id = 'Choose your campus';
  if (!present(f.major_id)) errors.major_id = 'Choose your major';
  if (!present(f.batch_year)) errors.batch_year = 'Choose your batch';
  if (!present(f.availability)) errors.availability = 'Choose your availability';
  if (!present(f.commitment)) errors.commitment = 'Choose your commitment';
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateMessage(body) {
  const text = typeof body === 'string' ? body.trim() : '';
  if (text === '') return 'Message can’t be empty';
  if (text.length > MAX_MESSAGE_LENGTH) return 'Message is too long (max 1000)';
  return null;
}

export function validatePhoto(file) {
  if (!file || !ALLOWED_PHOTO_TYPES.includes(file.type)) return 'Use a JPG, PNG or WebP image';
  if (file.size > MAX_PHOTO_BYTES) return 'Photo must be 2 MB or smaller';
  return null;
}

export function validateBio(bio) {
  if (typeof bio === 'string' && bio.length > MAX_BIO_LENGTH) return 'Bio must be 300 characters or fewer';
  return null;
}

const MAX_POST_LENGTH = 1000;

export function validatePostBody(body) {
  const text = typeof body === 'string' ? body.trim() : '';
  if (text === '') return 'Write something first';
  if (text.length > MAX_POST_LENGTH) return 'Keep it under 1000 characters';
  return null;
}
