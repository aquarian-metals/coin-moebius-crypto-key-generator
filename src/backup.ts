import { wordlist } from '@scure/bip39/wordlists/english.js';
import encodeQR from 'qr';

export type Question = { position: number; answer: string; choices: string[] };

function pick(size: number) {
  const bound = 65536 - (65536 % size);
  const draw = new Uint16Array(1);
  do crypto.getRandomValues(draw);
  while (draw[0]! >= bound);
  return draw[0]! % size;
}

export function questions(phrase: string, count: number): Question[] {
  const words = phrase.split(' ');
  if (words.length !== count || count < 3) throw new Error('Invalid phrase length');
  const positions = words.map((_, i) => i);
  const alternatives = wordlist.filter((word) => !words.includes(word));
  return Array.from({ length: 3 }, () => {
    const position = positions.splice(pick(positions.length), 1)[0]!;
    const answer = words[position]!;
    const choices = Array.from(
      { length: 2 },
      () => alternatives.splice(pick(alternatives.length), 1)[0]!,
    );
    choices.splice(pick(3), 0, answer);
    return { position: position + 1, answer, choices };
  });
}

export function paintCode(canvas: HTMLCanvasElement, phrase: string) {
  const matrix = encodeQR(phrase, 'raw', { ecc: 'medium', encoding: 'byte', border: 4 });
  const size = matrix.length;
  const scale = 8;
  canvas.width = canvas.height = size * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Display unavailable');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (matrix[y]![x]) ctx.fillRect(x * scale, y * scale, scale, scale);
}
