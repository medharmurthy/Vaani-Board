import { useState } from 'react';
import elements from '../utils/periodicElements.json';

const colours: Record<string, string> = {
  Nonmetal: 'bg-lime-100', 'Noble gas': 'bg-cyan-100', 'Alkali metal': 'bg-orange-100',
  'Alkaline earth metal': 'bg-amber-100', Metalloid: 'bg-teal-100', Halogen: 'bg-violet-100',
  'Transition metal': 'bg-rose-100', 'Post-transition metal': 'bg-blue-100',
  Lanthanide: 'bg-fuchsia-100', Actinide: 'bg-indigo-100',
};

export function PeriodicTableTool() {
  const [selected, setSelected] = useState(0);
  const [symbol, name, family, weight] = elements[selected];
  return <section className="h-full overflow-auto bg-white p-4" aria-label="Periodic table">
    <div className="mb-3 rounded-xl bg-blue-50 p-3" aria-live="polite">
      <h2 className="text-lg font-bold">{selected + 1}. {name} ({symbol})</h2>
      <p className="text-sm">{family} · Atomic weight {weight}</p>
    </div>
    <div className="grid min-w-[792px] grid-cols-[repeat(18,minmax(42px,1fr))] gap-1">
      {elements.map(([symbol, name, family, , row, col], i) => <button
        type="button" key={symbol} aria-label={`${i + 1}. ${name}`} aria-pressed={selected === i} onClick={() => setSelected(i)}
        className={`flex min-h-11 flex-col items-center justify-center rounded border border-slate-300 text-slate-950 ${colours[String(family)] || 'bg-slate-100'} ${selected === i ? 'ring-2 ring-inset ring-blue-700' : ''}`}
        style={{ gridColumn: Number(col), gridRow: Number(row) }}>
        <span className="text-[10px]">{i + 1}</span><strong>{symbol}</strong>
      </button>)}
    </div>
    <a href="https://pubchem.ncbi.nlm.nih.gov/periodic-table/" className="mt-3 inline-block text-xs text-blue-800 underline" target="_blank" rel="noreferrer">PubChem element data</a>
  </section>;
}
