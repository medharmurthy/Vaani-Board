import React, { useState } from 'react';

interface QuizEssayProps {
  config: {
    question: string;
    placeholder?: string;
    expectedAnswer?: string;
  };
}

export const QuizEssay: React.FC<QuizEssayProps> = ({ config }) => {
  const [answer, setAnswer] = useState("");
  const [submitted, setSubmitted] = useState(false);

  return (
    <div className="flex w-full h-full flex-col bg-white p-6 font-sans">
      <div className="flex items-center gap-2 mb-4">
        <div className="bg-amber-100 p-1.5 rounded-md">
            <svg className="w-5 h-5 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"></path></svg>
        </div>
        <span className="text-sm font-bold text-amber-600 uppercase tracking-wide">Short answer</span>
      </div>

      <h3 className="mb-4 text-lg font-bold text-slate-800">
        {config?.question || 'Write your answer below.'}
      </h3>
      
      <div className="flex-1 min-h-[150px] relative">
        <textarea
           disabled={submitted}
           value={answer}
           onChange={(e) => setAnswer(e.target.value)}
           aria-label="Your answer"
           placeholder={config?.placeholder || "Type your answer..."}
           className="w-full h-full resize-none rounded-xl border-2 border-slate-200 p-4 text-slate-700 focus:border-amber-400 focus:ring-4 focus:ring-amber-400/20 outline-none transition disabled:bg-slate-50 disabled:text-slate-500"
        />
      </div>
      <div role="status">
        {submitted && <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-sm text-indigo-900">
          {config?.expectedAnswer ? <><strong>Sample answer</strong><p>{config.expectedAnswer}</p></> :
            'Your answer stays on this device. Ask your teacher to review it with you.'}
        </div>}
      </div>
      
      <div className="mt-5 flex gap-3">
        {!submitted ? (
           <button 
             disabled={!answer.trim()}
             onClick={() => setSubmitted(true)}
             className="w-full bg-slate-800 font-bold text-white py-3 rounded-xl shadow-[0_4px_14px_0_rgba(15,23,42,0.39)] hover:bg-slate-900 transition disabled:opacity-50 disabled:shadow-none no-print"
           >
             Submit answer
           </button>
        ) : (
           <button 
             onClick={() => { setAnswer(""); setSubmitted(false); }}
             className="w-full bg-white border-2 border-slate-200 font-bold text-slate-600 py-3 rounded-xl hover:bg-slate-50 transition no-print"
           >
             Write again
           </button>
        )}
      </div>
    </div>
  );
};
