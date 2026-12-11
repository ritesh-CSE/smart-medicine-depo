import { z } from 'zod';
import { phoneSchema } from '../../lib/validation';

/** Shared address/location fields for pharmacies, hospitals and blood banks. */
export const facilityLocationFields = {
  name: z.string().trim().min(3).max(160),
  address: z.string().trim().min(5).max(255),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  pincode: z.string().trim().regex(/^[A-Za-z0-9 -]{4,12}$/, 'Enter a valid postal code'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  phone: phoneSchema,
  email: z.string().trim().toLowerCase().email().max(191).nullable().optional(),
};

export const licenseNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9/-]{4,64}$/, 'Licence number may contain letters, digits, / and -');

export const optionalLatLngQuery = z
  .object({
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), { message: 'Provide both lat and lng', path: ['lat'] });
