import { useState } from 'react';
import { useStore } from '../store';
import { createLocalId } from '../utils/localId';

const statuses = { P: 'Present', A: 'Absent', L: 'On leave' } as const;

export interface StudentRecord {
  id: string | number;
  name: string;
  status?: keyof typeof statuses;
  note?: string;
  nis?: string;
}

export interface AttendanceConfig {
  title?: string;
  className?: string;
  date?: string;
  students?: StudentRecord[];
}

export function AttendanceTool({ config, onChange }: {
  config?: AttendanceConfig;
  onChange?: (students: StudentRecord[]) => void;
}) {
  const [localRoster, setLocalRoster] = useState(() => config?.students || []);
  const [name, setName] = useState('');
  const viewer = useStore(state => state.isViewerUrl);
  const roster = onChange ? (Array.isArray(config?.students) ? config.students : []) : localRoster;
  const update = onChange || setLocalRoster;

  return <section className="h-full overflow-auto bg-white p-4 text-slate-900" aria-label="Attendance">
    <h2 className="text-2xl font-bold">{config?.title || 'Class attendance'}</h2>
    <p className="my-3" aria-live="polite">{config?.className || 'Your class'} · Present: {roster.filter(student => student.status === 'P').length} / {roster.length}</p>
    {!viewer && <form className="mb-4 flex gap-2" onSubmit={event => {
      event.preventDefault();
      const studentName = name.trim();
      if (!studentName) return;
      update([...roster, { id: createLocalId(), name: studentName, status: 'P' }]);
      setName('');
    }}>
      <input aria-label="Student name" placeholder="Add student name" className="min-h-12 min-w-0 flex-1 rounded-lg border px-3"
        value={name} onChange={event => setName(event.target.value)} />
      <button type="submit" disabled={!name.trim()} className="min-h-12 rounded-lg bg-blue-700 px-3 text-white disabled:opacity-50">Add</button>
    </form>}
    {!roster.length && <p>No students added yet.</p>}
    <ul className="space-y-3">
      {roster.map(student => <li key={student.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-2">
        <span>{student.name}</span>
        <div className="flex gap-2" role="group" aria-label={`Attendance for ${student.name}`}>
          {(Object.entries(statuses) as [keyof typeof statuses, string][]).map(([status, label]) => <button
            type="button" key={status} disabled={viewer} aria-pressed={student.status === status}
            className={`min-h-11 rounded-lg border px-2 text-sm ${student.status === status ? 'bg-blue-700 text-white' : ''}`}
            onClick={() => update(roster.map(entry => entry.id === student.id ? { ...entry, status } : entry))}
          >{label}</button>)}
        </div>
      </li>)}
    </ul>
  </section>;
}
