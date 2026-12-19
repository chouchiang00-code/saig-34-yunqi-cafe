import {readFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,dirname} from 'node:path'
import {createHash} from 'node:crypto'
const root=dirname(dirname(fileURLToPath(import.meta.url)))
const manifest=join(root,'SHA256SUMS.txt')
if(!existsSync(manifest)) throw Error('请在解压后的交付包中进行完整性校验。')
const lines=readFileSync(manifest,'utf8').trim().split(/\r?\n/)
for(const line of lines){
  const name=line.slice(66),expected=line.slice(0,64)
  if(!/^[a-f0-9]{64}  /.test(line)||name.includes('..')||name.includes(':')||name.startsWith('/')||name.includes('\\')) throw Error('校验表格式错误。')
  const digest=createHash('sha256').update(readFileSync(join(root,name))).digest('hex')
  if(digest!==expected)throw Error('文件与交付时不同：'+name)
}
console.log('已核对 '+lines.length+' 个文件，全部与 SHA-256 清单一致。')

