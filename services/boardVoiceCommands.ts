import { useStore } from '../store';
import type { AgentAction } from '../types';
import { getBoardLayoutContext, layoutCardActions } from '../utils/boardLayout';
import { asciiDigits, isCompoundCommand, normalizeCommandNumbers, normalizeIndicText } from '../utils/indicNormalize';
import { nativeNumber } from '../utils/languages';
import { parseClassroomMath } from '../utils/classroomMath';
import { matchReflex } from '../utils/reflexGrammar';
import { speakText, stopSpeaking } from './speechService';

type Direction = 'left' | 'right' | 'up' | 'down';
type ItemEdit = { kind: 'delete' | 'clear-attendance' } | { kind: 'move'; direction: Direction } | { kind: 'resize'; scale: number };
type Scope = { page: number; lesson: number };
export type PendingBoardCommand = Scope & (
  { kind: 'target'; edit: ItemEdit } | { kind: 'confirm'; edit: ItemEdit; id: string; label: string }
);

const boardNumbers = new WeakMap<object, Map<string, number>>();
const scope = (): Scope => ({ page: useStore.getState().currentPageIndex, lesson: useStore.getState().sessionLoadTimestamp });

export function boardItems(canvas: any) {
  const cards = useStore.getState().domElements;
  const objects = (canvas.getObjects() as any[]).filter(object => object.id && !object.isDomPlaceholder);
  const objectsById = new Map<string, any>(objects.map(object => [object.id, object]));
  let numbers = boardNumbers.get(canvas);
  if (!numbers) {
    numbers = new Map();
    boardNumbers.set(canvas, numbers);
  }
  return [...new Set([...objectsById.keys(), ...Object.keys(cards)])].map(id => {
    if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
    return { id, number: numbers.get(id)!, object: objectsById.get(id), card: cards[id] };
  });
}

function announce(text: string, voice: boolean, spokenText = text) {
  const state = useStore.getState();
  state.setAgentMessage(text);
  state.addMessage({ role: 'model', text });
  if (voice) void speakText(spokenText, state.boardLanguage).catch(() => {});
}

function addNote(canvas: any, literalText: string): string {
  const state = useStore.getState();
  const id = `note_${crypto.randomUUID()}`;
  const action: AgentAction = {
    id, type: 'RENDER_HTML', status: 'PENDING',
    payload: { x: 0, y: 0, width: 520, height: 230 },
  };
  const { x, y, width, height, scaleX = 1, scaleY = 1 } = layoutCardActions([action], getBoardLayoutContext(canvas, state.domElements))[0].payload;
  state.updateDomElement(id, {
    id, x, y, width, height, scaleX, scaleY, rotation: 0, zIndex: 10, html: '',
    componentType: 'DOCUMENT_PAGE', config: { title: 'Dictated notes', literalText, lang: state.boardLanguage },
  });
  canvas.add(new window.fabric.Rect({
    left: x, top: y, width, height, scaleX, scaleY, originX: 'center', originY: 'center',
    fill: 'transparent', strokeWidth: 0, id, isDomPlaceholder: true,
  }));
  useStore.setState({ dictationCardId: id, lastBoardItemId: id });
  return id;
}

function formatDictation(transcript: string, previous: string, language: string): string {
  const punctuation: Record<string, string> = {
    'next line': '\n', 'new line': '\n', 'agli line': '\n', 'अगली लाइन': '\n', 'अगली पंक्ति': '\n',
    'full stop': '.', period: '.', 'फुल स्टॉप': '.', comma: ',', 'कॉमा': ',', 'question mark': '?', 'प्रश्न चिह्न': '?',
  };
  const command = normalizeIndicText(transcript);
  if (/^(?:delete (?:the )?last line|pichh?li line hatao|पिछली (?:लाइन|पंक्ति) हटाओ)$/.test(command)) {
    return previous.split('\n').slice(0, -1).join('\n');
  }
  if (Object.hasOwn(punctuation, command)) return previous + punctuation[command];
  const text = asciiDigits(transcript).replace(/[0-9]/g, digit => nativeNumber(Number(digit), language));
  return (previous && !/\s$/.test(previous) ? previous + ' ' : previous) + text;
}

