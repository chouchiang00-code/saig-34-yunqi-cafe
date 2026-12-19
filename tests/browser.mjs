import {createRequire} from 'node:module'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import os from 'node:os'
const require=createRequire(import.meta.url)
let playwright
for(const p of ['playwright','playwright-core',process.env.PLAYWRIGHT_DIR,join(os.homedir(),'.cache','codex-runtimes','codex-primary-runtime','dependencies','node','node_modules','playwright')].filter(Boolean)) {
  try {playwright=require(p);break}catch{}
}
if(!playwright) throw Error('Browser tests require Playwright. Set PLAYWRIGHT_DIR to your package directory.')
const exe=[process.env.BROWSER_PATH,playwright.chromium.executablePath(),'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(x=>x&&existsSync(x))
export const openBrowser=(extra={})=>playwright.chromium.launch({headless:true,executablePath:exe,...extra})
export const base=process.env.CAFE_URL||'http://127.0.0.1:8134'
export const delay=ms=>new Promise(r=>setTimeout(r,ms))
export async function openPage(browser,route='',width=1440,height=1000) {
  const page=await browser.newPage({viewport:{width,height},locale:'zh-CN',timezoneId:'Asia/Shanghai',reducedMotion:'reduce'})
  page.setDefaultTimeout(5000)
  page.on('pageerror',e=>console.error('pageerror',e))
  page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
  await page.goto(base+'/'+route)
  await page.waitForSelector('h1')
  return page
}

