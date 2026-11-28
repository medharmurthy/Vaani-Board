import { useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { conversionUnits, convertUnits } from '../utils/classroomMath';

export function UnitConverterTool() {
  const [category, setCategory] = useState<keyof typeof conversionUnits>('Length');
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(1);
  const [value, setValue] = useState('1');
  const units = conversionUnits[category];
  const result = value.trim() ? convertUnits(Number(value), units[from], units[to]) : '';
  const control = 'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-900';
  return <div className="flex h-full flex-col gap-3 overflow-auto bg-slate-50 p-4">
    <label className="space-y-1 text-sm font-semibold">Category
      <select className={control} value={category} onChange={event => {
        setCategory(event.target.value as keyof typeof conversionUnits);
        setFrom(0);
        setTo(1);
      }}>
        {Object.keys(conversionUnits).map(category => <option key={category}>{category}</option>)}
      </select>
    </label>
    <div className="flex items-end gap-2">
      <label className="grow space-y-1 text-sm font-semibold">From
        <select className={control} value={from} onChange={event => setFrom(Number(event.target.value))}>
          {units.map((unit, i) => <option value={i} key={unit.name}>{unit.name}</option>)}
        </select>
      </label>
      <button type="button" aria-label="Swap units" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-700 text-white" onClick={() => { setFrom(to); setTo(from); }}>
        <ArrowRightLeft size={18} />
      </button>
      <label className="grow space-y-1 text-sm font-semibold">To
        <select className={control} value={to} onChange={event => setTo(Number(event.target.value))}>
          {units.map((unit, i) => <option value={i} key={unit.name}>{unit.name}</option>)}
        </select>
      </label>
    </div>
    <label className="space-y-1 text-sm font-semibold">Value
      <input type="number" step="any" className={control} value={value} onChange={event => setValue(event.target.value)} />
    </label>
    <output className="text-3xl font-bold text-slate-900" aria-live="polite">{result}</output>
  </div>;
}
