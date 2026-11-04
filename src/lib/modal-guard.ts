'use client';

const BACKDROP_SELECTOR = '.modal-overlay, .modal-overlay-end';
const CLOSE_SELECTOR = '.form-close, .modal-close, .btn-cancel, [data-modal-close]';
const CONFIRM_MESSAGE = 'You have unsaved changes. Close this form and discard them?';

let installed = false;
const dirtyOverlays = new WeakSet<Element>();

function asElement(target: EventTarget | null): Element | null {
  return target instanceof Element ? target : null;
}

function isBackdrop(target: EventTarget | null): boolean {
  const el = asElement(target);
  return !!el && el.matches(BACKDROP_SELECTOR);
}

function ownerOverlay(target: EventTarget | null): Element | null {
  const el = asElement(target);
  return el ? el.closest(BACKDROP_SELECTOR) : null;
}

function isCloseTrigger(target: EventTarget | null): boolean {
  const el = asElement(target);
  if (!el) return false;
  if (el.closest(CLOSE_SELECTOR)) return true;
  const button = el.closest('button, [role="button"]');
  if (!button) return false;
  const label = (button.getAttribute('aria-label') || button.textContent || '').trim().toLowerCase();
  return /^(cancel|close|discard|dismiss|×|✕|✖|✗|x)$/.test(label);
}

function block(e: Event): void {
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
}

function confirmDiscard(overlay: Element | null): boolean {
  if (!overlay || !dirtyOverlays.has(overlay)) return true;
  if (window.confirm(CONFIRM_MESSAGE)) {
    dirtyOverlays.delete(overlay);
    return true;
  }
  return false;
}

function topOverlay(): Element | null {
  const overlays = document.querySelectorAll(BACKDROP_SELECTOR);
  return overlays.length ? overlays[overlays.length - 1] : null;
}

export function installModalGuard(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  document.addEventListener('click', (e) => {
    if (isBackdrop(e.target)) {
      block(e);
      return;
    }
    if (isCloseTrigger(e.target) && !confirmDiscard(ownerOverlay(e.target))) block(e);
  }, true);

  document.addEventListener('mousedown', (e) => {
    if (isBackdrop(e.target)) block(e);
  }, true);

  document.addEventListener('contextmenu', (e) => {
    if (isBackdrop(e.target)) block(e);
  }, true);

  const markDirty = (e: Event) => {
    if (!e.isTrusted) return;
    const overlay = ownerOverlay(e.target);
    if (overlay) dirtyOverlays.add(overlay);
  };
  document.addEventListener('input', markDirty, true);
  document.addEventListener('change', markDirty, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !confirmDiscard(topOverlay())) block(e);
  }, true);
}
