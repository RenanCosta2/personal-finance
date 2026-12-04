import type {
  WishlistItem,
  WishlistPriority,
  WishlistStatus,
} from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { createAuditLog, type AuditContext } from '../../lib/audit.js';
import { notFound } from '../../lib/errors.js';
import {
  toBigIntCents,
  toNullableSafeNumberCents,
  toSafeNumberCents,
  toSignedSafeNumberCents,
} from '../../lib/money.js';
import {
  evaluateWishlistItem,
  type WishlistTrafficLight,
} from '../../domain/goals-wishlist.js';
import { computeMonthlyGoalContext } from '../goals/goals.service.js';
import type {
  CreateWishlistBody,
  ListWishlistQuery,
  PurchaseWishlistBody,
  UpdateWishlistBody,
} from './wishlist.schemas.js';

export interface WishlistItemDto {
  id: string;
  name: string;
  priceCents: number;
  plannedInstallments: number;
  currency: string;
  priority: WishlistPriority;
  status: WishlistStatus;
  targetMonth: string | null;
  url: string | null;
  notes: string | null;
  purchasedAt: string | null;
  purchasedTransactionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WishlistItemViabilityDto {
  monthlyImpactCents: number;
  remainingAfterPurchaseCents: number;
  remainingMarginPercent: number;
  trafficLight: WishlistTrafficLight;
  reason: string;
  hasUndefinedPendingWarning: boolean;
}

export interface WishlistItemWithViabilityDto extends WishlistItemDto {
  viability: WishlistItemViabilityDto;
}

export interface WishlistListResponseDto {
  context: {
    month: string;
    availableForWishlistCents: number;
    monthlySavingsTargetCents: number | null;
    monthlySpendingCapCents: number | null;
    undefinedPendingCount: number;
  };
  data: WishlistItemWithViabilityDto[];
}

const STATUS_SORT_WEIGHT: Record<WishlistStatus, number> = {
  WANTING: 0,
  PURCHASED: 1,
  DISCARDED: 2,
};

const PRIORITY_SORT_WEIGHT: Record<WishlistPriority, number> = {
  HIGH: 0,
  MEDIUM: 1,
  LOW: 2,
};

export function toWishlistItemDto(item: WishlistItem): WishlistItemDto {
  return {
    id: item.id,
    name: item.name,
    priceCents: toSafeNumberCents(item.priceCents),
    plannedInstallments: item.plannedInstallments,
    currency: item.currency,
    priority: item.priority,
    status: item.status,
    targetMonth: item.targetMonth ? item.targetMonth.trim() : null,
    url: item.url,
    notes: item.notes,
    purchasedAt: item.purchasedAt ? item.purchasedAt.toISOString() : null,
    purchasedTransactionId: item.purchasedTransactionId,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export async function listWishlistItems(
  userId: string,
  query: ListWishlistQuery,
): Promise<WishlistListResponseDto> {
  const [goalContext, items] = await Promise.all([
    computeMonthlyGoalContext(userId, query.month),
    prisma.wishlistItem.findMany({
      where: {
        userId,
        deletedAt: null,
        ...(query.status ? { status: query.status } : {}),
        ...(query.priority ? { priority: query.priority } : {}),
      },
    }),
  ]);

  items.sort((a, b) => {
    const statusDiff =
      STATUS_SORT_WEIGHT[a.status] - STATUS_SORT_WEIGHT[b.status];
    if (statusDiff !== 0) return statusDiff;

    const priorityDiff =
      PRIORITY_SORT_WEIGHT[a.priority] - PRIORITY_SORT_WEIGHT[b.priority];
    if (priorityDiff !== 0) return priorityDiff;

    return b.createdAt.getTime() - a.createdAt.getTime();
  });

  const data: WishlistItemWithViabilityDto[] = items.map((item) => {
    const viability = evaluateWishlistItem({
      priceCents: item.priceCents,
      plannedInstallments: item.plannedInstallments,
      availableForWishlistCents: goalContext.availableForWishlist,
      undefinedPendingCount: goalContext.undefinedPendingCount,
    });

    return {
      ...toWishlistItemDto(item),
      viability: {
        monthlyImpactCents: toSafeNumberCents(viability.monthlyImpactCents),
        remainingAfterPurchaseCents: toSignedSafeNumberCents(
          viability.remainingAfterPurchaseCents,
        ),
        remainingMarginPercent: viability.remainingMarginPercent,
        trafficLight: viability.trafficLight,
        reason: viability.reason,
        hasUndefinedPendingWarning: viability.hasUndefinedPendingWarning,
      },
    };
  });

  return {
    context: {
      month: goalContext.month,
      availableForWishlistCents: toSignedSafeNumberCents(
        goalContext.availableForWishlist,
      ),
      monthlySavingsTargetCents: toNullableSafeNumberCents(
        goalContext.monthlySavingsGoal?.targetAmountCents ?? null,
      ),
      monthlySpendingCapCents: toNullableSafeNumberCents(
        goalContext.monthlySpendingCapGoal?.targetAmountCents ?? null,
      ),
      undefinedPendingCount: goalContext.undefinedPendingCount,
    },
    data,
  };
}

export async function createWishlistItem(
  userId: string,
  input: CreateWishlistBody,
  context: AuditContext,
): Promise<WishlistItemDto> {
  const created = await prisma.$transaction(async (tx) => {
    const record = await tx.wishlistItem.create({
      data: {
        userId,
        name: input.name,
        priceCents: toBigIntCents(input.priceCents),
        plannedInstallments: input.plannedInstallments,
        priority: input.priority,
        targetMonth: input.targetMonth ?? null,
        url: input.url ?? null,
        notes: input.notes ?? null,
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'WISHLIST_ITEM',
      entityId: record.id,
      action: 'CREATE',
      newValues: toWishlistItemDto(record),
      context,
    });

    return record;
  });

  return toWishlistItemDto(created);
}

export async function updateWishlistItem(
  userId: string,
  itemId: string,
  input: UpdateWishlistBody,
  context: AuditContext,
): Promise<WishlistItemDto> {
  const existing = await prisma.wishlistItem.findFirst({
    where: {
      id: itemId,
      userId,
      deletedAt: null,
    },
  });

  if (!existing) {
    throw notFound('Item da lista de desejos não encontrado.');
  }

  const nextStatus = input.status ?? existing.status;
  let nextPurchasedAt = existing.purchasedAt;
  let nextPurchasedTransactionId = existing.purchasedTransactionId;

  if (input.status !== undefined) {
    if (nextStatus === 'PURCHASED') {
      nextPurchasedAt = existing.purchasedAt ?? new Date();
    } else {
      nextPurchasedAt = null;
      nextPurchasedTransactionId = null;
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.wishlistItem.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.priceCents !== undefined
          ? { priceCents: toBigIntCents(input.priceCents) }
          : {}),
        ...(input.plannedInstallments !== undefined
          ? { plannedInstallments: input.plannedInstallments }
          : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        status: nextStatus,
        purchasedAt: nextPurchasedAt,
        purchasedTransactionId: nextPurchasedTransactionId,
        ...(input.targetMonth !== undefined
          ? { targetMonth: input.targetMonth }
          : {}),
        ...(input.url !== undefined ? { url: input.url } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'WISHLIST_ITEM',
      entityId: record.id,
      action: 'UPDATE',
      oldValues: toWishlistItemDto(existing),
      newValues: toWishlistItemDto(record),
      context,
    });

    return record;
  });

  return toWishlistItemDto(updated);
}

export async function purchaseWishlistItem(
  userId: string,
  itemId: string,
  input: PurchaseWishlistBody,
  context: AuditContext,
): Promise<WishlistItemDto> {
  const existing = await prisma.wishlistItem.findFirst({
    where: {
      id: itemId,
      userId,
      deletedAt: null,
    },
  });

  if (!existing) {
    throw notFound('Item da lista de desejos não encontrado.');
  }

  const purchasedTransactionId = input.purchasedTransactionId ?? null;
  if (purchasedTransactionId !== null) {
    const txRecord = await prisma.transaction.findFirst({
      where: {
        id: purchasedTransactionId,
        userId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!txRecord) {
      throw notFound('Transação vinculada não encontrada.');
    }
  }

  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.wishlistItem.update({
      where: { id: existing.id },
      data: {
        status: 'PURCHASED',
        purchasedAt: now,
        purchasedTransactionId,
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'WISHLIST_ITEM',
      entityId: record.id,
      action: 'WISHLIST_PURCHASE',
      oldValues: toWishlistItemDto(existing),
      newValues: toWishlistItemDto(record),
      context,
    });

    return record;
  });

  return toWishlistItemDto(updated);
}

export async function deleteWishlistItem(
  userId: string,
  itemId: string,
  context: AuditContext,
): Promise<void> {
  const existing = await prisma.wishlistItem.findFirst({
    where: {
      id: itemId,
      userId,
      deletedAt: null,
    },
  });

  if (!existing) {
    throw notFound('Item da lista de desejos não encontrado.');
  }

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.wishlistItem.update({
      where: { id: existing.id },
      data: { deletedAt: now },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'WISHLIST_ITEM',
      entityId: existing.id,
      action: 'DELETE',
      oldValues: toWishlistItemDto(existing),
      newValues: { deletedAt: now.toISOString() },
      context,
    });
  });
}
