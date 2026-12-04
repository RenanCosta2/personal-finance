import { validationError } from '../lib/errors.js';

export function splitInstallments(
  totalAmountCents: bigint,
  count: number,
): bigint[] {
  if (!Number.isInteger(count) || count < 2 || count > 120) {
    throw validationError('Número de parcelas deve ser um inteiro entre 2 e 120.');
  }

  if (totalAmountCents <= 0n) {
    throw validationError('Valor total do parcelamento deve ser maior que zero.');
  }

  const n = BigInt(count);
  if (totalAmountCents < n) {
    throw validationError(
      'Valor total deve ser maior ou igual ao número de parcelas (mínimo de 1 centavo por parcela).',
    );
  }

  const base = totalAmountCents / n;
  const remainder = totalAmountCents % n;

  const installments: bigint[] = [base + remainder];
  for (let i = 1; i < count; i += 1) {
    installments.push(base);
  }

  return installments;
}
