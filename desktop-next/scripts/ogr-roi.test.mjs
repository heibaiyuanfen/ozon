import assert from 'node:assert/strict'
import test from 'node:test'
import {calculate, modes, sample} from '../src/ogrModel.ts'

function run(fields={}) {
  const r=calculate({sku:'sample',tax:modes[0],fields:{...sample,extraReturn:14.38,...fields}})
  assert.equal(r.error,null)
  return r
}
test('replace return budget once and keep separate costs',()=>{
 const calc=(manualReturns,fields={})=>calculate({sku:'x',tax:modes[0],manualReturns,fields:{...sample,...fields}})
 assert.equal(calc().returned,0)
 assert.equal(calc(true).current.before,77745)
 assert.equal(calc(false).current.before,80299)
 assert.equal(calc(true,{loss:0}).returned,-.44)
 assert.equal(calc(false,{extraReturn:1}).current.before,79999)
 assert.equal(calc(undefined,{handling:0}).current.before,77745)
})
test('seller advances purchase and domestic freight for sold and damaged units',()=>{
  const r=run()
  assert.equal(r.current.before,75985)
  assert.equal(r.current.income,3799.25)
  assert.equal(r.total,72185.75)
  assert.equal((r.invest*r.qty).toFixed(2),'27675.00')
  assert.equal((r.roi*100).toFixed(2),'260.83')
  assert.equal((run({incomeRate:0}).roi*100).toFixed(2),'274.56')
  assert.equal((run({local:1}).invest*r.qty).toFixed(2),'31775.00')
})
test('purchase addback includes destroyed units, invoice comparisons stay separate',()=>{
  const r=run({deductible:0,special:7})
  assert.equal(r.current.addBack,27675)
  assert.equal(r.current.income,5183)
  assert.equal(r.cases[1].income,3799.25)
  assert.equal(r.cases[2].before,74960)
  assert.equal(run({deductible:50}).current.addBack,13837.5)
  assert.equal(run().cases[1].profit,run().cases[2].profit)
})
test('loss, adjustments and small taxpayer threshold',()=>{
  assert.equal(run({buy:100}).current.income,0)
  assert.equal(run({adjustment:100,reduction:50}).current.income,3801.75)
  const q=quarter=>calculate({sku:'test',tax:modes[1],fields:{...sample,extraReturn:14.38,quarter,taxBase:50.5}})
  assert.equal(q(299999).current.income,3799.25)
  assert.equal(q(300000).current.income,3699.25)
})
test('no extra funding for cancellations or resellable returns',()=>{
  assert.equal(run({returned:40}).invest,6.75)
  assert.equal(run({loss:0}).invest,6.75)
})
test('settlement charges change profit only, zero advances have no ROI',()=>{
  const r=run({ads:15,freight:9,duty:8,pack:1,misc:2})
  assert.equal(r.invest,run().invest)
  assert.ok(r.total<run().total)
  assert.equal(run({buy:0,local:0}).roi,null)
})

