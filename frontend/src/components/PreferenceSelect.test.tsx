// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { PreferenceSelect } from './PreferenceSelect';

afterEach(cleanup);

function Example() {
  const [theme, setTheme] = useState('auto');
  return <><PreferenceSelect label="Tema" value={theme} onChange={setTheme} options={[
    { value: 'auto', label: 'Ikuti perangkat' },
    { value: 'light', label: 'Terang' },
    { value: 'dark', label: 'Gelap' },
  ]} /><button>Di luar pilihan</button></>;
}

it('supports keyboard selection while keeping focus on the combobox', () => {
  render(<Example />);
  const trigger = screen.getByRole('combobox', { name: 'Tema Ikuti perangkat' });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  fireEvent.keyDown(trigger, { key: 'Enter' });
  expect(screen.getByRole('combobox', { name: 'Tema Terang' })).toBe(trigger);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(trigger);
});

it('cancels without changing the value and closes on outside interaction', () => {
  render(<Example />);
  const trigger = screen.getByRole('combobox');
  fireEvent.click(trigger);
  fireEvent.keyDown(trigger, { key: 'End' });
  fireEvent.keyDown(trigger, { key: 'Escape' });
  expect(screen.getByRole('combobox', { name: 'Tema Ikuti perangkat' })).toBe(trigger);
  fireEvent.click(trigger);
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Di luar pilihan' }));
  expect(screen.queryByRole('listbox')).toBeNull();
});

it('supports pointer choice, typeahead, and an explicit selected marker', () => {
  render(<Example />);
  const trigger = screen.getByRole('combobox');
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('option', { name: /Terang/ }));
  expect(screen.getByRole('combobox', { name: 'Tema Terang' })).toBe(trigger);
  fireEvent.keyDown(trigger, { key: 'g' });
  fireEvent.keyDown(trigger, { key: 'Enter' });
  fireEvent.click(trigger);
  expect(screen.getByRole('option', { name: 'Gelap' }).getAttribute('aria-selected')).toBe('true');
});
