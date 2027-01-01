// The tree and the flat search have independent pages. A schema response contains
// counts only. The two child lists are requested separately, on first expansion.
export function rootPage(filter) {
  return { action: filter ? "tables" : "schemas", filter };
}

export function fill(node, page, result) {
  node.page = page;
  node.more = result.More;
  node.rows = result.Rows ?? [];
  if (node.action !== "schemas") return;
  node.schemas = node.rows.map(([schema, tables, views], i) => ({
    schema, id: "schema-" + i, count: Number(tables) + Number(views),
    groups: [
      { schema, id: "tables-" + i, action: "only-tables", label: "Tables", count: Number(tables) },
      { schema, id: "views-" + i, action: "only-views", label: "Views", count: Number(views) },
    ],
  }));
}

export function listItems(root, postgres) {
  const items = [];
  function leaves(node, indent) {
    if (!node.rows) return;
    node.rows.forEach((table, index) => items.push({ table, indent, id: (node.id ? node.id + "-" : "table") + index }));
    if (!node.rows.length) items.push({ note: node.filter ? "No tables or views match" : "No objects", indent });
    links(node, indent);
  }
  function links(node, indent) {
    const label = node.label?.toLowerCase() ?? (node.filter ? "matches" : "schemas");
    const prefix = node.id ? node.id + "-" : "";
    if (node.page) items.push({ node, id: prefix + "prev", or: prefix + "more", page: node.page - 1, indent, label: "Previous " + label });
    if (node.more) items.push({ node, id: prefix + "more", or: prefix + "prev", page: node.page + 1, indent, label: "More " + label });
  }
  if (root.action === "tables") leaves(root, 27);
  else if (root.schemas) {
    if (!root.schemas.length) items.push({ note: "No tables or views", indent: 27 });
    for (const schema of root.schemas) {
      if (postgres) {
        items.push({ branch: schema, indent: 24 });
        if (!schema.open) continue;
      }
      const indent = postgres ? 41 : 24;
      for (const group of schema.groups) {
        items.push({ branch: group, indent });
        if (group.open) leaves(group, indent + 18);
      }
    }
    links(root, 27);
  }
  return items;
}
