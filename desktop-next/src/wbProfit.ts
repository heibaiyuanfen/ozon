type Order = { id: string; raw: Record<string, unknown> };

export function wbReturnOrderIds<T extends Order>(orders: T[], returns: Order[]) {
  const references = new Map<string,string | null>();
  const put = (key:string, id:string) => {
    if (!references.has(key)) references.set(key,id);
    else if (references.get(key) !== id) references.set(key,null);
  };
  const keys = (raw: Order["raw"], fields: string[]) =>
    fields.map(field => String(raw[field] ?? "").trim()).filter(value => value && value !== "0");
  for (const order of orders) {
    for (const ref of keys(order.raw,["srid","rid"])) put("ref:"+ref,order.id);
    for (const id of keys(order.raw,["id","orderId"])) put("id:"+id,order.id);
  }
  const matched = new Set<string>();
  let unmatched = 0;
  for (const {raw} of returns) {
    if (raw._source !== "sales_return") continue;
    const refs = keys(raw,["srid","rid"]);
    const found = new Set(refs.filter(ref => references.has("ref:"+ref)).map(ref => references.get("ref:"+ref)));
    if (!found.size) {
      for (const id of keys(raw,["orderId"])) if (references.has("id:"+id)) found.add(references.get("id:"+id));
    }
    const [id] = found;
    if (found.size === 1 && id) matched.add(id);
    else unmatched++;
  }
  return {matched,unmatched};
}

export function wbDateBatches(from:string,to:string) {
  const result: {from:string;to:string}[] = [];
  const end = Date.parse(to);
  for (let start = Date.parse(from); start <= end; start += 30 * 86400000) {
    result.push({from:new Date(start).toISOString().slice(0,10),
      to:new Date(Math.min(end,start+29*86400000)).toISOString().slice(0,10)});
  }
  return result;
}

