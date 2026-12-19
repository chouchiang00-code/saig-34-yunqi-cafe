import {openBrowser} from './browser.mjs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {mkdirSync} from 'node:fs'
const browser=await openBrowser()
try{
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:980,height:1280}})
  await p.goto(pathToFileURL(resolve('web/guide.html')).href)
  await p.emulateMedia({media:'print'})
  await p.evaluate(()=>document.fonts.ready)
  const bounds=await p.evaluate(()=>({height:document.querySelector('main').offsetHeight,image:document.images[0].complete&&document.images[0].naturalWidth>0}))
  console.log(bounds)
  if(!bounds.image)throw Error('Missing illustration')
  mkdirSync('output/pdf',{recursive:true})
  await p.pdf({path:'output/pdf/34_一页说明.pdf',format:'A4',printBackground:true,preferCSSPageSize:true,displayHeaderFooter:false,tagged:true})
}finally{await browser.close()}
