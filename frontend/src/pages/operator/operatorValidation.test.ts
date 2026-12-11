import { describe, expect, it } from 'vitest';
import { validateBeds } from './BedManagementPage';
import { parseUnits } from './BloodStockPage';
import { validateFacilityForm } from './EmergencyFacilityFormPage';

describe('validateBeds', () => {
  it('accepts occupied up to total', () => {
    expect(validateBeds('10', '10').values).toEqual({ total: 10, occupied: 10 });
    expect(validateBeds('0', '0').values).toEqual({ total: 0, occupied: 0 });
  });
  it('rejects occupied above total, negatives and decimals', () => {
    expect(validateBeds('5', '6').errors.occupied).toMatch(/exceed/);
    expect(validateBeds('-1', '0').errors.total).toBeDefined();
    expect(validateBeds('3.5', '1').errors.total).toBeDefined();
    expect(validateBeds('', '').values).toBeUndefined();
  });
});

describe('parseUnits', () => {
  it('accepts whole non-negative numbers only', () => {
    expect(parseUnits(' 7 ')).toBe(7);
    expect(parseUnits('0')).toBe(0);
    expect(parseUnits('-2')).toBeNull();
    expect(parseUnits('2.5')).toBeNull();
    expect(parseUnits('abc')).toBeNull();
  });
});

describe('validateFacilityForm', () => {
  const valid = {
    name: 'Test Hospital', address: '12 Main Road', city: 'Ahmedabad', state: 'Gujarat', pincode: '380001', latitude: '23.03', longitude: '72.56',
    phone: '+91 79 1234 5678', email: '', identifier: 'GJ/HOSP-001', emergencyPhone: '', hospitalId: '', flag: true,
  };
  it('accepts a complete registration', () => {
    expect(validateFacilityForm(valid, 'hospital', true)).toEqual({});
  });
  it('requires coordinates in range and an identifier for new facilities', () => {
    const errors = validateFacilityForm({ ...valid, latitude: '95', longitude: '', identifier: '' }, 'hospital', true);
    expect(Object.keys(errors).sort()).toEqual(['identifier', 'latitude', 'longitude']);
  });
  it('does not require the identifier when editing', () => {
    expect(validateFacilityForm({ ...valid, identifier: '' }, 'blood_bank', false)).toEqual({});
  });
  it('checks the emergency phone format for hospitals', () => {
    expect(validateFacilityForm({ ...valid, emergencyPhone: 'call us' }, 'hospital', true).emergencyPhone).toBeDefined();
  });
});
