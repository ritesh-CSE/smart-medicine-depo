import { z } from 'zod';
import { passwordSchema } from '../../lib/password';
import { phoneSchema } from '../../lib/validation';

/** Roles a person may choose at sign-up. ADMIN can never be self-assigned. */
export const SELF_REGISTRATION_ROLES = ['USER', 'PHARMACY_OWNER', 'HOSPITAL_OPERATOR', 'BLOOD_BANK_OPERATOR'] as const;

const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address').max(191);
const nameSchema = z.string().trim().min(2, 'Name must be at least 2 characters').max(120);

// .strict() rejects unexpected fields such as isActive or passwordHash (mass assignment).
export const registerSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
    phone: phoneSchema.optional(),
    role: z.enum(SELF_REGISTRATION_ROLES).default('USER'),
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();

export const updateProfileSchema = z
  .object({
    name: nameSchema.optional(),
    phone: phoneSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => value.name !== undefined || value.phone !== undefined, 'Provide at least one field to update');

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: passwordSchema,
  })
  .strict()
  .refine((value) => value.currentPassword !== value.newPassword, {
    message: 'New password must be different from the current password',
    path: ['newPassword'],
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
