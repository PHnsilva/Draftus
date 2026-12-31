// O REST de views aceita IDs numéricos de campos retornados pelo Project.
export function resolveViewFields(view, fields) {
  const byName = new Map(fields.map(f => [f.name, f]));
  const visible = [], unavailable = [];
  for (const name of view.visible ?? []) {
    if (Number.isSafeInteger(byName.get(name)?.databaseId)) visible.push(name);
    else unavailable.push(name);
  }
  return { view: { ...view, visible }, unavailable };
}
