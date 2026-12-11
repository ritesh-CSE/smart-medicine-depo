import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RegisterPage } from './RegisterPage';
import { LocationProbe, makeUser, renderWithProviders } from '../../test/renderWithProviders';
import { ApiError } from '../../lib/api';

function setup(register = vi.fn()) {
  renderWithProviders(<RegisterPage />, {
    path: '/register',
    auth: { register },
    extraRoutes: [{ path: '/dashboard/hospital', element: <LocationProbe /> }],
  });
  return register;
}

const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('RegisterPage', () => {
  it('offers the four self-service roles and never Administrator', () => {
    setup();
    const options = within(screen.getByLabelText(/account type/i)).getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['User', 'Pharmacy owner', 'Hospital operator', 'Blood bank operator']);
  });

  it('explains weak passwords and mismatched confirmation', async () => {
    const register = setup();
    fill(/full name/i, 'Asha Patel');
    fill(/^email/i, 'asha@example.test');
    fill(/^password/i, 'weakpass');
    fill(/confirm password/i, 'different');
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByText(/password needs an uppercase letter, a digit/i)).toBeInTheDocument();
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('submits the chosen role and redirects to its dashboard', async () => {
    const register = setup(vi.fn().mockResolvedValue(makeUser('HOSPITAL_OPERATOR')));
    fireEvent.change(screen.getByLabelText(/account type/i), { target: { value: 'HOSPITAL_OPERATOR' } });
    fill(/full name/i, 'Ravi Shah');
    fill(/^email/i, 'ravi@example.test');
    fill(/^password/i, 'Str0ngPass');
    fill(/confirm password/i, 'Str0ngPass');
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/dashboard/hospital'));
    expect(register).toHaveBeenCalledWith({ name: 'Ravi Shah', email: 'ravi@example.test', password: 'Str0ngPass', role: 'HOSPITAL_OPERATOR' });
  });

  it('maps server-side field errors onto the form', async () => {
    setup(vi.fn().mockRejectedValue(new ApiError('An account with this email already exists', 409, 'CONFLICT')));
    fill(/full name/i, 'Dup Person');
    fill(/^email/i, 'user@demo.local');
    fill(/^password/i, 'Str0ngPass');
    fill(/confirm password/i, 'Str0ngPass');
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already exists');
  });
});
