"""Rebuild read-only Mandarin output assets. Python 3 + lameenc 1.9 + Windows Huihui.
The generated section is packaged in voice.mjs to also support the running 3.0 server.
No TTS library or Python package is needed by the end user.
"""
from pathlib import Path
import base64, json, subprocess, sys, array
root=Path(__file__).resolve().parents[1]
mark='// -- Generated offline feedback / tools/build-feedback.py --'
target=root/'web/voice.mjs'
source=(root/'tools/feedback.mjs').read_text('utf8')
player=(root/'tools/playback.mjs').read_text('utf8') if (root/'tools/playback.mjs').exists() else ''
player+='\n'+(root/'tools/feedback-controls.mjs').read_text('utf8')
existing=target.read_text('utf8').split(mark)[0].rstrip()+'\n\n'
cache=Path(sys.argv[1]) if len(sys.argv)>1 else None
vocab=subprocess.check_output(['node','--input-type=module','-e',"import {feedbackVocabulary} from './tools/feedback.mjs';console.log(JSON.stringify(feedbackVocabulary()))"],cwd=root)
words=json.loads(vocab.decode('utf-8'))
if cache and cache.exists() and json.loads(cache.read_text('utf8'))['vocab']==words:
 assets=json.loads(cache.read_text('utf8'))['audio']
else:
 import lameenc
 audio=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-File',str(root/'tools/feedback-sounds.ps1')],cwd=root,input=base64.b64encode(vocab),capture_output=True,creationflags=subprocess.CREATE_NO_WINDOW)
 if audio.returncode:raise SystemExit(audio.stderr.decode('utf8','ignore')[:1000])
 assets={}
 for row in audio.stdout.decode('utf-8-sig').strip().splitlines():
  key,raw=row.split(' ',1)
  values=array.array('h',base64.b64decode(raw))
  first=next(i for i,v in enumerate(values) if abs(v)>50)
  last=len(values)-next(i for i,v in enumerate(reversed(values)) if abs(v)>50)
  trimmed=values[max(0,first-480):last+800]
  assert len(trimmed)>1100,key
  enc=lameenc.Encoder()
  enc.set_bit_rate(40)
  enc.set_in_sample_rate(16000)
  enc.set_channels(1)
  enc.set_quality(2)
  data=enc.encode(trimmed.tobytes())+enc.flush()
  assets[key]=base64.b64encode(data).decode('ascii')
 if cache:cache.write_text(json.dumps(dict(vocab=words,audio=assets),ensure_ascii=False),encoding='utf8')
assert set(assets)==set(words)
body=json.dumps(assets,indent=1,ensure_ascii=False)
target.write_text(existing+mark+'\n'+source+'\n'+player+'\nconst spokenUnits='+body+'\n',encoding='utf8')
print('Embedded words:',len(assets),'module bytes:',target.stat().st_size)

