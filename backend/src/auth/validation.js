import { z } from 'zod';
import { ApiError, validateRequest } from '../http.js';

function characterCount(value, min, max) {
  const length = [...value].length;
  return length >= min && length <= max;
}

const text = z
  .string()
  .refine((value) => value.isWellFormed(), 'Enter valid Unicode text.')
  .refine((value) => !value.includes('\0'), 'Null characters are not allowed.');
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const existingPassword = text.refine((value) => {
  const bytes = Buffer.byteLength(value);
  return bytes > 0 && bytes <= 72;
}, 'Password is required and must be at most 72 bytes.');
const newPassword = text
  .refine(
    (value) => characterCount(value, 8, 16),
    'Password must be 8–16 characters.',
  )
  .refine(
    (value) => /\p{Lu}/u.test(value),
    'Password must contain an uppercase letter.',
  )
  .refine(
    (value) => /[\p{P}\p{S}]/u.test(value),
    'Password must contain a special character.',
  );

export const profileSchema = z.strictObject({
  name: text.pipe(
    z
      .string()
      .trim()
      .refine(
        (value) => characterCount(value, 20, 60),
        'Name must be 20–60 characters.',
      ),
  ),
  email,
  address: text.pipe(
    z
      .string()
      .trim()
      .refine(
        (value) => characterCount(value, 1, 400),
        'Address must be 1–400 characters.',
      ),
  ),
});

export const signupSchema = profileSchema.extend({
  password: newPassword,
  role: z.literal('USER').optional(),
});

export const loginSchema = z.strictObject({
  email,
  password: existingPassword,
});
export const passwordSchema = z.strictObject({
  currentPassword: existingPassword,
  newPassword,
});

export function invalidCredentials() {
  return new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid credentials.');
}

export function validateBody(schema, invalid) {
  return validateRequest('body', schema, invalid);
}
