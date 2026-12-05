import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Button, Card, Icon, Meter, Pill, Stat } from '@/components/ui';

describe('Button', () => {
  it('renders a real button with type=button by default and fires onClick', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Pause</Button>);
    const btn = screen.getByRole('button', { name: 'Pause' });
    expect(btn.tagName).toBe('BUTTON');
    expect(btn.getAttribute('type')).toBe('button');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('meets the 44px touch target and supports the danger variant', () => {
    render(<Button variant="danger">Pause all agents</Button>);
    expect(screen.getByRole('button').classList.contains('min-h-11')).toBe(true);
    expect(screen.getByRole('button').classList.contains('bg-coral')).toBe(true);
  });
});

describe('Card and Pill', () => {
  it('Card adds the glow when asked', () => {
    const { container } = render(<Card glow>hero</Card>);
    expect(
      (container.firstChild as HTMLElement).classList.contains(
        'shadow-[0_0_40px_-12px_var(--color-cyan)]',
      ),
    ).toBe(true);
  });

  it('Pill maps tones to the semantic colours', () => {
    render(<Pill tone="coral">blocked</Pill>);
    expect(screen.getByText('blocked').classList.contains('text-coral')).toBe(true);
  });
});

describe('Meter', () => {
  it('is an accessible progressbar and clamps to 0–100', () => {
    render(<Meter label="Daily cap used" value={30000} max={25000} />);
    const bar = screen.getByRole('progressbar', { name: 'Daily cap used' });
    expect(bar.getAttribute('aria-valuenow')).toBe('100');
  });

  it('handles a zero max without dividing by zero', () => {
    render(<Meter label="x" value={5} max={0} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
  });
});

describe('Stat and Icon', () => {
  it('Stat renders label, value and hint', () => {
    render(<Stat label="Daily spend" value="€12.00" hint="Cap €250.00" />);
    expect(screen.getByText('Daily spend')).toBeTruthy();
    expect(screen.getByText('€12.00')).toBeTruthy();
    expect(screen.getByText('Cap €250.00')).toBeTruthy();
  });

  it('Icon is decorative (hidden from assistive tech)', () => {
    const { container } = render(<Icon name="ledger" />);
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });
});
