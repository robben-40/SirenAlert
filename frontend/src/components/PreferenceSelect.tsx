import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, type LucideIcon } from 'lucide-react';

export interface PreferenceOption<T> {
  value: T;
  label: string;
  description?: string;
  icon?: LucideIcon;
  previewSize?: number;
}

export function PreferenceSelect<T extends string | number>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly PreferenceOption<T>[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const selectedIndex = Math.max(0, options.findIndex(option => option.value === value));
  const selected = options[selectedIndex];
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(selectedIndex);
  const [placement, setPlacement] = useState<'top' | 'bottom'>('bottom');

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !trigger.current || !menu.current) return;
    const bounds = trigger.current.getBoundingClientRect();
    const height = menu.current.offsetHeight + 12;
    setPlacement(window.innerHeight - bounds.bottom < height && bounds.top > height ? 'top' : 'bottom');
  }, [open]);

  useEffect(() => {
    const option = menu.current?.children.item(activeIndex);
    if (open && option instanceof HTMLElement && typeof option.scrollIntoView === 'function') {
      option.scrollIntoView({ block: 'nearest' });
    }
  }, [open, activeIndex]);

  const choose = (index: number) => {
    onChange(options[index].value);
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.ctrlKey || event.metaKey) return;
    if (event.key === 'Tab') { setOpen(false); return; }
    if (event.key === 'Escape') { event.preventDefault(); setOpen(false); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(open ? (activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length : selectedIndex);
      setOpen(true);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault(); setActiveIndex(event.key === 'Home' ? 0 : options.length - 1); setOpen(true);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) choose(activeIndex);
      else { setActiveIndex(selectedIndex); setOpen(true); }
    } else if (event.key.length === 1) {
      const index = options.findIndex(option => option.label.toLocaleLowerCase('id').startsWith(event.key.toLocaleLowerCase('id')));
      if (index !== -1) { event.preventDefault(); setActiveIndex(index); setOpen(true); }
    }
  };
  const visual = (option: PreferenceOption<T>) => {
    const Icon = option.icon;
    return <span className="preference-icon" aria-hidden="true">{Icon ? <Icon size={22} /> : <span className="type-preview" style={{ fontSize: option.previewSize }}>Aa</span>}</span>;
  };

  return <div className="preference-field" ref={root}>
    <span className="preference-label" id={`${id}-label`}>{label}</span>
    <div className="preference-control">
    <button ref={trigger} type="button" className="preference-trigger cursor-interaction" role="combobox"
      aria-labelledby={`${id}-label ${id}-value`} aria-haspopup="listbox" aria-controls={`${id}-list`}
      aria-expanded={open} aria-activedescendant={open ? `${id}-option-${activeIndex}` : undefined}
      onKeyDown={onKeyDown} onBlur={event => { if (!root.current?.contains(event.relatedTarget)) setOpen(false); }}
      onClick={() => { setActiveIndex(selectedIndex); setOpen(previous => !previous); }}>
      {visual(selected)}
      <span className="preference-copy"><span className="preference-value" id={`${id}-value`}>{selected.label}</span>{selected.description && <span className="preference-description">{selected.description}</span>}</span>
      <ChevronDown className="preference-chevron" size={20} aria-hidden="true" />
    </button>
    {open && <div ref={menu} className="preference-menu" role="listbox" id={`${id}-list`} aria-labelledby={`${id}-label`} data-placement={placement}>
      {options.map((option, index) => <button type="button" role="option" id={`${id}-option-${index}`} key={option.value}
        className="preference-option cursor-interaction" tabIndex={-1} aria-selected={option.value === value}
        data-highlighted={index === activeIndex} onPointerMove={() => setActiveIndex(index)}
        onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
        {visual(option)}
        <span className="preference-copy"><span className="preference-value">{option.label}</span>{option.description && <span className="preference-description">{option.description}</span>}</span>
        {option.value === value && <Check className="preference-check" size={20} aria-hidden="true" />}
      </button>)}
    </div>}
    </div>
  </div>;
}
