let blockedId: number | null = null;

export function blockPageSwipe(pointerId: number) {
  blockedId = pointerId;
}

export function isPageSwipeBlocked(pointerId: number) {
  return blockedId === pointerId;
}

export function unblockPageSwipe(pointerId?: number) {
  if (pointerId == null || blockedId === pointerId) blockedId = null;
}
