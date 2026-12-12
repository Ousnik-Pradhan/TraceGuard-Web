import React, { useEffect, useState } from 'react';
import { apiRequest, ApiError, formatDateTime } from '../../lib/api.ts';
import type { Organisation, SessionInfo, UserProfile } from '../../types.ts';
import { evaluatePasswordStrength } from '../auth/AuthPages.tsx';
import { Button, NoticeBanner } from '../ui/Primitives.tsx';

interface SettingsPageProps {
  user: UserProfile;
  organisation: Organisation;
  onProfileUpdated: (user: UserProfile, org: Organisation) => void;
}

export function SettingsPage({ user, organisation, onProfileUpdated }: SettingsPageProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [orgName, setOrgName] = useState(organisation.name);
  const [profileSaving, setProfileSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const strength = evaluatePasswordStrength(newPassword);

  async function loadSessions() {
    setSessionsLoading(true);
    try {
      const res = await apiRequest<{ sessions: SessionInfo[] }>('/api/auth/sessions');
      setSessions(res.sessions);
    } catch {
      // Silent fallback
    } finally {
      setSessionsLoading(false);
    }
  }

  useEffect(() => {
    void loadSessions();
  }, []);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setProfileSaving(true);
    try {
      const res = await apiRequest<{ user: UserProfile; organisation: Organisation }>(
        '/api/settings/profile',
        {
          method: 'PATCH',
          body: JSON.stringify({
            fullName: fullName.trim(),
            orgName: orgName.trim(),
          }),
        },
      );
      onProfileUpdated(res.user, res.organisation);
      setNotice('Profile and organisation details saved.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save settings.');
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!currentPassword || !newPassword) {
      setError('Enter both your current password and a new password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    setPasswordSaving(true);
    try {
      await apiRequest('/api/settings/password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice('Password updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update password.');
    } finally {
      setPasswordSaving(false);
    }
  }

  async function handleRevokeSession(sessionId: string) {
    setError(null);
    try {
      await apiRequest(`/api/auth/sessions/${sessionId}`, { method: 'DELETE' });
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setNotice('Session revoked.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to revoke session.');
    }
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-gray-900">Settings</h1>
        <p className="text-xs text-gray-600 mt-0.5">
          Manage user profile, organisation record, password, and active sessions.
        </p>
      </div>

      {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}
      {notice && <NoticeBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />}

      {/* User Profile & Organisation */}
      <form onSubmit={handleSaveProfile} className="bg-white border border-gray-300 rounded overflow-hidden">
        <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-300 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-gray-900">User Profile &amp; Organisation</h2>
          <span className="font-mono text-[11px] text-gray-500">{organisation.id}</span>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-fullname" className="block text-xs font-medium text-gray-700 mb-1">
              Full Name
            </label>
            <input
              id="set-fullname"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full h-9 px-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
            />
          </div>
          <div>
            <label htmlFor="set-orgname" className="block text-xs font-medium text-gray-700 mb-1">
              Organisation Name
            </label>
            <input
              id="set-orgname"
              type="text"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              className="w-full h-9 px-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
            />
          </div>
        </div>

        <div className="px-4 py-2.5 bg-gray-50 border-t border-gray-300 flex items-center justify-between text-xs text-gray-600">
          <span>
            Role: <strong className="text-gray-900">{user.role}</strong> · Created{' '}
            {formatDateTime(organisation.createdAt)}
          </span>
          <Button type="submit" size="sm" loading={profileSaving}>
            Save Profile
          </Button>
        </div>
      </form>

      {/* Password Management */}
      <form onSubmit={handleChangePassword} className="bg-white border border-gray-300 rounded overflow-hidden">
        <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-300">
          <h2 className="text-xs font-semibold text-gray-900">Password Management</h2>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="cur-pwd" className="block text-xs font-medium text-gray-700 mb-1">
              Current Password
            </label>
            <input
              id="cur-pwd"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full h-9 px-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
            />
          </div>
          <div>
            <label htmlFor="new-pwd" className="block text-xs font-medium text-gray-700 mb-1">
              New Password
            </label>
            <input
              id="new-pwd"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full h-9 px-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
            />
            {newPassword && <p className="text-[11px] text-gray-500 mt-1">Strength: {strength.label}</p>}
          </div>
          <div>
            <label htmlFor="conf-pwd" className="block text-xs font-medium text-gray-700 mb-1">
              Confirm New Password
            </label>
            <input
              id="conf-pwd"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full h-9 px-2.5 text-sm text-gray-900 bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-700"
            />
          </div>
        </div>

        <div className="px-4 py-2.5 bg-gray-50 border-t border-gray-300 flex justify-end">
          <Button type="submit" size="sm" loading={passwordSaving}>
            Update Password
          </Button>
        </div>
      </form>

      {/* Active Sessions */}
      <section className="bg-white border border-gray-300 rounded overflow-hidden">
        <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-300">
          <h2 className="text-xs font-semibold text-gray-900">Account Security &amp; Sessions</h2>
        </div>

        <div className="divide-y divide-gray-200 text-xs">
          {sessionsLoading ? (
            <div className="p-4 text-gray-500">Loading sessions...</div>
          ) : sessions.length === 0 ? (
            <div className="p-4 text-gray-500">No active sessions.</div>
          ) : (
            sessions.map((s) => (
              <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-medium text-gray-900 truncate">
                    {s.userAgent}
                    {s.isCurrent && (
                      <span className="text-emerald-700 font-semibold ml-2">(Current)</span>
                    )}
                  </p>
                  <p className="text-gray-500 tabular-nums mt-0.5">
                    Signed in {formatDateTime(s.createdAt)} · Last active{' '}
                    {formatDateTime(s.lastActiveAt)}
                  </p>
                </div>
                {!s.isCurrent && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => handleRevokeSession(s.id)}
                  >
                    Revoke
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Organisation Members */}
      <section className="bg-white border border-gray-300 rounded overflow-hidden">
        <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-300 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-gray-900">Organisation Members (Planned)</h2>
          <Button type="button" size="sm" variant="secondary" disabled>
            Invite Member
          </Button>
        </div>
        <div className="px-4 py-3 flex items-center justify-between text-xs">
          <div>
            <p className="font-medium text-gray-900">{user.fullName}</p>
            <p className="text-gray-500">{organisation.name}</p>
          </div>
          <span className="font-medium text-gray-700">{user.role}</span>
        </div>
      </section>
    </div>
  );
}
