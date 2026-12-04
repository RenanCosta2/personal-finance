import { AppError, validationError } from './errors.js';

export const MAX_SAFE_CENTS_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
export const MIN_SAFE_CENTS_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

export function toBigIntCents(value: number): bigint {
  if (!Number.isSafeInteger(value)) {
    throw validationError('Valor em centavos deve ser um inteiro seguro.');
  }

  return BigInt(value);
}

export function toNullableBigIntCents(
  value: number | null | undefined,
): bigint | null {
  if (value === null || value === undefined) {
    return null;
  }

  return toBigIntCents(value);
}

export function toSignedBigIntCents(value: number): bigint {
  if (
    !Number.isSafeInteger(value) ||
    Math.abs(value) > Number.MAX_SAFE_INTEGER
  ) {
    throw validationError(
      'Valor em centavos com sinal deve ser um inteiro seguro.',
    );
  }

  return BigInt(value);
}

export function toNullableSignedBigIntCents(
  value: number | null | undefined,
): bigint | null {
  if (value === null || value === undefined) {
    return null;
  }

  return toSignedBigIntCents(value);
}

export function toSafeNumberCents(value: bigint): number {
  if (value > MAX_SAFE_CENTS_BIGINT || value < MIN_SAFE_CENTS_BIGINT) {
    throw new AppError(
      500,
      'INTERNAL_ERROR',
      'Valor monetário excede o limite seguro de precisão numérica JSON.',
    );
  }

  return Number(value);
}

export function toNullableSafeNumberCents(
  value: bigint | null | undefined,
): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  return toSafeNumberCents(value);
}

export function toSignedSafeNumberCents(value: bigint): number {
  return toSafeNumberCents(value);
}

export function toNullableSignedSafeNumberCents(
  value: bigint | null | undefined,
): number | null {
  return toNullableSafeNumberCents(value);
}
