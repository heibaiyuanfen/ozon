export const wbCostFields = [
  ["purchase","单件商品成本","CNY"], ["firstMile","单件头程运费","CNY"],
  ["length","长","cm"], ["width","宽","cm"], ["height","高","cm"], ["weight","重量","kg"],
] as const;
export type WbProductCost = Partial<Record<typeof wbCostFields[number][0], string>>;
export type WbWarehouseCost = { kind: "domestic" | "overseas"; handling: string };

export function readWbData<T>(key: string): Record<string,T> {
  try { return JSON.parse(localStorage.getItem(key) ?? "{}") ?? {}; } catch { return {}; }
}
export const wbProductCostKey = (shop: string) => `wb-product-cost-v1:${shop}`;
export const wbWarehouseCostKey = (shop: string) => `wb-warehouse-cost-v1:${shop}`;

type DirectFees = Partial<Record<"domestic"|"international"|"customs",string>>;
function fee(value:unknown) {
  if(value==null || String(value).trim()==="") return null;
  const amount=Number(value);
  return Number.isFinite(amount) && amount>=0 ? amount : null;
}
export function estimateWbShipping(rule:WbWarehouseCost|undefined, product:WbProductCost|undefined, direct:DirectFees|undefined) {
  const result={first:0 as number|null,handling:0 as number|null,last:0 as number|null,direct:0 as number|null};
  if(!rule) return {...result,first:null,handling:null,last:null,direct:null};
  if(rule.kind==="domestic"){
    const parts=[fee(direct?.domestic),fee(direct?.international),fee(direct?.customs)];
    result.direct=parts.every(v=>v!==null)?parts.reduce<number>((a,b)=>a+(b??0),0):null;
  } else {
    result.first=fee(product?.firstMile);
    result.handling=fee(rule.handling);
    const dimensions=[fee(product?.length),fee(product?.width),fee(product?.height)];
    result.last=dimensions.every(v=>v!==null && v>0)
      ? Math.round(((dimensions.reduce<number>((a,b)=>a*Math.round(b!),1)/1000-1)*2+8)*100)/100 : null;
  }
  return result;
}
