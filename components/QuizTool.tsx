import { useState } from 'react';
import { useStore } from '../store';
import { addClassroomCard } from '../services/classroomActions';

const types = {
  QUIZ_MULTIPLE_CHOICE: 'Multiple choice',
  QUIZ_TRUE_FALSE: 'True or false',
  QUIZ_ESSAY: 'Short answer',
  QUIZ_DRAG_MATCH: 'Match pairs',
};

export function QuizTool({ onGenerate }: { onGenerate: (prompt: string) => void }) {
  const [type, setType] = useState<keyof typeof types>('QUIZ_MULTIPLE_CHOICE');
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState('');
  const [isTrue, setIsTrue] = useState(true);
  const [count, setCount] = useState(5);
  const close = useStore(state => state.toggleQuiz);
  const field = 'block w-full min-h-10 rounded-lg border border-slate-300 bg-white px-2 py-1';
  const lines = answers.split('\n').map(line => line.trim()).filter(Boolean);
  const pairs = lines.map(line => {
    const [left, right] = line.split(/\s*\|\s*/, 2);
    return { left, right };
  });
  const valid = type === 'QUIZ_DRAG_MATCH' ? pairs.length >= 2 && pairs.every(pair => pair.left && pair.right)
    : Boolean(question.trim()) && (type !== 'QUIZ_MULTIPLE_CHOICE' || lines.length >= 2);

  return <div className="space-y-4 p-4 text-sm text-slate-900">
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault();
      if (!valid) return;
      const config = type === 'QUIZ_MULTIPLE_CHOICE' ? { question: question.trim(), options: lines, correctIndex: 0 }
        : type === 'QUIZ_TRUE_FALSE' ? { statement: question.trim(), isTrue }
        : type === 'QUIZ_ESSAY' ? { question: question.trim(), expectedAnswer: answers.trim() }
        : { pairs };
      addClassroomCard(type, { title: types[type], ...config });
      close();
    }}>
      <label className="block font-medium">Quiz type
        <select className={field} value={type} onChange={event => { setType(event.target.value as keyof typeof types); setAnswers(''); }}>
          {Object.entries(types).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      {type !== 'QUIZ_DRAG_MATCH' && <label className="block font-medium">{type === 'QUIZ_TRUE_FALSE' ? 'Statement' : 'Question'}
        <input className={field} value={question} maxLength={500} onChange={event => setQuestion(event.target.value)} />
      </label>}
      {type === 'QUIZ_TRUE_FALSE' ? <label className="block font-medium">Correct answer
        <select className={field} value={String(isTrue)} onChange={event => setIsTrue(event.target.value === 'true')}>
          <option value="true">True</option><option value="false">False</option>
        </select>
      </label> : <label className="block font-medium">
        {type === 'QUIZ_MULTIPLE_CHOICE' ? 'One choice per line, correct choice first'
          : type === 'QUIZ_ESSAY' ? 'Sample answer (optional)' : 'One pair per line, separated by |'}
        <textarea className={field} rows={3} maxLength={2000} value={answers} onChange={event => setAnswers(event.target.value)} />
      </label>}
      <button type="submit" disabled={!valid} className="min-h-11 rounded-lg bg-blue-700 px-3 font-semibold text-white disabled:opacity-50">Add to board</button>
    </form>
    <div className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3">
      <label className="font-medium">Questions
        <select className={field} value={count} onChange={event => setCount(Number(event.target.value))}>
          {[3, 5, 10].map(n => <option key={n}>{n}</option>)}
        </select>
      </label>
      <button type="button" className="min-h-11 rounded-lg border border-blue-200 px-3 font-semibold text-blue-800"
        onClick={() => { close(); onGenerate(`Create a ${count}-question ${types[type].toLowerCase()} quiz from the current board and add it as an interactive quiz card.`); }}>
        Generate with AI
      </button>
    </div>
  </div>;
}
