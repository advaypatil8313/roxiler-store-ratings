import bcrypt from 'bcrypt';
import { ApiError } from '../http.js';
import { publicUserFields } from './session.js';

export function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

export async function createAccount(
  prisma,
  { name, email, address, password },
  role,
) {
  const passwordHash = await hashPassword(password);
  try {
    return await prisma.user.create({
      data: { name, email, address, passwordHash, role },
      select: publicUserFields,
    });
  } catch (error) {
    if (error.code !== 'P2002') throw error;
    throw new ApiError(409, 'EMAIL_IN_USE', 'Email is already registered.');
  }
}