function dictation(canvas: any, transcript: string) {
  const state = useStore.getState();
  const id = state.dictationCardId;
  const current = id && state.domElements[id];
  const previous = current ? current.config.literalText || '' : '';
  const literalText = formatDictation(transcript, previous, state.boardLanguage).slice(0, 30000);
  if (previous === literalText) return;
  state.beginAiTransaction('Dictation');
  try {
    if (current) state.updateDomElement(current.id, { config: { ...current.config, literalText } });
    else addNote(canvas, literalText);
  } finally {
    state.commitAiTransaction();
  }
}

const directionWords: Record<string, Direction> = {
  left: 'left', baaye: 'left', 'बाएं': 'left', 'बाएँ': 'left',
  right: 'right', daaye: 'right', 'दाएं': 'right', 'दाएँ': 'right',
  up: 'up', upar: 'up', 'ऊपर': 'up', down: 'down', neeche: 'down', 'नीचे': 'down',
};

function parseEdit(command: string): { edit: ItemEdit; number?: number; recent?: boolean; attendance?: boolean } | null {
  if (isCompoundCommand(command)) return null;
  const normalized = normalizeCommandNumbers(command);
  const number = normalized.match(/(?:^|\s|#)(?:(?:item|number|नंबर)\s+)?(\d+)(?=\s|$)/);
  const target = {
    number: number ? Number(number[1]) : undefined,
    recent: /(?:^|\s)(?:this|it|isko|ise|इसको|इसे)(?:$|\s)/.test(normalized),
    attendance: /\battendance\b|हाजिरी|उपस्थिति/.test(normalized),
  };
  if (/\b(?:clear|reset|overwrite)\b|साफ|खाली/.test(normalized) && target.attendance) {
    return { edit: { kind: 'clear-attendance' }, ...target };
  }
  if (/^(?:delete|remove) (?:the )?(?:item |number )?(?:#?\d+|this|it|attendance)$/.test(normalized)
    || /^(?:#?\d+|(?:number|नंबर) \d+|isko|ise|इसको|इसे|attendance) (?:ko |को )?(?:hatao|mitao|delete(?: karo)?|हटाओ|मिटाओ)$/.test(normalized)
    || /^(?:delete|remove|hatao|हटाओ)$/.test(normalized)) return { edit: { kind: 'delete' }, ...target };
  const direction = normalized.split(' ').find(word => Object.hasOwn(directionWords, word));
  if (direction && /\b(?:move|shift|karo|kardo)\b|करो|खिसकाओ|सरकाओ/.test(normalized)) {
    if (target.number !== undefined || target.recent || /^(?:move|shift)\s+\w+$/.test(normalized)) {
      return { edit: { kind: 'move', direction: directionWords[direction] }, ...target };
    }
  }
  if (/\b(?:resize|enlarge|shrink|bada|chhota|chota)\b|बडा|छोटा/.test(normalized) && !/^(?:board|zoom)/.test(normalized)) {
    const smaller = /\b(?:smaller|shrink|chhota|chota)\b|छोटा/.test(normalized);
    return { edit: { kind: 'resize', scale: smaller ? .8 : 1.25 }, ...target };
  }
  return null;
}

function applyEdit(canvas: any, id: string, edit: ItemEdit) {
  const state = useStore.getState();
  const card = state.domElements[id];
  const object = (canvas.getObjects() as any[]).find(item => item.id === id);
  if (!card && !object) return false;
  state.beginAiTransaction('Edit board item');
  try {
    if (edit.kind === 'delete') {
      if (card) state.removeDomElement(id);
      if (object) canvas.remove(object);
    } else if (edit.kind === 'clear-attendance') {
      if (card?.componentType !== 'ATTENDANCE') return false;
      state.updateDomElement(id, { config: { ...card.config, students: [] } });
    } else if (edit.kind === 'move') {
      const distance = 90 / (canvas.getZoom() || 1);
      const dx = edit.direction === 'left' ? -distance : edit.direction === 'right' ? distance : 0;
      const dy = edit.direction === 'up' ? -distance : edit.direction === 'down' ? distance : 0;
      const x = (card?.x ?? object.left) + dx;
      const y = (card?.y ?? object.top) + dy;
      if (card) state.updateDomElement(id, { x, y });
      object?.set({ left: x, top: y });
    } else if (edit.kind === 'resize') {
      const scaleX = Math.min(8, Math.max(.12, (card?.scaleX ?? object?.scaleX ?? 1) * edit.scale));
      const scaleY = Math.min(8, Math.max(.12, (card?.scaleY ?? object?.scaleY ?? 1) * edit.scale));
      if (card) state.updateDomElement(id, { scaleX, scaleY });
      object?.set({ scaleX, scaleY });
    }
    if (edit.kind !== 'delete') {
      object?.setCoords();
      if (object) canvas.fire('object:modified', { target: object });
    }
    useStore.setState({ lastBoardItemId: edit.kind === 'delete' ? null : id });
    canvas.requestRenderAll();
    return true;
  } finally {
    state.commitAiTransaction();
  }
}

export function confirmBoardEdit(canvas: any, accept: boolean, voice = false) {
  const { pendingBoardCommand: pending } = useStore.getState();
  useStore.setState({ pendingBoardCommand: null });
  const current = scope();
  if (!accept) { announce('Cancelled.', voice); return; }
  if (!pending || pending.kind !== 'confirm' || pending.page !== current.page || pending.lesson !== current.lesson) return;
  announce(applyEdit(canvas, pending.id, pending.edit) ? 'Board updated.' : 'That item is no longer on the board.', voice);
}

export function requestBoardDelete(id: string) {
  useStore.setState({ pendingBoardCommand: { ...scope(), kind: 'confirm', edit: { kind: 'delete' }, id, label: 'Delete this attendance card?' } });
}

function handleEdit(canvas: any, item: ReturnType<typeof boardItems>[number], edit: ItemEdit, voice: boolean) {
  if (edit.kind === 'delete' || edit.kind === 'clear-attendance') {
    const label = edit.kind === 'clear-attendance' ? 'Clear the attendance roster?' : `Delete item ${item.number}?`;
    useStore.setState({ pendingBoardCommand: { ...scope(), kind: 'confirm', id: item.id, edit, label } });
    announce(`${label} Say yes or no.`, voice);
  } else {
    announce(applyEdit(canvas, item.id, edit) ? `Item ${item.number} updated.` : 'That item is no longer on the board.', voice);
  }
}

const widgets = {
  calculator: 'toggleCalculator', timer: 'toggleTimer', notes: 'toggleNotes',
  'periodic table': 'togglePeriodicTable', 'unit converter': 'toggleUnitConverter',
  scoreboard: 'toggleScoreboard', 'spin wheel': 'toggleSpinWheel',
  'to-do list': 'toggleTodoList', 'todo list': 'toggleTodoList', quiz: 'toggleQuiz',
} as const;

export function handleBoardVoiceCommand(transcript: string, canvas: any, voice: boolean): boolean {
  const state = useStore.getState();
  const command = normalizeIndicText(transcript);
  const stop = matchReflex(command)?.id === 'STOP_SPEAK';
  if (stop) {
    if (state.isThinking || state.isActing || state.actionQueue.length) state.abortTask();
    stopSpeaking();
    useStore.setState({ pendingBoardCommand: null });
    if (state.voiceMode === 'dictate') state.setVoiceMode('command');
    return true;
  }
  if (!canvas || state.isThinking || state.isActing || state.actionQueue.length) return false;
  const current = scope();
  const pending = state.pendingBoardCommand;
  if (pending && (pending.page !== current.page || pending.lesson !== current.lesson)) {
    useStore.setState({ pendingBoardCommand: null });
  } else if (pending?.kind === 'confirm') {
    const answer = matchReflex(transcript)?.id;
    if (answer === 'ACCEPT_PROPOSAL' || answer === 'REJECT_PROPOSAL') confirmBoardEdit(canvas, answer === 'ACCEPT_PROPOSAL', voice);
    else announce('Say yes or no, or choose Confirm or Cancel.', voice);
    return true;
  } else if (pending?.kind === 'target') {
    const number = normalizeCommandNumbers(command).match(/^(?:(?:number|item|नंबर) )?(\d+)$/);
    const item = number && boardItems(canvas).find(item => item.number === Number(number[1]));
    if (!item) announce('Say a number shown on the board, or say cancel.', voice);
    else {
      useStore.setState({ pendingBoardCommand: null });
      handleEdit(canvas, item, pending.edit, voice);
    }
    return true;
  }

  const start = command.match(/^(?:start dictation|dictate|(?:write|put) (?:on )?the board|board (?:pe|par) likho|board (?:पे|पर) लिखो)(?:\s|$)/);
  if (start && !isCompoundCommand(command)) {
    const firstText = transcript.match(/^(?:start dictation|dictate|(?:write|put) (?:on )?the board|board (?:pe|par) likho|(?:बोर्ड|board) (?:पे|पर) लिखो)[\s:,.।]*(.*)$/iu)?.[1];
    if (state.voiceMode !== 'dictate') state.setVoiceMode('dictate');
    if (firstText) dictation(canvas, firstText);
    else if (!state.dictationCardId || !state.domElements[state.dictationCardId]) {
      state.beginAiTransaction('Start dictation');
      try { addNote(canvas, ''); } finally { state.commitAiTransaction(); }
    }
    announce('Dictation is on.', voice);
    return true;
  }
  if (/^(?:stop dictation|end dictation|stop writing|likhna band karo|लिखना (?:बंद|बन्द) करो)$/.test(command)) {
    state.setVoiceMode('command');
    announce('Dictation ended.', voice);
    return true;
  }
  if (state.voiceMode === 'dictate') {
    dictation(canvas, transcript);
    return true;
  }

  const maths = parseClassroomMath(transcript);
  if (maths !== null) {
    const answer = maths.replace(/[0-9]/g, digit => nativeNumber(Number(digit), state.boardLanguage));
    announce(answer, voice);
    return true;
  }

  const camera = command.match(/^(?:pan|move the board) (?:to the )?(left|right|up|down)$/);
  if (camera) {
    const viewport = [...canvas.viewportTransform];
    viewport[4] += camera[1] === 'left' ? 120 : camera[1] === 'right' ? -120 : 0;
    viewport[5] += camera[1] === 'up' ? 120 : camera[1] === 'down' ? -120 : 0;
    canvas.setViewportTransform(viewport);
    state.setViewport(canvas.getZoom(), viewport);
    return true;
  }

  if (/^(?:open (?:the )?attendance|attendance kholo|take attendance)$/.test(command)) {
    if (!Object.values(state.domElements).some(element => element.componentType === 'ATTENDANCE')) {
      state.addAction({ id: crypto.randomUUID(), type: 'RENDER_HTML', status: 'PENDING', payload: {
        html: '', componentType: 'ATTENDANCE', config: { title: 'Attendance', students: [] },
        x: 0, y: 0, width: 440, height: 420,
      } });
      announce('Attendance added to the board.', voice);
    } else announce('An attendance card is already on the board.', voice);
    return true;
  }

  if (/^(?:tidy|organise|organize|arrange) (?:the )?board(?: into a grid)?$/.test(command)) {
    state.addAction({ id: crypto.randomUUID(), type: 'REORGANIZE_CANVAS', status: 'PENDING', payload: { style: 'GRID_ALIGNED' } });
    return true;
  }

  const parsed = parseEdit(command);
  if (parsed) {
    const items = boardItems(canvas);
    const target = parsed.number !== undefined ? items.find(item => item.number === parsed.number)
      : parsed.attendance ? items.find(item => item.card?.componentType === 'ATTENDANCE')
      : parsed.recent ? items.find(item => item.id === state.lastBoardItemId) : undefined;
    if (target) handleEdit(canvas, target, parsed.edit, voice);
    else if (items.length && !parsed.attendance) {
      useStore.setState({ pendingBoardCommand: { ...current, kind: 'target', edit: parsed.edit } });
      announce('Which item number?', voice, state.boardLanguage === 'hi' ? 'कौन सा नंबर?' : 'Which item number?');
    } else announce(parsed.attendance ? 'There is no attendance card on this board.' : 'The board is empty.', voice);
    return true;
  }

  const widget = command.match(/^open (?:the )?(.+)$|^(.+) kholo$/);
  const widgetName = widget?.[1] || widget?.[2];
  if (widgetName && Object.hasOwn(widgets, widgetName)) {
    state[widgets[widgetName as keyof typeof widgets]]();
    announce(`Opened ${widgetName}.`, voice);
    return true;
  }
  return false;
}
