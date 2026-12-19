import assert from 'node:assert/strict'
import test from 'node:test'
import {openDatabase} from '../core/database.mjs'
import {logCsv} from '../core/log-csv.mjs'
import seed from '../data/cafe34.json' with {type:'json'}

test('CSV 导出全部匹配记录，分页时新增日志不引起重复或遗漏',async t=>{
  const db=openDatabase({seed,memory:true})
  t.after(()=>db.close())
  t.mock.method(Date,'now',()=>Date.parse('2026-12-18T16:00:00Z'))
  const reject=()=>db.apply({type:'start',employee:'E04',version:1})
  for(let i=0;i<205;i++)assert(reject().error)
  db.apply({type:'train',employee:'E04',confirm:true,version:1})
  const params=new URLSearchParams('action=start&employee=E04&outcome=rejected&from=2026-12-19&to=2026-12-19')
  const source=logCsv(db,params)
  let data=''
  for await(const s of source){
    data+=s
    if(!data.includes('上岗'))reject()
  }
  const lines=data.trimEnd().split('\r\n')
  assert.match(lines[0],/^\uFEFF"记录编号","时间（北京时间）"/)
  assert.equal(lines.length,206)
  assert.deepEqual(lines.slice(1).map(x=>Number(x.split('"')[1])),Array.from({length:205},(_,i)=>206-i))
  assert(lines.slice(1).every(x=>x.includes('"2026-12-19 00:00:00","上岗","E04","","已拒绝"')))
  assert.equal(params.has('limit'),false)
  for(const query of ['from=2026-02-29','outcome=bad','action=unknownUserInput','limit=1','before=1']){
    assert.throws(()=>logCsv(db,new URLSearchParams(query)),RangeError)
  }
})

test('CSV 保留中文、逗号、引号和换行，并防止公式被当作指令',async()=>{
  const db={logs:()=>({items:[{id:1,at:0,action:'提醒',employee:null,shift:null,outcome:'ok',message:'  =1,"中文"\n下一行',version:1}],nextBefore:null})}
  let data=''
  for await(const segment of logCsv(db,new URLSearchParams()))data+=segment
  assert(data.includes(`"'  =1,""中文""\n下一行"`))
})
