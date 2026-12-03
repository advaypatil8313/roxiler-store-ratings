import { z } from 'zod';
import { profileSchema, signupSchema } from '../auth/validation.js';
import { directorySearchSchema } from '../lists.js';

const role = z.enum(['ADMIN', 'USER', 'STORE_OWNER']);
const ownerId = z.uuid().nullable();

export const createUserSchema = signupSchema.extend({ role });
export const createStoreSchema = profileSchema.extend({
  ownerId: ownerId.optional(),
});
export const storeOwnerSchema = z.strictObject({ ownerId });
export const userListSchema = directorySearchSchema.extend({
  role: role.optional(),
  sortBy: z.enum(['name', 'email', 'address', 'role']).default('name'),
});

export const storeListSchema = directorySearchSchema.extend({
  sortBy: z.enum(['name', 'email', 'address', 'averageRating']).default('name'),
});
