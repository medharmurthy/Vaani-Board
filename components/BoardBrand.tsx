import { Presentation } from 'lucide-react';

export function BoardBrand() {
  return <span aria-label="Vaani Board" className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight text-blue-950">
    <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-700 text-white"><Presentation size={18} aria-hidden="true" /></span>
    <span className="hidden min-[480px]:inline">Vaani Board</span>
  </span>;
}
