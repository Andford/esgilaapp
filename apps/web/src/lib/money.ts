// Dinero en la UI: siempre centavos como bigint. Nunca parseFloat para importes.
import { formatMXN, type Cents } from '@domain/payroll.ts';

export { formatMXN };
export type { Cents };

/** PostgREST devuelve bigint como number (o string si es enorme). */
export function centsFromDb(v: number | string | null | undefined): Cents | null {
  if (v === null || v === undefined) return null;
  return BigInt(typeof v === 'number' ? Math.trunc(v) : v);
}

/**
 * Convierte lo que escribe el usuario ("1,234.5", "$100", "80") a centavos.
 * Devuelve null si no es un importe válido o tiene más de 2 decimales (no redondea).
 */
export function parsePesos(text: string): Cents | null {
  const t = text.trim().replace(/^\$/, '').replace(/,/g, '');
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  return BigInt(m[1]) * 100n + BigInt((m[2] ?? '').padEnd(2, '0'));
}

/** Para enviar a la base: los centavos de una tarifa caben sin problema en number. */
export function centsToDb(c: Cents): number {
  if (c > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Importe fuera de rango');
  return Number(c);
}

/** Centavos → texto editable sin símbolo ("1234.50"). */
export function centsToInput(c: Cents): string {
  return `${c / 100n}.${(c % 100n).toString().padStart(2, '0')}`;
}
