import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, LogIn, UserPlus, X } from 'lucide-react';
import { ApiError, loginAccount, registerAccount, type ApiUser } from '../api';
import { getTownHallAssetUrl } from '../assets';
import { GameAsset } from './GameAsset';

type AuthTab = 'login' | 'register';

interface AuthModalProps {
  initialTab?: AuthTab;
  onSuccess: (user: ApiUser, mode: AuthTab) => void;
  onClose: () => void;
}

interface FieldErrors {
  email?: string;
  password?: string;
  displayName?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LEN = 8;

function validateFields(
  tab: AuthTab,
  values: { email: string; password: string; displayName: string },
): FieldErrors {
  const errs: FieldErrors = {};
  const email = values.email.trim();
  if (!email) {
    errs.email = 'Enter your email address.';
  } else if (!EMAIL_RE.test(email)) {
    errs.email = 'Enter a valid email address (for example, chief@example.com).';
  }

  if (!values.password) {
    errs.password = 'Enter your password.';
  } else if (tab === 'register' && values.password.length < MIN_PASSWORD_LEN) {
    errs.password = `Password must be at least ${MIN_PASSWORD_LEN} characters long.`;
  }

  if (tab === 'register' && values.displayName.trim().length > 60) {
    errs.displayName = 'Display name must be 60 characters or fewer.';
  }

  return errs;
}

export function AuthModal({ initialTab = 'login', onSuccess, onClose }: AuthModalProps) {
  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<{ email?: boolean; password?: boolean; displayName?: boolean }>({});
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    emailRef.current?.focus();
  }, [tab]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setFieldErrors({});
    setServerError(null);
    setTouched({});
  };

  const recheckIfShown = (
    field: keyof FieldErrors,
    nextValues: { email: string; password: string; displayName: string },
  ) => {
    if (!fieldErrors[field]) return;
    const updated = validateFields(tab, nextValues);
    setFieldErrors((prev) => ({ ...prev, [field]: updated[field] }));
  };

  const handleBlur = (field: keyof FieldErrors) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const errs = validateFields(tab, { email, password, displayName });
    setFieldErrors((prev) => ({ ...prev, [field]: errs[field] }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);

    const errs = validateFields(tab, { email, password, displayName });
    setFieldErrors(errs);
    setTouched({ email: true, password: true, displayName: true });

    if (Object.keys(errs).length > 0) {
      if (errs.email) emailRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const user =
        tab === 'login'
          ? await loginAccount({ email, password })
          : await registerAccount({ email, password, displayName });
      onSuccess(user, tab);
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError('Something went wrong while connecting to the server. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const passwordLen = password.length;
  const passwordReady = passwordLen >= MIN_PASSWORD_LEN;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--bg-scrim)] p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="animate-modal-in pb-safe max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-b-0 border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl sm:rounded-2xl sm:border-b sm:p-6">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-strong)] sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <GameAsset
              src={getTownHallAssetUrl(16)}
              alt="Town Hall"
              width={44}
              height={44}
              category="townhall"
              pedestal
              decorative
            />
            <div>
              <h2
                id="auth-modal-title"
                className="font-display text-lg font-bold text-[var(--text-primary)] sm:text-xl"
              >
                {tab === 'login' ? 'Sign in to EiClashTracker' : 'Create your account'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Sync villages, timers, and discounts across devices.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--text-primary)] disabled:opacity-50"
            aria-label="Close sign in dialog"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Mode switcher tabs */}
        <div
          role="tablist"
          aria-label="Authentication mode"
          className="mt-5 grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'login'}
            onClick={() => switchTab('login')}
            className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors ${
              tab === 'login'
                ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'register'}
            onClick={() => switchTab('register')}
            className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors ${
              tab === 'register'
                ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Create account
          </button>
        </div>

        {serverError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-[var(--status-danger)]/45 bg-[var(--status-danger)]/12 px-3.5 py-3 text-sm text-[var(--status-danger-text)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          {tab === 'register' && (
            <div>
              <label
                htmlFor="auth-display-name"
                className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]"
              >
                Chief name <span className="text-xs font-normal text-[var(--text-muted)]">(optional)</span>
              </label>
              <input
                id="auth-display-name"
                type="text"
                autoComplete="name"
                value={displayName}
                onChange={(e) => {
                  const val = e.target.value;
                  setDisplayName(val);
                  recheckIfShown('displayName', { email, password, displayName: val });
                }}
                onBlur={() => handleBlur('displayName')}
                aria-invalid={Boolean(touched.displayName && fieldErrors.displayName)}
                aria-describedby={fieldErrors.displayName ? 'auth-display-name-error' : undefined}
                placeholder="e.g. Chief Erick"
                className="min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3.5 py-2 text-base text-[var(--text-primary)] placeholder-[var(--text-muted)] transition-colors focus:border-[var(--accent-gold)] focus:outline-none sm:text-sm"
              />
              {touched.displayName && fieldErrors.displayName && (
                <p
                  id="auth-display-name-error"
                  role="alert"
                  className="mt-1 text-xs text-[var(--status-danger-text)]"
                >
                  {fieldErrors.displayName}
                </p>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]"
            >
              Email address <span className="text-[var(--accent-gold)]" aria-hidden="true">*</span>
            </label>
            <input
              ref={emailRef}
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => {
                const val = e.target.value;
                setEmail(val);
                recheckIfShown('email', { email: val, password, displayName });
              }}
              onBlur={() => handleBlur('email')}
              aria-invalid={Boolean(touched.email && fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
              placeholder="chief@example.com"
              className={`min-h-[44px] w-full rounded-lg border bg-[var(--bg-surface-sunken)] px-3.5 py-2 text-base text-[var(--text-primary)] placeholder-[var(--text-muted)] transition-colors focus:border-[var(--accent-gold)] focus:outline-none sm:text-sm ${
                touched.email && fieldErrors.email
                  ? 'border-[var(--status-danger)]'
                  : 'border-[var(--border-subtle)]'
              }`}
            />
            {touched.email && fieldErrors.email && (
              <p
                id="auth-email-error"
                role="alert"
                className="mt-1 text-xs text-[var(--status-danger-text)]"
              >
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]"
            >
              Password <span className="text-[var(--accent-gold)]" aria-hidden="true">*</span>
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => {
                  const val = e.target.value;
                  setPassword(val);
                  recheckIfShown('password', { email, password: val, displayName });
                }}
                onBlur={() => handleBlur('password')}
                aria-invalid={Boolean(touched.password && fieldErrors.password)}
                aria-describedby="auth-password-help auth-password-error"
                placeholder={tab === 'register' ? 'At least 8 characters' : 'Enter your password'}
                className={`min-h-[44px] w-full rounded-lg border bg-[var(--bg-surface-sunken)] py-2 pr-12 pl-3.5 text-base text-[var(--text-primary)] placeholder-[var(--text-muted)] transition-colors focus:border-[var(--accent-gold)] focus:outline-none sm:text-sm ${
                  touched.password && fieldErrors.password
                    ? 'border-[var(--status-danger)]'
                    : 'border-[var(--border-subtle)]'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute top-1/2 right-1 inline-flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-surface-raised)] hover:text-[var(--text-primary)]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            {tab === 'register' && (
              <div id="auth-password-help" className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                <span
                  className={`inline-flex items-center gap-1 ${
                    passwordReady ? 'text-[var(--status-success-text)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {passwordReady && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  Minimum {MIN_PASSWORD_LEN} characters
                </span>
                <span className="tabular-nums text-[var(--text-muted)]">
                  {passwordLen}/{MIN_PASSWORD_LEN}+
                </span>
              </div>
            )}

            {touched.password && fieldErrors.password && (
              <p
                id="auth-password-error"
                role="alert"
                className="mt-1 text-xs text-[var(--status-danger-text)]"
              >
                {fieldErrors.password}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent-gold)] px-5 py-2.5 text-sm font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {tab === 'login' ? 'Signing in...' : 'Creating account...'}
              </>
            ) : tab === 'login' ? (
              <>
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Sign in
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Create account
              </>
            )}
          </button>

          <p className="text-center text-xs text-[var(--text-muted)]">
            No account required — you can always keep using EiClashTracker locally in this browser.
          </p>
        </form>
      </div>
    </div>
  );
}
