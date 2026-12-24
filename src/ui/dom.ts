/** Finds an element that index.html must contain, and checks its type. */
export function find<T extends Element>(selector: string, type: new () => T): T {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`Missing element: ${selector}`);
  return element;
}

/** Makes an element. Text goes in as text, so nothing in the data can become HTML. */
export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: { className?: string; label?: string } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (options.className) element.className = options.className;
  if (options.label) element.setAttribute('aria-label', options.label);
  element.append(...children);
  return element;
}

export function makeButton(className: string, onClick: () => void, ...children: (Node | string)[]): HTMLButtonElement {
  const button = make('button', { className }, ...children);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}
