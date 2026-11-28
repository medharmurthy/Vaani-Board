import type { SupportedLanguage } from '../types';

export function asciiDigits(text: string): string {
  for (const start of [0x0966, 0x09e6, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0a66, 0x06f0]) {
    text = text.replace(new RegExp(`[${String.fromCharCode(start)}-${String.fromCharCode(start + 9)}]`, 'g'), c => String(c.charCodeAt(0) - start));
  }
  return text;
}

const numberWords = [
  'zero shunya शून्य', 'one ek एक', 'two do दो', 'three teen tin तीन', 'four char chaar चार',
  'five paanch panch पांच पाँच', 'six chhe che chhah छह छः', 'seven saat सात',
  'eight aath ath आठ', 'nine nau नौ', 'ten das दस',
];

export function normalizeIndicText(text: string): string {
  let t = asciiDigits(text.normalize('NFKC').replace(/\u093c/g, '').toLowerCase());
  const loanwords: Record<string, string> = { 'माइंड मैप': 'mind map', 'क्विज़': 'quiz', 'क्विज': 'quiz', 'बोर्ड': 'board', 'अंडू': 'undo', 'अनडू': 'undo', 'गेम': 'game', 'डायग्राम': 'diagram', 'टाइमर': 'timer', 'निपुण': 'nipun' };
  for (const [word, replacement] of Object.entries(loanwords)) t = t.replaceAll(word, replacement);
  return t.replace(/[।!?.,]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function normalizeCommandNumbers(text: string): string {
  return text.split(' ').map(word => {
    const number = numberWords.findIndex(aliases => aliases.split(' ').includes(word));
    return number === -1 ? word : String(number);
  }).join(' ');
}

export function isCompoundCommand(text: string): boolean {
  return /(?:^|\s)(?:and|aur|or|then|और|তারপর)(?:\s|$)/.test(text);
}
export function detectBoardLanguage(text: string): SupportedLanguage | undefined {
  const t = text.toLowerCase();
  const names: [SupportedLanguage, RegExp][] = [
    ['hi', /(?:hindi|हिंदी|हिन्दी)\s*(?:mein|me|में)/],
    ['bn', /(?:bengali|bangla|বাংলা)\s*(?:mein|me|में|তে)/], ['ta', /(?:tamil|தமிழ்)\s*(?:mein|में|il)/],
    ['te', /(?:telugu|తెలుగు)\s*(?:mein|में|lo)/], ['mr', /(?:marathi|मराठी)\s*(?:mein|में|मध्ये)/],
    ['en', /(?:in english|english mein|अंग्रेज़ी में)/],
  ];
  return names.find(([, re]) => re.test(t))?.[0];
}
