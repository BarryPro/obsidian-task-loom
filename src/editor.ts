export interface TextSelectionState {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function changeIndent(
  state: TextSelectionState,
  outdent: boolean,
  unit = '  ',
): TextSelectionState {
  const { value } = state;
  const start = clamp(state.selectionStart, 0, value.length);
  const end = clamp(state.selectionEnd, start, value.length);
  const blockStart = value.lastIndexOf('\n', start - 1) + 1;
  const lastTouched = end > start ? end - 1 : end;
  const nextBreak = value.indexOf('\n', lastTouched);
  const blockEnd = nextBreak === -1 ? value.length : nextBreak;
  const block = value.slice(blockStart, blockEnd);
  const lines = block.split('\n');

  const oldLineLengths = lines.map((line) => line.length);
  const newLines: string[] = [];
  const removals: number[] = [];
  for (const line of lines) {
    if (!outdent) {
      newLines.push(`${unit}${line}`);
      removals.push(0);
      continue;
    }
    const hasTab = line.startsWith('\t');
    const leadingSpaces = /^ */.exec(line)?.[0].length ?? 0;
    const removeCount = hasTab ? 1 : Math.min(leadingSpaces, unit.length);
    removals.push(removeCount);
    newLines.push(line.slice(removeCount));
  }
  const newBlock = newLines.join('\n');
  if (newBlock === block) {
    return { value, selectionStart: start, selectionEnd: end };
  }

  const oldStarts: number[] = [];
  const newStarts: number[] = [];
  let oldOffset = 0;
  let newOffset = 0;
  for (let index = 0; index < lines.length; index += 1) {
    oldStarts.push(oldOffset);
    newStarts.push(newOffset);
    oldOffset += (oldLineLengths[index] ?? 0) + 1;
    newOffset += (newLines[index]?.length ?? 0) + 1;
  }

  const mapOffset = (offset: number): number => {
    const relative = clamp(offset - blockStart, 0, block.length);
    if (relative === block.length) return blockStart + newBlock.length;
    let index = 0;
    while (
      index < oldStarts.length - 1
      && relative > (oldStarts[index] ?? 0) + (oldLineLengths[index] ?? 0)
    ) {
      index += 1;
    }
    const lineRelative = relative - (oldStarts[index] ?? 0);
    if (outdent) {
      return blockStart + (newStarts[index] ?? 0)
        + Math.max(0, lineRelative - (removals[index] ?? 0));
    }
    return blockStart + (newStarts[index] ?? 0) + lineRelative + unit.length;
  };

  const nextValue = `${value.slice(0, blockStart)}${newBlock}${value.slice(blockEnd)}`;
  return {
    value: nextValue,
    selectionStart: mapOffset(start),
    selectionEnd: mapOffset(end),
  };
}
