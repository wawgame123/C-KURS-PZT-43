import { useCallback, useEffect, useRef, useState } from "react";
import { isPageSwipeBlocked, unblockPageSwipe } from "@/lib/block-page-swipe";

const H_LOCK = 18;
const V_LOCK = 12;
const COMMIT_PX = 64;
const COMMIT_RATIO = 0.2;
const COMMIT_VELOCITY = 0.4;
const IGNORE = "select, input, textarea, button, a, label, [data-swipe-ignore]";

function ignoreTarget(event: PointerEvent) {
  const node =
    event.target instanceof Element
      ? event.target
      : event.target instanceof Node
        ? event.target.parentElement
        : null;
  return Boolean(node?.closest(IGNORE));
}

export function useHorizontalSwipe({
  enabled,
  onCommit,
  atEdge,
}: {
  enabled: boolean;
  onCommit: (direction: -1 | 1) => void;
  atEdge?: (direction: -1 | 1) => boolean;
}) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [width, setWidth] = useState(0);

  const trackingRef = useRef(false);
  const draggingRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const widthRef = useRef(1);
  const dxRef = useRef(0);
  const frameRef = useRef<HTMLDivElement>(null);
  const onCommitRef = useRef(onCommit);
  const atEdgeRef = useRef(atEdge);
  const enabledRef = useRef(enabled);
  const startRef = useRef({
    x: 0,
    y: 0,
    t: 0,
    rawDx: 0,
    axis: "" as "" | "h" | "v",
  });

  onCommitRef.current = onCommit;
  atEdgeRef.current = atEdge;
  enabledRef.current = enabled;

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => {
      const next = Math.max(frame.offsetWidth, 1);
      widthRef.current = next;
      setWidth(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const releasePointer = (pointerId: number | null) => {
    const frame = frameRef.current;
    if (frame && pointerId != null && frame.hasPointerCapture?.(pointerId)) {
      try {
        frame.releasePointerCapture(pointerId);
      } catch {
        /* already released */
      }
    }
  };

  const snap = useCallback(() => {
    const activeId = pointerIdRef.current;
    trackingRef.current = false;
    draggingRef.current = false;
    pointerIdRef.current = null;
    startRef.current.axis = "";
    startRef.current.rawDx = 0;
    dxRef.current = 0;
    setDx(0);
    setDragging(false);
    releasePointer(activeId);
  }, []);

  const finish = useCallback(() => {
    if (!trackingRef.current && !draggingRef.current && dxRef.current === 0) {
      pointerIdRef.current = null;
      return;
    }

    const wasHorizontal = startRef.current.axis === "h";
    const rawDx = startRef.current.rawDx;
    const pageWidth = widthRef.current;
    const elapsed = Math.max(performance.now() - startRef.current.t, 1);
    const velocity = rawDx / elapsed;
    const abs = Math.abs(rawDx);
    const distanceNeeded = Math.min(COMMIT_PX, pageWidth * COMMIT_RATIO);
    const direction: -1 | 1 = rawDx < 0 ? 1 : -1;
    const blocked = atEdgeRef.current?.(direction) === true;
    const reached =
      wasHorizontal &&
      !blocked &&
      (abs >= distanceNeeded || (abs >= 28 && Math.abs(velocity) >= COMMIT_VELOCITY));

    snap();
    if (reached) onCommitRef.current(direction);
  }, [snap]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    const onDown = (event: PointerEvent) => {
      if (!enabledRef.current) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (pointerIdRef.current != null) return;
      if (isPageSwipeBlocked(event.pointerId) || ignoreTarget(event)) {
        snap();
        return;
      }
      pointerIdRef.current = event.pointerId;
      trackingRef.current = true;
      draggingRef.current = false;
      startRef.current = {
        x: event.clientX,
        y: event.clientY,
        t: performance.now(),
        rawDx: 0,
        axis: "",
      };
    };

    const onMove = (event: PointerEvent) => {
      if (!trackingRef.current) return;
      if (pointerIdRef.current != null && event.pointerId !== pointerIdRef.current) return;
      if (isPageSwipeBlocked(event.pointerId)) {
        snap();
        return;
      }

      const start = startRef.current;
      const moveX = event.clientX - start.x;
      const moveY = event.clientY - start.y;
      const absX = Math.abs(moveX);
      const absY = Math.abs(moveY);

      if (!start.axis) {
        if (absX < H_LOCK && absY < V_LOCK) return;
        if (absX >= H_LOCK && absX >= absY * 1.1) {
          start.axis = "h";
          draggingRef.current = true;
          setDragging(true);
          try {
            frame.setPointerCapture(event.pointerId);
          } catch {
            /* optional */
          }
        } else if (absY >= V_LOCK && absY > absX) {
          snap();
          return;
        } else {
          return;
        }
      }

      if (start.axis !== "h") return;
      event.preventDefault();
      const pageWidth = widthRef.current;
      const direction: -1 | 1 = moveX < 0 ? 1 : -1;
      const resisted = atEdgeRef.current?.(direction) === true;
      start.rawDx = moveX;
      const next = Math.max(-pageWidth, Math.min(pageWidth, resisted ? moveX * 0.18 : moveX));
      dxRef.current = next;
      setDx(next);
    };

    const onUp = (event: Event) => {
      if ("pointerId" in event && typeof event.pointerId === "number") {
        unblockPageSwipe(event.pointerId);
      } else {
        unblockPageSwipe();
      }
      finish();
    };

    frame.addEventListener("pointerdown", onDown);
    frame.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    window.addEventListener("blur", onUp);
    document.addEventListener("visibilitychange", onUp);
    return () => {
      frame.removeEventListener("pointerdown", onDown);
      frame.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      window.removeEventListener("blur", onUp);
      document.removeEventListener("visibilitychange", onUp);
    };
  }, [finish, snap]);

  return {
    dx: dragging ? dx : 0,
    dragging,
    width,
    frameRef,
    settle: snap,
  };
}
