export function replaceExactText(
  current: string,
  oldText: string,
  newText: string,
  path: string
): string {
  if (!oldText) throw new Error(`edit_file requires non-empty oldText in ${path}.`);
  const first = current.indexOf(oldText);
  if (first < 0) {
    throw new Error(`edit_file could not find the exact target block in ${path}.`);
  }
  if (current.indexOf(oldText, first + oldText.length) >= 0) {
    throw new Error(`edit_file found multiple exact matches in ${path}; provide a larger block.`);
  }
  return current.slice(0, first) + newText + current.slice(first + oldText.length);
}

export function shouldContinueSelfHeal(errorCount: number, retryCount: number): boolean {
  return errorCount > 0 && retryCount < 3;
}
