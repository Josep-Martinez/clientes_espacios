export function missingArchiveTables(tables, observedTables) {
  return tables.filter((table) => !observedTables.has(table));
}

export function rowCountsMatch(expected, actual) {
  if (!expected || !actual) return false;
  const expectedTables = Object.keys(expected).sort();
  const actualTables = Object.keys(actual).sort();
  return (
    expectedTables.length === actualTables.length &&
    expectedTables.every(
      (table, index) =>
        table === actualTables[index] &&
        Number.isSafeInteger(expected[table]) &&
        expected[table] === actual[table],
    )
  );
}
