import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminApprovalsPage } from './AdminApprovalsPage';
import { validateBroadcast } from './AdminBroadcastPage';
import { renderWithProviders } from '../../test/renderWithProviders';

const svc = vi.hoisted(() => ({ facilities: vi.fn(), facility: vi.fn(), setStatus: vi.fn(), setLocationVerified: vi.fn() }));
vi.mock('../../services/adminOpsService', () => ({ adminOpsService: svc }));

const pending = {
  type: 'pharmacy', id: 12, name: 'Demo NewLeaf Pharmacy', address: '1 Road', city: 'Ahmedabad', state: 'Gujarat', pincode: '380001', phone: '+91 79 0000 0000', email: null,
  latitude: 23.1, longitude: 72.5, status: 'PENDING', rejectionReason: null, reviewedAt: null, isDemo: true, locationVerified: false,
  createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), identifier: { label: 'Drug licence', value: 'DEMO-PH-0012' },
  owner: { id: 3, name: 'Demo Owner', email: 'owner@demo.local', phone: null, isActive: true }, reviewedBy: null,
};

beforeEach(() => {
  Object.values(svc).forEach((f) => f.mockReset());
  svc.facilities.mockResolvedValue({ items: [pending], meta: { page: 1, pageSize: 20, total: 1, totalPages: 1, pendingByType: { pharmacy: 1, hospital: 0, blood_bank: 0 } } });
  svc.facility.mockResolvedValue({ ...pending, allowedTransitions: ['APPROVED', 'REJECTED'] });
  svc.setStatus.mockImplementation(async (_t: string, _id: number, status: string) => ({ ...pending, status }));
});

describe('AdminApprovalsPage', () => {
  it('shows the pending queue by default', async () => {
    renderWithProviders(<AdminApprovalsPage />, { path: '/admin/approvals' });
    expect(await screen.findByText('Demo NewLeaf Pharmacy')).toBeInTheDocument();
    expect(svc.facilities).toHaveBeenCalledWith(expect.objectContaining({ type: 'pharmacy', status: 'PENDING' }));
  });

  it('requires a reason before rejecting', async () => {
    renderWithProviders(<AdminApprovalsPage />, { path: '/admin/approvals' });
    fireEvent.click(await screen.findByRole('button', { name: /review demo newleaf/i }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Reject' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/reason/i);
    expect(svc.setStatus).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText(/reason for the owner/i), { target: { value: 'Licence number does not match records' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(svc.setStatus).toHaveBeenCalledWith('pharmacy', 12, 'REJECTED', 'Licence number does not match records'));
  });

  it('approves without a reason', async () => {
    renderWithProviders(<AdminApprovalsPage />, { path: '/admin/approvals' });
    fireEvent.click(await screen.findByRole('button', { name: /review demo newleaf/i }));
    fireEvent.click(await within(screen.getByRole('dialog')).findByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(svc.setStatus).toHaveBeenCalledWith('pharmacy', 12, 'APPROVED', undefined));
  });
});

describe('validateBroadcast', () => {
  it('accepts in-app paths only', () => {
    expect(validateBroadcast('Notice', 'Planned maintenance', '/blood')).toEqual({});
    expect(validateBroadcast('Notice', 'Planned maintenance', 'https://evil.example').link).toBeDefined();
    expect(Object.keys(validateBroadcast('', 'hi', ''))).toEqual(['title', 'message']);
  });
});
