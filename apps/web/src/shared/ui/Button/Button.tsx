'use client';

import { cx } from '@/shared/lib/cx';
import styles from './Button.module.css';
import type { ButtonProps } from './Button.types';

export function Button({
  variant = 'ghost',
  size = 'md',
  active = false,
  className,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        styles.button,
        styles[variant],
        styles[size],
        active && styles.active,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
