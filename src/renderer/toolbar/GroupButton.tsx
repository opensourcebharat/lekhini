import { onCleanup } from 'solid-js';
import type { JSX } from 'solid-js';

interface Props {
  active: boolean;
  open: boolean;
  title: string;
  label: string;
  onSelect: (el: HTMLButtonElement) => void;
  onOpenFlyout: (el: HTMLButtonElement) => void;
  children: JSX.Element;
}

const LONG_PRESS_MS = 320;

export function GroupButton(props: Props) {
  let btnEl: HTMLButtonElement | undefined;
  let pressTimer: number | null = null;
  let longPressed = false;

  const cancelPress = () => {
    if (pressTimer !== null) {
      window.clearTimeout(pressTimer);
      pressTimer = null;
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    longPressed = false;
    cancelPress();
    pressTimer = window.setTimeout(() => {
      pressTimer = null;
      longPressed = true;
      if (btnEl) props.onOpenFlyout(btnEl);
    }, LONG_PRESS_MS);
  };

  const onClick = () => {
    if (longPressed) {
      longPressed = false;
      return;
    }
    if (!btnEl) return;
    if (props.active) props.onOpenFlyout(btnEl);
    else props.onSelect(btnEl);
  };

  const onCornerClick = (e: MouseEvent) => {
    e.stopPropagation();
    cancelPress();
    longPressed = false;
    if (btnEl) props.onOpenFlyout(btnEl);
  };

  onCleanup(cancelPress);

  return (
    <button
      ref={btnEl}
      class={`tool-btn group-btn ${props.active ? 'active' : ''} ${props.open ? 'open' : ''}`}
      onPointerDown={onPointerDown}
      onPointerUp={cancelPress}
      onPointerLeave={cancelPress}
      onClick={onClick}
      title={props.title}
      aria-label={props.label}
      aria-haspopup="menu"
      aria-expanded={props.open}
    >
      {props.children}
      <span class="group-corner" onClick={onCornerClick} aria-hidden="true" />
    </button>
  );
}
