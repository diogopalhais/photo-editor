/** Movement in pixels before a touch becomes a drag, so a scroll or a tap does not change the value by accident. */
const SLOP = 4;

/**
 * Makes the whole label of a slider work as its handle on touch screens. Without this, iPhones move a slider only
 * when the finger starts exactly on the thumb. The value changes by the distance of the drag, so it does not jump.
 * In style.css, a touch screen sends these events to the label. A mouse still uses the browser's own slider.
 */
export function easySlider(input: HTMLInputElement): void {
  const label = input.closest('label')!;
  let drag: { id: number; x: number; from: number; moving: boolean } | null = null;

  const set = (value: number) => {
    const before = input.value;
    input.valueAsNumber = value; // the browser keeps it in the range and on a step
    if (input.value !== before) input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const range = () => Number(input.max) - Number(input.min);
  /** The distance that the middle of the thumb can move. */
  const travel = () => Math.max(1, input.clientWidth - Number.parseFloat(getComputedStyle(input).getPropertyValue('--thumb')));

  label.addEventListener('pointerdown', (event) => {
    if (event.target === input || !event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, from: input.valueAsNumber, moving: false };
  });
  label.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.id) return;
    if (!drag.moving) {
      const moved = event.clientX - drag.x;
      if (Math.abs(moved) < SLOP) return;
      drag.moving = true;
      drag.x += Math.sign(moved) * SLOP;
      label.setPointerCapture(event.pointerId);
    }
    set(drag.from + ((event.clientX - drag.x) / travel()) * range());
  });
  label.addEventListener('pointerup', (event) => {
    if (event.pointerId !== drag?.id) return;
    const box = input.getBoundingClientRect();
    // A tap on the track moves the thumb there. A tap on the name does nothing.
    if (!drag.moving && event.clientY >= box.top)
      set(Number(input.min) + ((event.clientX - box.left - (box.width - travel()) / 2) / travel()) * range());
    drag = null;
  });
  label.addEventListener('pointercancel', (event) => {
    if (event.pointerId === drag?.id) drag = null;
  });
}
