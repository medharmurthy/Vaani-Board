import { Moon, Sun } from 'lucide-react';
import { useStore } from '../store';

export function BoardSettingsTool() {
  const { theme, toggleTheme, highContrast, setHighContrast, createNewSession } = useStore();
  return <div className="space-y-4 overflow-auto bg-slate-50 p-4">
    <div role="group" aria-label="Board appearance" className="flex gap-2">
      <button type="button" aria-pressed={theme === 'light'} onClick={() => { if (theme !== 'light') toggleTheme(); }} className="flex min-h-11 items-center gap-2 rounded-lg border px-3"><Sun size={16} />Light</button>
      <button type="button" aria-pressed={theme === 'dark'} onClick={() => { if (theme !== 'dark') toggleTheme(); }} className="flex min-h-11 items-center gap-2 rounded-lg border px-3"><Moon size={16} />Dark</button>
    </div>
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" checked={highContrast} onChange={event => setHighContrast(event.target.checked)} /> High contrast
    </label>
    <button type="button" className="min-h-11 rounded-lg bg-blue-700 px-4 text-white" onClick={createNewSession}>New lesson</button>
  </div>;
}
