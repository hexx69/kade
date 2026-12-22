export function streetText(element: HTMLElement) {
  let opening = "", dialogue = "", hint = "";

  function show(): void {
    const line = opening || dialogue || hint;
    if (element.textContent !== line) element.textContent = line;
    const hidden = !line;
    if (element.hidden !== hidden) element.hidden = hidden;
  }

  return {
    get openingActive(): boolean { return Boolean(opening); },
    opening(line: string): void { opening = line; show(); },
    dialogue(line: string): void { dialogue = line; show(); },
    hint(line: string): void { hint = line; show(); },
  };
}
