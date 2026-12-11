import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LocationControl } from './LocationControl';

function setup(onManual = vi.fn()) {
  render(<LocationControl location={null} status="idle" error={null} onLocate={vi.fn()} onManual={onManual} onClear={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /enter coordinates manually/i }));
  return onManual;
}

describe('LocationControl manual fallback', () => {
  it('rejects out-of-range coordinates', () => {
    const onManual = setup();
    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText(/longitude/i), { target: { value: '72.5' } });
    fireEvent.click(screen.getByRole('button', { name: /set location/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/between -90 and 90/i);
    expect(onManual).not.toHaveBeenCalled();
  });

  it('passes valid coordinates through unchanged', () => {
    const onManual = setup();
    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: '23.0225' } });
    fireEvent.change(screen.getByLabelText(/longitude/i), { target: { value: '72.5714' } });
    fireEvent.click(screen.getByRole('button', { name: /set location/i }));
    expect(onManual).toHaveBeenCalledWith(23.0225, 72.5714);
  });
});
