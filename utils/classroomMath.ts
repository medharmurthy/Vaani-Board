import { asciiDigits } from './indicNormalize';

const unit = (name: string, scale: number, aliases: string[] = [], offset = 0) => ({ name, scale, aliases, offset });

export const conversionUnits = {
  Length: [unit('Meter', 1, ['m', 'metre']), unit('Kilometer', 1e3, ['km', 'kilometre']), unit('Centimeter', .01, ['cm', 'centimetre']),
    unit('Millimeter', .001, ['mm', 'millimetre']), unit('Mile', 1609.344, ['mi']), unit('Yard', .9144, ['yd']), unit('Foot', .3048, ['ft', 'feet']), unit('Inch', .0254, ['in', 'inches'])],
  Mass: [unit('Kilogram', 1, ['kg']), unit('Gram', .001, ['g']), unit('Milligram', 1e-6, ['mg']), unit('Tonne', 1000, ['t', 'metric ton']),
    unit('Pound', .45359237, ['lb', 'lbs']), unit('Ounce', .028349523125, ['oz'])],
  Temperature: [unit('Celsius', 1, ['c', '°c'], 273.15), unit('Fahrenheit', 5 / 9, ['f', '°f'], 273.15 - 32 * 5 / 9), unit('Kelvin', 1, ['k'])],
  Volume: [unit('Liter', 1, ['l', 'litre']), unit('Milliliter', .001, ['ml', 'millilitre']), unit('US gallon', 3.785411784, ['gal', 'gallon']),
    unit('Cubic meter', 1000, ['m³', 'm3', 'cubic metre'])],
};

type ConversionUnit = ReturnType<typeof unit>;

export function convertUnits(value: number, from: ConversionUnit, to: ConversionUnit): string {
  const result = (value * from.scale + from.offset - to.offset) / to.scale;
  if (!Number.isFinite(result)) return '';
  return String(Number(result.toPrecision(10)));
}

export function calculate(left: number, operator: string, right: number): number {
  if (!Number.isFinite(left) || !Number.isFinite(right)) return NaN;
  switch (operator) {
    case '+': return left + right;
    case '-': case '−': return left - right;
    case '*': case '×': return left * right;
    case '/': case '÷': return left / right;
    case '%': return left % right;
    default: return NaN;
  }
}

function parseUnit(group: ConversionUnit[], input: string) {
  return group.find(unit => [unit.name.toLowerCase(), ...unit.aliases].some(alias => input === alias || input === alias + 's'));
}

export function parseClassroomMath(transcript: string): string | null {
  const text = asciiDigits(transcript.normalize('NFKC')).toLowerCase().trim().replace(/[?!।]$/, '');
  const arithmetic = text.replace(/^(?:calculate|what is)\s+/, '').match(/^([-+]?\d+(?:\.\d+)?)\s*(\+|-|−|\*|×|\/|÷|%|plus|minus|times|divided by)\s*([-+]?\d+(?:\.\d+)?)$/);
  if (arithmetic) {
    const [, left, operation, right] = arithmetic;
    const words = { plus: '+', minus: '-', times: '*', 'divided by': '/' };
    const result = calculate(Number(left), words[operation] || operation, Number(right));
    return Number.isFinite(result) ? String(Number(result.toPrecision(10))) : 'That calculation is undefined.';
  }
  const conversion = text.match(/^(?:convert\s+)?([-+]?\d+(?:\.\d+)?)\s*([a-z°0-9 ]+?)\s+(?:to|in)\s+([a-z°0-9 ]+)$/);
  if (!conversion) return null;
  const [, value, source, destination] = conversion;
  for (const group of Object.values(conversionUnits)) {
    const from = parseUnit(group, source);
    const to = parseUnit(group, destination);
    if (from && to) return `${convertUnits(Number(value), from, to)} ${destination}`;
  }
  return null;
}
