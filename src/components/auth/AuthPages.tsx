import React, { useMemo, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { apiRequest, ApiError, setAuthToken } from '../../lib/api.ts';
import type { Organisation, UserProfile } from '../../types.ts';
import { Button, Modal, NoticeBanner } from '../ui/Primitives.tsx';

interface AuthSuccessPayload {
  token: string;
  user: UserProfile;
  organisation: Organisation;
}

interface AuthPagesProps {
  onAuthenticated: (user: UserProfile, org: Organisation) => void;
}

export function evaluatePasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  checks: { length: boolean; lettersAndNumbers: boolean; mixedCase: boolean; symbol: boolean };
} {
  const checks = {
    length: password.length >= 8,
    lettersAndNumbers: /[A-Za-z]/.test(password) && /[0-9]/.test(password),
    mixedCase: /[a-z]/.test(password) && /[A-Z]/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };

  if (!password) {
    return { score: 0, label: 'Not entered', checks };
  }
  let score = 0;
  if (checks.length) score++;
  if (checks.lettersAndNumbers) score++;
  if (checks.mixedCase) score++;
  if (checks.symbol || password.length >= 12) score++;

  const clamped = Math.min(4, Math.max(1, score)) as 1 | 2 | 3 | 4;
  const labels: Record<1 | 2 | 3 | 4, string> = {
    1: 'Weak',
    2: 'Fair',
    3: 'Strong',
    4: 'Very strong',
  };
  return { score: clamped, label: labels[clamped], checks };
}

export function AuthPages({ onAuthenticated }: AuthPagesProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  function switchMode(next: 'login' | 'register') {
    setMode(next);
    setError(null);
    setPassword('');
    setConfirmPassword('');
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!orgName.trim() || !password) {
      setError('Organisation name and password are required.');
      return;
    }

    setLoading(true);
    try {
      const data = await apiRequest<AuthSuccessPayload>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          orgName: orgName.trim(),
          password,
          rememberMe,
        }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user, data.organisation);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (orgName.trim().length < 2) {
      setError('Organisation name must be at least 2 characters.');
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setError('Password must be at least 8 characters and include letters and numbers.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const data = await apiRequest<AuthSuccessPayload>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          orgName: orgName.trim(),
          password,
          confirmPassword,
        }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user, data.organisation);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  }

  const strengthBarColors = ['bg-gray-200', 'bg-red-600', 'bg-amber-500', 'bg-blue-600', 'bg-emerald-600'];

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col">
      <header className="h-12 bg-white border-b border-gray-300 px-6 flex items-center justify-between">
        <span className="text-sm font-bold tracking-tight text-gray-900">TraceGuard</span>
        <div className="flex items-center gap-4 text-xs">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`cursor-pointer ${
              mode === 'login' ? 'font-semibold text-blue-700' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`cursor-pointer ${
              mode === 'register'
                ? 'font-semibold text-blue-700'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Register
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white border border-gray-300 rounded">
          <div className="px-6 py-4 bg-gray-50 border-b border-gray-300">
            <h1 className="text-base font-semibold text-gray-900">
              {mode === 'login' ? 'Organisation Sign In' : 'Create Organisation Account'}
            </h1>
            <p className="text-xs text-gray-600 mt-0.5">
              {mode === 'login'
                ? 'Enter your organisation credentials to continue.'
                : 'Register a new isolated organisation workspace.'}
            </p>
          </div>

          <div className="p-6">
            {error && (
              <div className="mb-4">
                <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="login-org" className="block text-xs font-medium text-gray-700 mb-1">
                    Organisation Name
                  </label>
                  <input
                    id="login-org"
                    type="text"
                    autoComplete="organization"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full h-9 px-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="login-password" className="block text-xs font-medium text-gray-700">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => setForgotOpen(true)}
                      className="text-xs text-blue-700 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full h-9 pl-2.5 pr-9 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 px-2.5 flex items-center text-gray-500 hover:text-gray-800 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-3.5 h-3.5 rounded-sm border-gray-300 text-blue-700 focus:ring-blue-700"
                  />
                  <span>Remember me</span>
                </label>

                <Button type="submit" loading={loading} className="w-full">
                  Sign in
                </Button>

                <div className="pt-3 border-t border-gray-200 text-xs text-gray-600 text-center">
                  Need an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="text-blue-700 font-medium hover:underline cursor-pointer"
                  >
                    Register organisation
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="reg-fullname" className="block text-xs font-medium text-gray-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="reg-fullname"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full h-9 px-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="reg-org" className="block text-xs font-medium text-gray-700 mb-1">
                    Organisation Name
                  </label>
                  <input
                    id="reg-org"
                    type="text"
                    autoComplete="organization"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full h-9 px-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="reg-password" className="block text-xs font-medium text-gray-700 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full h-9 pl-2.5 pr-9 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 px-2.5 flex items-center text-gray-500 hover:text-gray-800 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="mt-2 space-y-1">
                    <div className="grid grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-1 ${
                            strength.score >= step ? strengthBarColors[strength.score] : 'bg-gray-200'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="text-xs text-gray-500">
                      Strength: {strength.label} (min. 8 characters, letters &amp; numbers)
                    </p>
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-confirm" className="block text-xs font-medium text-gray-700 mb-1">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <input
                      id="reg-confirm"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full h-9 pl-2.5 pr-9 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute inset-y-0 right-0 px-2.5 flex items-center text-gray-500 hover:text-gray-800 cursor-pointer"
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <Button type="submit" loading={loading} className="w-full">
                  Create Account
                </Button>

                <div className="pt-3 border-t border-gray-200 text-xs text-gray-600 text-center">
                  Already registered?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="text-blue-700 font-medium hover:underline cursor-pointer"
                  >
                    Sign in
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </main>

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Password Recovery"
        description="Organisation credential reset"
      >
        <div className="space-y-4 text-sm text-gray-700 leading-relaxed">
          <p>
            Workspaces authenticate using Organisation Name and password without mandatory email
            binding. Email-based password recovery is scheduled for a future release.
          </p>
          <p>
            Contact your organisation administrator to reset credentials, or register a new workspace.
          </p>
          <div className="flex justify-end">
            <Button type="button" size="sm" onClick={() => setForgotOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
