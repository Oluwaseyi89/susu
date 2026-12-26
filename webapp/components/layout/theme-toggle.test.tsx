import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeToggle } from '@/components/layout/theme-toggle';

let systemDark = false;
let listeners: Array<() => void> = [];

beforeEach(() => {
  systemDark = false;
  listeners = [];
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      get matches() {
        return query.includes('dark') && systemDark;
      },
      media: query,
      addEventListener: (_: string, listener: () => void) => listeners.push(listener),
      removeEventListener: (_: string, listener: () => void) => {
        listeners = listeners.filter((l) => l !== listener);
      },
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const theme = () => document.documentElement.getAttribute('data-theme');

describe('ThemeToggle', () => {
  it('switches theme, saves the choice and sets data-theme on <html>', async () => {
    render(<ThemeToggle />);

    await userEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect(theme()).toBe('dark');
    expect(window.localStorage.getItem('susu-theme')).toBe('dark');

    await userEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect(theme()).toBe('light');
    expect(window.localStorage.getItem('susu-theme')).toBe('light');
  });

  it('follows the system theme when nothing is saved', () => {
    render(<ThemeToggle />);

    systemDark = true;
    act(() => listeners.forEach((listener) => listener()));

    expect(theme()).toBe('dark');
    expect(screen.getByRole('button', { name: 'Switch to light mode' })).toBeInTheDocument();
  });

  it('keeps a saved choice when the system theme changes', () => {
    window.localStorage.setItem('susu-theme', 'light');
    document.documentElement.setAttribute('data-theme', 'light');
    render(<ThemeToggle />);

    systemDark = true;
    act(() => listeners.forEach((listener) => listener()));

    expect(theme()).toBe('light');
  });
});
