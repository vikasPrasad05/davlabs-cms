import { useState, type FormEvent } from 'react';
import { apiRequest } from '../lib/api';
import type { AuthUser } from '../lib/types';

interface LoginPageProps {
  onSuccess: (user: AuthUser) => void;
}

export function LoginPage({ onSuccess }: LoginPageProps) {
  const [mode, setMode] = useState<'login' | 'create'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/login', 'POST', {
        username: username.trim(),
        password,
      });
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateCompany(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/register-company', 'POST', {
        company_name: companyName.trim(),
        username: username.trim(),
        password,
      });
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create company');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#3A6EA5] flex items-center justify-center p-[12px]">
      <div className="win-raised w-full max-w-[440px] p-[3px]">
        <div className="win-titlebar mb-[6px]">
          <div className="flex items-center gap-[5px]">
            <span className="w-[12px] h-[12px] bg-[#FFFFFF] text-[#0A246A] font-bold text-[8px] flex items-center justify-center shrink-0">
              D
            </span>
            <span>DAVLABS ERP — Company Login</span>
          </div>
          <span className="win-title-btn">?</span>
        </div>

        <div className="p-[10px]">
          {/* Banner */}
          <div className="win-sunken bg-[#FFFFFF] p-[8px] mb-[10px] flex items-center justify-between gap-[8px]">
            <div>
              <div className="font-bold text-[14px] text-[#0A246A]">DAVLABS SOLUTIONS ERP</div>
              <div className="text-[11px] text-[#404040]">
                Client, Project, AMC &amp; Payment Management Suite
              </div>
            </div>
            <div className="text-[11px] font-bold text-[#0A246A] border border-[#808080] bg-[#D4D0C8] px-[6px] py-[2px]">
              v1.0
            </div>
          </div>

          {/* Win2K Tabs */}
          <div className="flex items-end gap-[2px] border-b border-[#FFFFFF] mb-[-1px] relative z-10">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`px-[12px] py-[4px] cursor-pointer ${
                mode === 'login' ? 'win-tab-active' : 'win-tab'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setError('');
              }}
              className={`px-[12px] py-[4px] cursor-pointer ${
                mode === 'create' ? 'win-tab-active' : 'win-tab'
              }`}
            >
              Create New Company
            </button>
          </div>

          <div className="win-raised p-[12px]">
            {error && (
              <div className="mb-[10px] p-[6px] bg-[#FFF0F0] border border-[#800000] text-[#800000] font-bold text-[12px]">
                {error}
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-[8px]">
                <div className="grid grid-cols-[110px_1fr] items-center gap-[8px]">
                  <label htmlFor="login-username" className="font-bold">
                    User ID *:
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    required
                    autoFocus
                    autoComplete="username"
                    className="win-input w-full"
                    placeholder="Enter User ID"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-[110px_1fr] items-center gap-[8px]">
                  <label htmlFor="login-password" className="font-bold">
                    Password *:
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    className="win-input w-full"
                    placeholder="Enter Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>

                <div className="pt-[6px] flex items-center justify-between gap-[8px] border-t border-[#ACA899]">
                  <button
                    type="button"
                    className="win-btn"
                    onClick={() => {
                      setMode('create');
                      setError('');
                    }}
                  >
                    + New Company
                  </button>
                  <button type="submit" disabled={submitting} className="win-btn win-btn-default">
                    {submitting ? 'Signing In...' : 'OK / Sign In'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleCreateCompany} className="space-y-[8px]">
                <div className="text-[11px] text-[#404040] mb-[4px]">
                  Creates a brand-new empty company workspace with zero pre-loaded data.
                </div>

                <div className="grid grid-cols-[120px_1fr] items-center gap-[8px]">
                  <label htmlFor="reg-company" className="font-bold">
                    Company Name *:
                  </label>
                  <input
                    id="reg-company"
                    type="text"
                    required
                    autoFocus
                    className="win-input w-full"
                    placeholder="e.g. Acme Web Studio"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-[120px_1fr] items-center gap-[8px]">
                  <label htmlFor="reg-username" className="font-bold">
                    Admin User ID *:
                  </label>
                  <input
                    id="reg-username"
                    type="text"
                    required
                    autoComplete="username"
                    className="win-input w-full"
                    placeholder="e.g. acmeadmin"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-[120px_1fr] items-center gap-[8px]">
                  <label htmlFor="reg-password" className="font-bold">
                    Password *:
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    minLength={4}
                    autoComplete="new-password"
                    className="win-input w-full"
                    placeholder="Minimum 4 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-[120px_1fr] items-center gap-[8px]">
                  <label htmlFor="reg-confirm" className="font-bold">
                    Confirm Pass *:
                  </label>
                  <input
                    id="reg-confirm"
                    type="password"
                    required
                    minLength={4}
                    autoComplete="new-password"
                    className="win-input w-full"
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>

                <div className="pt-[6px] flex items-center justify-end gap-[6px] border-t border-[#ACA899]">
                  <button
                    type="button"
                    className="win-btn"
                    onClick={() => {
                      setMode('login');
                      setError('');
                    }}
                  >
                    Back to Login
                  </button>
                  <button type="submit" disabled={submitting} className="win-btn win-btn-default">
                    {submitting ? 'Creating...' : 'Create Company'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
