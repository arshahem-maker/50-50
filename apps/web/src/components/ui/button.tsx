import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'ghost' | 'danger';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-cyan text-bg hover:brightness-110',
  ghost: 'border border-line bg-transparent text-text hover:bg-panel2',
  danger: 'bg-coral text-bg hover:brightness-110',
};

/** Real <button>, 44px minimum touch target, cyan focus ring from globals.css. */
export function Button({
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-11 items-center justify-center rounded-control px-4 font-medium transition disabled:opacity-50 ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
