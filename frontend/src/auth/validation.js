import { z } from 'zod';

const text = z
  .string()
  .refine((value) => value.isWellFormed(), 'Enter valid Unicode text.')
  .refine((value) => !value.includes('\0'), 'Null characters are not allowed.');
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Use at most 254 characters.')
  .pipe(z.email({ error: 'Enter a valid email address.' }));

const existingPassword = text.refine((value) => {
  const length = new TextEncoder().encode(value).length;
  return length > 0 && length <= 72;
}, 'Enter your password (up to 72 bytes).');

const newPassword = text
  .refine(
    (value) => [...value].length >= 8 && [...value].length <= 16,
    'Use 8–16 characters.',
  )
  .refine((value) => /\p{Lu}/u.test(value), 'Include an uppercase letter.')
  .refine(
    (value) => /[\p{P}\p{S}]/u.test(value),
    'Include a special character.',
  );

export const loginSchema = z.strictObject({
  email,
  password: existingPassword,
});

export const registrationSchema = z.strictObject({
  name: text.pipe(
    z
      .string()
      .trim()
      .refine(
        (value) => [...value].length >= 20 && [...value].length <= 60,
        'Enter a name with 20–60 characters.',
      ),
  ),
  email,
  address: text.pipe(
    z
      .string()
      .trim()
      .refine(
        (value) => [...value].length >= 1 && [...value].length <= 400,
        'Enter an address with 1–400 characters.',
      ),
  ),
  password: newPassword,
});

export const changePasswordSchema = z
  .strictObject({
    currentPassword: existingPassword,
    newPassword,
    confirmPassword: z.string(),
  })
  .superRefine((values, context) => {
    if (values.newPassword === values.currentPassword) {
      context.addIssue({
        code: 'custom',
        path: ['newPassword'],
        message: 'Use a different password.',
      });
    }
    if (
      values.confirmPassword !== values.newPassword ||
      !values.confirmPassword
    ) {
      context.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'Re-enter the new password exactly.',
      });
    }
  });

export const passwordRequirements =
  '8–16 characters, including an uppercase letter and a special character.';
