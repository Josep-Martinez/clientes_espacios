export function parseEnvironmentValue(rawValue) {
  const quote = rawValue[0];
  if (quote === "'" || quote === '"') {
    let closingQuote = -1;
    for (let index = 1; index < rawValue.length; index += 1) {
      if (rawValue[index] !== quote) continue;
      let backslashes = 0;
      for (let previous = index - 1; previous >= 0; previous -= 1) {
        if (rawValue[previous] !== "\\") break;
        backslashes += 1;
      }
      if (backslashes % 2 === 0) {
        closingQuote = index;
        break;
      }
    }
    if (closingQuote === rawValue.length - 1) {
      return rawValue.slice(1, closingQuote);
    }
    if (
      closingQuote !== -1 &&
      rawValue
        .slice(closingQuote + 1)
        .trimStart()
        .startsWith("#")
    ) {
      return rawValue.slice(1, closingQuote);
    }
    if (closingQuote !== -1) return rawValue;
  }

  const commentIndex = rawValue.indexOf("#");
  return commentIndex === -1
    ? rawValue
    : rawValue.slice(0, commentIndex).trimEnd();
}
