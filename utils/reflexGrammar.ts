import { isCompoundCommand, normalizeCommandNumbers, normalizeIndicText } from './indicNormalize';
export type ReflexId = 'UNDO' | 'REDO' | 'READ_BOARD' | 'STOP_SPEAK' | 'ZOOM_IN' | 'ZOOM_OUT' | 'TIMER' | 'ACCEPT_PROPOSAL' | 'REJECT_PROPOSAL';
export function matchReflex(input: string): { id: ReflexId; seconds?: number } | null {
  const t = normalizeIndicText(input);
  // Compound requests belong to the agent; never silently discard the second operation.
  if (isCompoundCommand(t)) return null;
  if (/^(?:undo(?: karo)?|(?:pichh?la|pichhle) (?:action|kaam|step)?\s*(?:undo karo|hatao|mitao|wapas karo)|पिछला (?:action|काम|कदम) (?:undo करो|हटाओ|मिटाओ)|শেষ কাজ undo করো)$/.test(t)) return { id: 'UNDO' };
  if (/^(?:redo(?: karo)?|dobara karo|फिर से करो)$/.test(t)) return { id: 'REDO' };
  if (/^(?:read (?:the )?board(?: aloud)?|board (?:par|pe) jo likha hai (?:use )?(?:mujhe )?bolkar batao|board (?:padho|padh ke sunao|padhkar sunao|पढकर सुनाओ)|board पर जो लिखा है उसे मुझे बोलकर बताओ|board पर जो लिखा है (?:पढकर|बोलकर) (?:सुनाओ|बताओ))$/.test(t)) return { id: 'READ_BOARD' };
  if (/^(?:ruko|bas|cancel(?: (?:request|task))?|stop(?: speaking)?|रुको|बस)$/.test(t)) return { id: 'STOP_SPEAK' };
  if (/^(?:zoom in|board bada karo|बड़ा करो)$/.test(t)) return { id: 'ZOOM_IN' };
  if (/^(?:zoom out|board chhota karo|छोटा करो)$/.test(t)) return { id: 'ZOOM_OUT' };
  if (/^(?:haan(?: board (?:pe|par) daalo)?|yes(?: add (?:it )?to (?:the )?board)?|हाँ(?: board पर डालो)?|approve)$/.test(t)) return { id: 'ACCEPT_PROPOSAL' };
  if (/^(?:nahin|nahi|नहीं|reject|no)$/.test(t)) return { id: 'REJECT_PROPOSAL' };
  const timer = normalizeCommandNumbers(t.replace(/(\d|\b[a-z]+)-(minutes?|seconds?)\b/g, '$1 $2')).match(
    /^(?:(?:start|set)\s+(?:a\s+)?|(?:timer)(?:\s+for)?\s+)?(\d+)\s*(minutes?|mins?|मिनट|seconds?|secs?|सेकंड)(?:\s+(?:ka |का )?timer)?(?:\s+(?:lagao|start|का लगाओ|लगाओ))?$/
  );
  if (timer) {
    const seconds = Number(timer[1]) * (/^sec|सेकंड/.test(timer[2]) ? 1 : 60);
    if (seconds > 0 && seconds <= 10800) return { id: 'TIMER', seconds };
  }
  return null;
}
