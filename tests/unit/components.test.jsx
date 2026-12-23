// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import Logo from '../../src/components/Logo';
import StatusBadge from '../../src/components/StatusBadge';
import PasswordInput from '../../src/components/PasswordInput';

vi.mock('next/image', () => ({
  default: ({ src, alt, width, height }) => <img src={src} alt={alt} width={width} height={height} />
}));

describe('StatusBadge', () => {
  it('renders the label and status styling for a known status', () => {
    render(<StatusBadge status="AWAITING_APPROVAL" />);

    expect(screen.getByText('Waiting for price approval')).toHaveClass('bg-rose-100');
  });

  it('uses the raw status and neutral styling for an unknown status', () => {
    render(<StatusBadge status="NEW_STATUS" />);

    expect(screen.getByText('NEW_STATUS')).toHaveClass('bg-slate-100');
  });
});

describe('Logo', () => {
  it('renders the brand name and accessible logo image', () => {
    render(<Logo />);

    expect(screen.getByRole('img', { name: 'ApnaRider logo' })).toHaveAttribute('src', '/logo-mark.png');
    expect(screen.getByText('Rider')).toBeInTheDocument();
  });
});

describe('PasswordInput', () => {
  it('toggles password visibility while preserving input attributes', () => {
    render(<PasswordInput name="password" minLength={8} placeholder="Password" />);

    const input = screen.getByPlaceholderText('Password');
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('name', 'password');
    expect(input).toHaveAttribute('minlength', '8');
    expect(input).toHaveClass('pr-10');

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveAttribute('type', 'password');
  });
});
