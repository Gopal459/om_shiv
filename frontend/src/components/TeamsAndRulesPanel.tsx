import React, { useEffect, useState } from 'react';
import { Users, GitBranch, PlusCircle, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';

interface StaffOption {
  employee_id: string;
  name: string;
  role_code?: string;
}

interface Props {
  mode: 'TEAMS' | 'RULES';
  staff: StaffOption[];
  roles: Array<{ code: string; name: string }>;
}

export const TeamsAndRulesPanel: React.FC<Props> = ({ mode, staff, roles }) => {
  const uniqueStaff = React.useMemo(() => {
    const seenIds = new Set<string>();
    const seenNameRole = new Set<string>();
    return staff.filter((s) => {
      if (seenIds.has(s.employee_id)) return false;
      seenIds.add(s.employee_id);
      const key = `${s.name.trim().toLowerCase()}|${s.role_code || ''}`;
      if (seenNameRole.has(key)) return false;
      seenNameRole.add(key);
      return true;
    });
  }, [staff]);
  const [teams, setTeams] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Team form
  const [teamName, setTeamName] = useState('');
  const [teamCity, setTeamCity] = useState('Alwar');
  const [leaderId, setLeaderId] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);

  // Rule form
  const [ruleName, setRuleName] = useState('');
  const [rulePriority, setRulePriority] = useState(100);
  const [ruleLeadType, setRuleLeadType] = useState('');
  const [ruleCity, setRuleCity] = useState('');
  const [ruleTargetType, setRuleTargetType] = useState<'ROLE_ROUND_ROBIN' | 'TEAM' | 'EMPLOYEE'>('ROLE_ROUND_ROBIN');
  const [ruleTargetRole, setRuleTargetRole] = useState('TELECALLER');
  const [ruleTargetTeam, setRuleTargetTeam] = useState('');
  const [ruleTargetEmp, setRuleTargetEmp] = useState('');

  const getHeaders = () => {
    const token = localStorage.getItem('access_token');
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [tRes, rRes] = await Promise.all([
        fetch('/v1/admin/teams', { headers: getHeaders() }),
        fetch('/v1/admin/assignment-rules', { headers: getHeaders() }),
      ]);
      if (tRes.ok) setTeams(await tRes.json());
      if (rRes.ok) setRules(await rRes.json());
    } catch (e: any) {
      setError(e.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [mode]);

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      const res = await fetch('/v1/admin/teams', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          name: teamName,
          city: teamCity || undefined,
          leader_employee_id: leaderId || undefined,
          member_employee_ids: selectedMembers,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.detail || 'Failed to create team');
      setSuccess(`Team "${data.name}" created!`);
      setTeamName('');
      setSelectedMembers([]);
      loadData();
    } catch (e: any) {
      setError(e.message || 'Failed to create team');
    }
  };

  const handleDeleteTeam = async (id: number) => {
    setError('');
    try {
      const res = await fetch(`/v1/admin/teams/${id}`, { method: 'DELETE', headers: getHeaders() });
      if (!res.ok) throw new Error('Failed to delete team');
      loadData();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      const res = await fetch('/v1/admin/assignment-rules', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          name: ruleName,
          priority: Number(rulePriority) || 100,
          lead_type: ruleLeadType || undefined,
          city: ruleCity || undefined,
          target_type: ruleTargetType,
          target_role_code: ruleTargetType === 'ROLE_ROUND_ROBIN' ? ruleTargetRole : undefined,
          target_team_id: ruleTargetType === 'TEAM' && ruleTargetTeam ? Number(ruleTargetTeam) : undefined,
          target_employee_id: ruleTargetType === 'EMPLOYEE' ? ruleTargetEmp : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.detail || 'Failed to create assignment rule');
      setSuccess(`Assignment rule "${data.name}" created!`);
      setRuleName('');
      loadData();
    } catch (e: any) {
      setError(e.message || 'Failed to create rule');
    }
  };

  const handleDeleteRule = async (id: number) => {
    setError('');
    try {
      const res = await fetch(`/v1/admin/assignment-rules/${id}`, { method: 'DELETE', headers: getHeaders() });
      if (!res.ok) throw new Error('Failed to delete rule');
      loadData();
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {success}
        </div>
      )}

      {mode === 'TEAMS' ? (
        <>
          <form onSubmit={handleCreateTeam} className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-500" /> Create Sales / Ops Team
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                required
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Team Name (e.g. Alwar North Sales)"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
              />
              <input
                value={teamCity}
                onChange={(e) => setTeamCity(e.target.value)}
                placeholder="City (e.g. Alwar)"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
              />
              <select
                value={leaderId}
                onChange={(e) => setLeaderId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
              >
                <option value="">Select Team Leader (Optional)</option>
                {uniqueStaff.map((s) => (
                  <option key={s.employee_id} value={s.employee_id}>
                    {s.name} ({s.employee_id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Team Members</label>
              <div className="flex flex-wrap gap-2">
                {uniqueStaff.map((s) => {
                  const checked = selectedMembers.includes(s.employee_id);
                  return (
                    <button
                      type="button"
                      key={s.employee_id}
                      onClick={() =>
                        setSelectedMembers((prev) =>
                          checked ? prev.filter((id) => id !== s.employee_id) : [...prev, s.employee_id]
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs border ${
                        checked
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {s.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
            >
              <PlusCircle className="w-4 h-4" /> Create Team
            </button>
          </form>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="font-bold text-sm">Active Teams ({teams.length})</h3>
            {loading && <p className="text-xs text-slate-400">Loading...</p>}
            <div className="space-y-2">
              {teams.map((t) => (
                <div key={t.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
                  <div>
                    <div className="font-bold">{t.name} <span className="font-mono text-slate-400">({t.code})</span></div>
                    <div className="text-slate-500">
                      City: {t.city || 'All'} · Leader:{' '}
                      {uniqueStaff.find((s) => s.employee_id === t.leader_employee_id)?.name ||
                        t.leader_employee_id ||
                        'Unassigned'}{' '}
                      · Members: {t.member_count}
                    </div>
                  </div>
                  <button onClick={() => handleDeleteTeam(t.id)} className="text-rose-500 hover:text-rose-700 p-1">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              {!loading && teams.length === 0 && <p className="text-xs text-slate-400">No teams configured yet.</p>}
            </div>
          </div>
        </>
      ) : (
        <>
          <form onSubmit={handleCreateRule} className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-indigo-500" /> Create Lead Assignment Rule
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                required
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="Rule Name (e.g. Alwar Buy Round-Robin)"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs sm:col-span-2"
              />
              <input
                type="number"
                value={rulePriority}
                onChange={(e) => setRulePriority(Number(e.target.value))}
                placeholder="Priority (1 = highest)"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
              />
              <select
                value={ruleLeadType}
                onChange={(e) => setRuleLeadType(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
              >
                <option value="">Any Lead Type</option>
                <option value="BUY">BUY</option>
                <option value="RENT">RENT</option>
                <option value="PG">PG</option>
                <option value="SELL">SELL</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                value={ruleCity}
                onChange={(e) => setRuleCity(e.target.value)}
                placeholder="City Filter (optional)"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
              />
              <select
                value={ruleTargetType}
                onChange={(e) => setRuleTargetType(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
              >
                <option value="ROLE_ROUND_ROBIN">Role Round-Robin</option>
                <option value="TEAM">Team Round-Robin</option>
                <option value="EMPLOYEE">Specific Employee</option>
              </select>
              {ruleTargetType === 'ROLE_ROUND_ROBIN' && (
                <select
                  value={ruleTargetRole}
                  onChange={(e) => setRuleTargetRole(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
                >
                  {roles.map((r) => (
                    <option key={r.code} value={r.code}>{r.name} ({r.code})</option>
                  ))}
                </select>
              )}
              {ruleTargetType === 'TEAM' && (
                <select
                  value={ruleTargetTeam}
                  onChange={(e) => setRuleTargetTeam(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
                >
                  <option value="">Select Team</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              )}
              {ruleTargetType === 'EMPLOYEE' && (
                <select
                  value={ruleTargetEmp}
                  onChange={(e) => setRuleTargetEmp(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
                >
                  <option value="">Select Employee</option>
                  {uniqueStaff.map((s) => (
                    <option key={s.employee_id} value={s.employee_id}>{s.name} ({s.employee_id})</option>
                  ))}
                </select>
              )}
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
            >
              <PlusCircle className="w-4 h-4" /> Create Rule
            </button>
          </form>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="font-bold text-sm">Assignment Rules ({rules.length})</h3>
            <div className="space-y-2">
              {rules.map((r) => (
                <div key={r.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
                  <div>
                    <div className="font-bold">#{r.priority} · {r.name}</div>
                    <div className="text-slate-500">
                      Filter: {r.lead_type || 'Any'} / {r.city || 'Any City'} → Target: {r.target_type} ({r.target_role_code || r.target_employee_id || `Team #${r.target_team_id}`})
                    </div>
                  </div>
                  <button onClick={() => handleDeleteRule(r.id)} className="text-rose-500 hover:text-rose-700 p-1">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              {!loading && rules.length === 0 && <p className="text-xs text-slate-400">No assignment rules configured yet.</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
