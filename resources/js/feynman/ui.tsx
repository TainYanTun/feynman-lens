import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function cx(...classes: Array<string | false | null | undefined>): string {
    return classes.filter(Boolean).join(' ');
}

type ButtonVariant = 'primary' | 'outline' | 'ghost';
type ButtonSize = 'sm' | 'md';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
    primary:
        'bg-[var(--blue)] text-[var(--on-blue)] border border-transparent hover:brightness-110 active:brightness-95',
    outline:
        'border border-[var(--line-strong)] bg-[var(--editor)] text-[var(--ink)] hover:border-[var(--muted)] hover:bg-[var(--panel)]',
    ghost: 'border border-transparent text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--ink)]',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
    sm: 'h-7 gap-1.5 px-2.5 text-[12px]',
    md: 'h-8 gap-2 px-3.5 text-[13px]',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant;
    size?: ButtonSize;
}

export function Button({ variant = 'primary', size = 'md', className, children, ...props }: ButtonProps) {
    return (
        <button
            className={cx(
                'inline-flex items-center justify-center rounded-[5px] font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-[var(--blue)] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40',
                BUTTON_VARIANTS[variant],
                BUTTON_SIZES[size],
                className,
            )}
            {...props}
        >
            {children}
        </button>
    );
}

type BadgeTone = 'neutral' | 'blue' | 'red' | 'green' | 'yellow' | 'cyan';

const BADGE_TONES: Record<BadgeTone, string> = {
    neutral: 'border-[var(--line)] text-[var(--muted)]',
    blue: 'border-[var(--blue)]/40 text-[var(--blue)] bg-[var(--blue-wash)]',
    red: 'border-[var(--red)]/40 text-[var(--red)] bg-[var(--red-wash)]',
    green: 'border-[var(--green)]/40 text-[var(--green)] bg-[var(--green-wash)]',
    yellow: 'border-[var(--yellow)]/40 text-[var(--yellow)]',
    cyan: 'border-[var(--cyan)]/40 text-[var(--cyan)]',
};

export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
    return (
        <span
            className={cx(
                'inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-[1px] font-mono text-[10px] tracking-wide uppercase',
                BADGE_TONES[tone],
            )}
        >
            {children}
        </span>
    );
}

export function Wordmark({ className }: { className?: string }) {
    return (
        <span className={cx('flex items-center gap-2.5', className)}>
            <span aria-hidden className="h-2 w-2 rounded-full bg-[var(--blue)]" />
            <span className="font-mono text-[13px] font-semibold tracking-tight text-[var(--ink-strong)]">
                Feynman Lens
            </span>
        </span>
    );
}

export function FeynmanScene({ className }: { className?: string }) {
    return (
        <div
            role="img"
            aria-label="Richard Feynman at a blackboard, rendered in ASCII"
            className={cx('feynman-scene block w-full', className)}
        />
    );
}

export function Kbd({ children }: { children: ReactNode }) {
    return (
        <kbd className="rounded-[3px] border border-[var(--line-strong)] bg-[var(--panel)] px-1 py-[1px] font-mono text-[10px] text-[var(--muted)]">
            {children}
        </kbd>
    );
}

export function Dot({ tone = 'green', pulse = false }: { tone?: BadgeTone; pulse?: boolean }) {
    const color = tone === 'neutral' ? 'var(--subtle)' : `var(--${tone === 'blue' ? 'blue' : tone})`;

    return (
        <span
            aria-hidden
            className={cx('inline-block h-[7px] w-[7px] rounded-full', pulse && 'animate-pulse')}
            style={{ background: color }}
        />
    );
}

export function SunIcon() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-4 w-4">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
    );
}

export function MoonIcon() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-4 w-4">
            <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.5 6.5 0 0 0 9.8 9.8Z" />
        </svg>
    );
}

export function ArrowIcon() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5">
            <path d="M5 12h14m-6-6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

export function CheckIcon() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="h-3.5 w-3.5">
            <path d="m5 12 4 4L19 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

export function PlayIcon() {
    return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-3 w-3">
            <path d="M8 5.5v13l11-6.5-11-6.5Z" />
        </svg>
    );
}
