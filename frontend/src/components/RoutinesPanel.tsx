import { useEffect, useState } from 'react';
import { Plus, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { Routine, RoutineParameter, RoutineStep, StepType } from '../types';

const emptyRoutine = (): Routine => ({
  name: '',
  description: '',
  triggers: [],
  parameters: [],
  steps: [{ type: 'SHELL', command: '' }],
  requiresConfirmation: false,
  enabled: true,
});

export function RoutinesPanel() {
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Routine>(emptyRoutine());
  const [triggersInput, setTriggersInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    const list = await api.listRoutines();
    setRoutines(list);
  };

  useEffect(() => {
    void load();
  }, []);

  const selectRoutine = (r: Routine) => {
    setEditing({ ...r, parameters: [...(r.parameters ?? [])], steps: [...(r.steps ?? [])] });
    setTriggersInput((r.triggers ?? []).join(', '));
    setNotice(null);
  };

  const resetForm = () => {
    setEditing(emptyRoutine());
    setTriggersInput('');
    setNotice(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    const payload: Routine = {
      ...editing,
      name: editing.name.trim(),
      description: editing.description.trim(),
      triggers: triggersInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      parameters: editing.parameters.filter((p) => p.name.trim()),
    };

    try {
      if (editing.id) {
        await api.updateRoutine(editing.id, payload);
        setNotice('Routine updated.');
      } else {
        await api.createRoutine(payload);
        setNotice('Routine created.');
      }
      resetForm();
      await load();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to save routine');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteRoutine(id);
    if (editing.id === id) resetForm();
    await load();
  };

  const toggleEnabled = async (r: Routine) => {
    if (!r.id) return;
    await api.updateRoutine(r.id, { ...r, enabled: !r.enabled });
    await load();
  };

  const updateParam = (idx: number, patch: Partial<RoutineParameter>) => {
    setEditing((prev) => ({
      ...prev,
      parameters: prev.parameters.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
    }));
  };

  const updateStep = (idx: number, patch: Partial<RoutineStep>) => {
    setEditing((prev) => ({
      ...prev,
      steps: prev.steps.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const changeStepType = (idx: number, type: StepType) => {
    setEditing((prev) => ({
      ...prev,
      steps: prev.steps.map((s, i) => (i === idx ? { type } : s)),
    }));
  };

  const filtered = routines.filter(
    (r) =>
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      (r.description ?? '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="split-grid">
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Configured Routines</h2>
            <p className="muted-sub">{routines.length} total</p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={resetForm}>
            <Plus size={15} /> New Routine
          </button>
        </div>

        <div className="search-box">
          <Search size={15} aria-hidden="true" />
          <input
            type="text"
            value={search}
            aria-label="Filter routines"
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter routines..."
          />
        </div>

        <div className="item-list">
          {filtered.map((r) => (
            <div
              key={r.id}
              className={`routine-card ${editing.id === r.id ? 'selected' : ''}`}
            >
              <div className="routine-card-top">
                <button
                  type="button"
                  className="routine-card-select"
                  onClick={() => selectRoutine(r)}
                >
                  <div className="routine-title-row">
                    <strong>{r.name}</strong>
                    {r.requiresConfirmation && (
                      <span className="tag status-pending_confirmation">
                        <ShieldAlert size={11} aria-hidden="true" /> Confirm
                      </span>
                    )}
                  </div>
                  <p className="muted-sub">{r.description || 'No description'}</p>
                  <div className="routine-meta">
                    <span>{(r.steps ?? []).length} step(s)</span>
                    {r.triggers?.length > 0 && <span>· {r.triggers.slice(0, 2).join(', ')}</span>}
                  </div>
                </button>
                <div className="routine-actions">
                  <button
                    type="button"
                    className={`pill-toggle sm ${r.enabled ? 'on' : ''}`}
                    aria-pressed={r.enabled}
                    onClick={() => toggleEnabled(r)}
                  >
                    {r.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    onClick={() => r.id && handleDelete(r.id)}
                    aria-label={`Delete routine ${r.name}`}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <h2>{editing.id ? `Edit: ${editing.name}` : 'Create Routine'}</h2>
          {notice && <span className="notice-pill">{notice}</span>}
        </div>

        <form className="stack-form" onSubmit={handleSave}>
          <label>
            <span>Name (snake_case identifier)</span>
            <input
              type="text"
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              placeholder="e.g. deploy_staging"
              required
            />
          </label>
          <label>
            <span>Description</span>
            <input
              type="text"
              value={editing.description}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              placeholder="What this routine does"
            />
          </label>
          <label>
            <span>Trigger Phrases (comma-separated)</span>
            <input
              type="text"
              value={triggersInput}
              onChange={(e) => setTriggersInput(e.target.value)}
              placeholder="system status, check memory"
            />
          </label>

          <div className="checkbox-row">
            <label className="check-label">
              <input
                type="checkbox"
                checked={editing.enabled}
                onChange={(e) => setEditing({ ...editing, enabled: e.target.checked })}
              />
              <span>Enabled</span>
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={editing.requiresConfirmation}
                onChange={(e) => setEditing({ ...editing, requiresConfirmation: e.target.checked })}
              />
              <span>Requires Confirmation</span>
            </label>
          </div>

          <div className="sub-section">
            <div className="sub-header">
              <h3>Parameters</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  setEditing((p) => ({
                    ...p,
                    parameters: [
                      ...p.parameters,
                      { name: '', description: '', defaultValue: '', required: false },
                    ],
                  }))
                }
              >
                + Add Parameter
              </button>
            </div>
            <div className="dynamic-list">
              {editing.parameters.map((param, idx) => (
                <div key={idx} className="dynamic-card">
                  <div className="row-2">
                    <input
                      type="text"
                      placeholder="param_name"
                      value={param.name}
                      onChange={(e) => updateParam(idx, { name: e.target.value })}
                    />
                    <input
                      type="text"
                      placeholder="default value"
                      value={param.defaultValue}
                      onChange={(e) => updateParam(idx, { defaultValue: e.target.value })}
                    />
                    <button
                      type="button"
                      className="icon-btn danger"
                      onClick={() =>
                        setEditing((p) => ({
                          ...p,
                          parameters: p.parameters.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="row-2">
                    <input
                      type="text"
                      placeholder="description"
                      value={param.description}
                      onChange={(e) => updateParam(idx, { description: e.target.value })}
                    />
                    <label className="check-label">
                      <input
                        type="checkbox"
                        checked={param.required}
                        onChange={(e) => updateParam(idx, { required: e.target.checked })}
                      />
                      <span>Required</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="sub-section">
            <div className="sub-header">
              <h3>Steps</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  setEditing((p) => ({ ...p, steps: [...p.steps, { type: 'SHELL', command: '' }] }))
                }
              >
                + Add Step
              </button>
            </div>
            <div className="dynamic-list">
              {editing.steps.map((step, idx) => (
                <div key={idx} className="dynamic-card">
                  <div className="row-between">
                    <div className="row-inline">
                      <span className="step-num">#{idx + 1}</span>
                      <select
                        value={step.type}
                        onChange={(e) => changeStepType(idx, e.target.value as StepType)}
                      >
                        <option value="SHELL">SHELL</option>
                        <option value="OPEN_URL">OPEN_URL</option>
                        <option value="WAIT">WAIT</option>
                        <option value="SPEAK">SPEAK</option>
                        <option value="HTTP">HTTP</option>
                        <option value="HOST_ACTION">HOST_ACTION</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      className="icon-btn danger"
                      onClick={() =>
                        setEditing((p) => ({
                          ...p,
                          steps: p.steps.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  {step.type === 'SHELL' && (
                    <input
                      type="text"
                      placeholder="Command (e.g. uptime)"
                      value={step.command ?? ''}
                      onChange={(e) => updateStep(idx, { command: e.target.value })}
                    />
                  )}
                  {step.type === 'HOST_ACTION' && (
                    <div className="row-2">
                      <input
                        type="text"
                        placeholder="Action (e.g. launch:firefox, media:play-pause)"
                        value={step.command ?? ''}
                        onChange={(e) => updateStep(idx, { command: e.target.value })}
                      />
                      <input
                        type="text"
                        placeholder="i3 workspace (optional)"
                        value={step.workspace ?? ''}
                        onChange={(e) => updateStep(idx, { workspace: e.target.value })}
                      />
                    </div>
                  )}
                  {step.type === 'OPEN_URL' && (
                    <input
                      type="text"
                      placeholder="https://..."
                      value={step.url ?? ''}
                      onChange={(e) => updateStep(idx, { url: e.target.value })}
                    />
                  )}
                  {step.type === 'WAIT' && (
                    <input
                      type="number"
                      min={1}
                      placeholder="Seconds"
                      value={step.seconds ?? 1}
                      onChange={(e) => updateStep(idx, { seconds: Number(e.target.value) })}
                    />
                  )}
                  {step.type === 'SPEAK' && (
                    <input
                      type="text"
                      placeholder="Text to speak"
                      value={step.text ?? ''}
                      onChange={(e) => updateStep(idx, { text: e.target.value })}
                    />
                  )}
                  {step.type === 'HTTP' && (
                    <>
                      <div className="row-2">
                        <input
                          type="text"
                          placeholder="GET / POST"
                          value={step.method ?? 'GET'}
                          onChange={(e) => updateStep(idx, { method: e.target.value })}
                        />
                        <input
                          type="text"
                          placeholder="https://..."
                          value={step.url ?? ''}
                          onChange={(e) => updateStep(idx, { url: e.target.value })}
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="JSON body (optional)"
                        value={step.body ?? ''}
                        onChange={(e) => updateStep(idx, { body: e.target.value })}
                      />
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Routine'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={resetForm}>
              Reset
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
