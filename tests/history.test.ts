import { expect, it } from 'vitest';
import { History } from '../src/history.ts';

const make = () => {
  const history = new History<{ v: number }>((state) => String(state.v));
  history.start({ v: 0 });
  return history;
};

it('undoes and redoes, and stops at both ends', () => {
  const history = make();
  history.add({ v: 1 });
  history.add({ v: 1 });
  history.add({ v: 2 });
  expect(history.can(1)).toBe(false);
  expect(history.move(-1)).toEqual({ v: 1 });
  expect(history.move(-1)).toEqual({ v: 0 });
  expect(history.move(-1)).toBeNull();
  expect(history.move(1)).toEqual({ v: 1 });
});

it('a new step removes the steps that were undone', () => {
  const history = make();
  history.add({ v: 1 });
  history.move(-1);
  history.add({ v: 5 });
  expect(history.can(1)).toBe(false);
  expect(history.move(-1)).toEqual({ v: 0 });
});

it('keeps the newest 100 steps', () => {
  const history = make();
  for (let v = 1; v <= 150; v++) history.add({ v });
  let last = null;
  for (let state = history.move(-1); state; state = history.move(-1)) last = state;
  expect(last).toEqual({ v: 51 });
});
