import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../lib/api';
import { formatDate } from '../lib/format';
import type { AuditLogRecord, AuthUser, TeamMember } from '../lib/types';

interface TeamPageProps {
  user: AuthUser;
  onStatus: (msg: string, isErr?: boolean) => void;
  refreshKey: number;
}

export function TeamPage({ user, onStatus, refreshKey }: TeamPageProps) {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'Staff' | 'Admin'>('Staff');
  const [adding, setAdding] = useState(false);

  const isAdmin = user.role === 'Admin';

  async function load() {
    setLoading(true);
    try {
      const [teamRes, logRes] = await Promise.all([
        apiRequest<{ members: TeamMember[] }>('/api/team'),
        apiRequest<{ logs: AuditLogRecord[] }>('/api/audit-logs'),
      ]);
      setMembers(teamRes.members);
      setLogs(logRes.logs);
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Failed to load team data', true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [refreshKey]);

  async function handleAddMember(e: FormEvent) {
    e.preventDefault();
    setAdding(true);
    try {
      await apiRequest('/api/team', 'POST', {
        username: newUsername,
        password: newPassword,
        role: newRole,
      });
      setNewUsername('');
      setNewPassword('');
      setNewRole('Staff');
      onStatus(`Added team member "${newUsername}".`);
      await load();
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Failed to add member', true);
    } finally {
      setAdding(false);
    }
  }

  async function handleRoleChange(memberId: number, role: string) {
    try {
      await apiRequest(`/api/team/${memberId}`, 'PATCH', { role });
      onStatus('Member role updated.');
      await load();
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Failed to update role', true);
    }
  }

  async function handleDeleteMember(m: TeamMember) {
    if (!confirm(`Remove team member "${m.username}"?`)) return;
    try {
      await apiRequest(`/api/team/${m.id}`, 'DELETE');
      onStatus(`Removed "${m.username}".`);
      await load();
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Failed to remove member', true);
    }
  }

  return (
    <div className="space-y-[10px]">
      {/* Team Members */}
      <section className="win-raised p-[8px] space-y-[8px]">
        <div className="flex flex-wrap items-center justify-between gap-[6px] border-b border-[#808080] pb-[4px]">
          <span className="font-bold text-[#0A246A]">Team Members &amp; Roles ({user.company_name})</span>
          <span className="text-[11px] text-[#404040]">
            Your Role: <strong>{user.role}</strong> ({user.role === 'Admin' ? 'Full Access' : 'Create / Edit only — Delete disabled'})
          </span>
        </div>

        {isAdmin && (
          <form onSubmit={handleAddMember} className="win-sunken bg-white p-[8px] flex flex-wrap items-end gap-[8px]">
            <div>
              <label htmlFor="tm-user" className="block text-[11px] font-bold">New User ID *:</label>
              <input
                id="tm-user"
                type="text"
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="e.g. rahul_staff"
                className="win-input w-[160px]"
              />
            </div>
            <div>
              <label htmlFor="tm-pass" className="block text-[11px] font-bold">Password *:</label>
              <input
                id="tm-pass"
                type="password"
                required
                minLength={4}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 4 chars"
                className="win-input w-[140px]"
              />
            </div>
            <div>
              <label htmlFor="tm-role" className="block text-[11px] font-bold">Role:</label>
              <select
                id="tm-role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as 'Staff' | 'Admin')}
                className="win-select"
              >
                <option value="Staff">Staff (No Delete)</option>
                <option value="Admin">Admin (Full Access)</option>
              </select>
            </div>
            <button type="submit" disabled={adding} className="win-btn win-btn-default">
              {adding ? 'Adding...' : '+ Add Member'}
            </button>
          </form>
        )}

        <div className="win-grid-wrap">
          <table className="win-grid">
            <thead>
              <tr>
                <th>User ID</th>
                <th>Role</th>
                <th>Created</th>
                {isAdmin && <th className="text-center w-[1%] whitespace-nowrap">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={isAdmin ? 4 : 3}>Loading team...</td></tr>
              ) : (
                members.map((m) => (
                  <tr key={m.id}>
                    <td className="font-bold">
                      {m.username}
                      {m.id === user.id && <span className="ml-[6px] text-[11px] text-[#0A246A]">(You)</span>}
                    </td>
                    <td>
                      {isAdmin && m.id !== user.id ? (
                        <select
                          value={m.role}
                          onChange={(e) => handleRoleChange(m.id, e.target.value)}
                          className="win-select"
                        >
                          <option value="Staff">Staff</option>
                          <option value="Admin">Admin</option>
                        </select>
                      ) : (
                        <span className="font-bold">{m.role}</span>
                      )}
                    </td>
                    <td className="tabular-nums">{formatDate(m.created_at.slice(0, 10))}</td>
                    {isAdmin && (
                      <td className="text-center whitespace-nowrap">
                        {m.id !== user.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteMember(m)}
                            className="win-btn win-btn-sm"
                          >
                            Remove
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Multi-PC Cloud Sync Info */}
      <section className="win-raised p-[8px] space-y-[4px]">
        <div className="font-bold text-[#0A246A]">Multi-PC Live Sync (.exe Cloud Connection)</div>
        <div className="text-[12px] text-[#333333]">
          Teeno team members ko same live data access dene ke liye app ko Cloudflare par deploy karein (<code>npm run deploy</code>) aur desktop <code>.exe</code> me <code>DAVLABS_SERVER_URL</code> environment variable ya <code>server-config.json</code> me deployed URL set karein.
        </div>
      </section>

      {/* Audit Log */}
      <section className="win-raised p-[8px] space-y-[6px]">
        <div className="font-bold text-[#0A246A]">Activity / Audit Log (Latest 200 Actions)</div>
        <div className="win-grid-wrap max-h-[300px] overflow-auto">
          <table className="win-grid">
            <thead>
              <tr>
                <th>Time</th>
                <th>User</th>
                <th>Action</th>
                <th>Module</th>
                <th>Endpoint</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr><td colSpan={5}>No activity logged yet.</td></tr>
              ) : (
                logs.map((lg) => (
                  <tr key={lg.id}>
                    <td className="tabular-nums whitespace-nowrap">{lg.created_at}</td>
                    <td className="font-bold">{lg.username}</td>
                    <td>
                      <span
                        className={`font-bold ${
                          lg.action === 'DELETE'
                            ? 'text-[#800000]'
                            : lg.action === 'POST'
                              ? 'text-[#008000]'
                              : 'text-[#0A246A]'
                        }`}
                      >
                        {lg.action}
                      </span>
                    </td>
                    <td>{lg.entity_type}</td>
                    <td className="font-mono text-[11px]">{lg.details}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

