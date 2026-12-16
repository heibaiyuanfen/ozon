import test from 'node:test'
import assert from 'node:assert/strict'
import {item,calc,quantities,ticket} from '../src/ogrBatch.ts'
const a={...item(),sku:'one',price:'90',buy:'18.2',length:'30.4',width:'28.5',height:'5.6',kg:'.322',cl:'64',cw:'47',ch:'48',units:'60',boxes:'17'}
const b={...a,ticket:'B',boxes:'1'}
test('each ticket pays a single fee regardless of other tickets',()=>{
 const rows=[a,{...a,sku:'two',ticket:' a ',boxes:'3'},b]
 const q=quantities(rows)
 assert.equal(q.get('A'),1200)
 assert.equal(q.get('B'),60)
 for(const k of ['A','B']){
 const fee=k==='A'?1600:1750
 const paid=rows.filter(r=>ticket(r)===k).map(r=>calc(r,q,String(fee),null)).reduce((n,x)=>n+x.qty*x.clearance,0)
 assert.ok(Math.abs(paid-fee)<1e-9)
 }
 assert.equal(calc(a,quantities([a,{...a,boxes:''}]),'1600',null),null)
})
test('same price and quantity, distinct costs',()=>{
 const q=quantities([a])
 const x=calc(a,q,'1600',70)
 assert.equal(x.local,null)
 const y=calc({...a,localFee:'20',head:'4'},q,'1600',70)
 assert.equal(y.ogr.total,x.ogr.total)
 assert.equal(y.local.profit,90-18-4-5-9-18.2)
 assert.equal(y.local.margin,y.local.profit/90)
 assert.equal(y.rub,1260)
 assert.equal(y.qty,1020)
})
