import { useEffect, useRef, useState } from 'react';
import { BookOpen, Calculator, Clock, Dices, FileText, Grip, HelpCircle, Layers, ListTodo, Network, PencilRuler, Trophy, Users } from 'lucide-react';
import { useStore } from '../store';
import { addClassroomCard, openAttendanceCard } from '../services/classroomActions';

export const classroomTools = [
  { label: 'Attendance', icon: Users, launch: openAttendanceCard },
  { label: 'Calculator', icon: Calculator, launch: () => useStore.getState().toggleCalculator() },
  { label: 'Timer', icon: Clock, launch: () => useStore.getState().toggleTimer() },
  { label: 'Notes', icon: FileText, launch: () => addClassroomCard('MARKDOWN_NOTE', { title: 'Lesson notes', markdown: '' }) },
  { label: 'Quizzes', icon: HelpCircle, launch: () => useStore.getState().toggleQuiz() },
  { label: 'Unit converter', icon: PencilRuler, launch: () => useStore.getState().toggleUnitConverter() },
  { label: 'Periodic table', icon: Network, launch: () => useStore.getState().togglePeriodicTable() },
  { label: 'To-do list', icon: ListTodo, launch: () => useStore.getState().toggleTodoList() },
  { label: 'Scoreboard', icon: Trophy, launch: () => addClassroomCard('SCOREBOARD', { title: 'Team scoreboard' }) },
  { label: 'Spin wheel', icon: Dices, launch: () => addClassroomCard('SPIN_WHEEL', { title: 'Random picker' }) },
  { label: 'Math graph', icon: BookOpen, launch: () => addClassroomCard('MATH_GRAPH', { title: 'Interactive math graph' }) },
  { label: 'Flashcard', icon: Layers, launch: () => addClassroomCard('FLASHCARD', { title: 'Flashcard' }) },
];

export function ClassroomToolMenu() {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const busy = useStore(state => state.isThinking || state.isActing || state.actionQueue.length > 0);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  return <div ref={container} className="relative">
    <button type="button" ref={trigger} aria-expanded={open} aria-controls="classroom-tool-list" onClick={() => setOpen(!open)}
      className="flex min-h-11 items-center gap-2 rounded-full bg-blue-50 px-3 text-sm font-bold text-blue-800 hover:bg-blue-100">
      <Grip size={18} aria-hidden="true" />Tools
    </button>
    {open && <section id="classroom-tool-list" aria-label="Classroom tools" className="fixed right-3 top-[3.75rem] z-50 w-[min(21rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-5rem)] overflow-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-lg sm:absolute sm:right-0 sm:top-full sm:mt-2">
      <ul className="grid grid-cols-2 gap-1.5">
        {classroomTools.map(({ label, icon: Icon, launch }) => <li key={label}>
          <button type="button" disabled={busy} onClick={() => { launch(); setOpen(false); trigger.current?.focus(); }}
            className="flex min-h-12 w-full items-center gap-2 rounded-lg px-2 text-left text-sm font-semibold text-slate-800 hover:bg-blue-50 disabled:opacity-50">
            <Icon size={17} className="shrink-0 text-blue-700" aria-hidden="true" />{label}
          </button>
        </li>)}
      </ul>
    </section>}
  </div>;
}
