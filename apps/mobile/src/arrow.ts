// At large text the "›" wrapped onto a line of its own (320 point walks, 24 Dec 2026), so the space
// before it is drawn as a no-break space. A button keeps its plain words as its spoken name.
export const keepArrow = (label: string) => label.endsWith(' ›') ? `${label.slice(0, -2)}\u00a0›` : label;
