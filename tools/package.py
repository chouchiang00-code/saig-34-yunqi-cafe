"""Build a standalone archive with a file digest manifest. Python 3 standard library only."""
from pathlib import Path
import sys
import hashlib
import zipfile
import re
import json

ROOT = Path(__file__).resolve().parents[1]
TARGET = (ROOT / (sys.argv[1] if len(sys.argv) > 1 else "SAIG34-Voice-3.2.0.zip")).resolve()
if ROOT not in TARGET.parents or TARGET.suffix != ".zip":
    raise SystemExit("Use a new ZIP file under the project directory.")
if TARGET.exists():
    raise SystemExit("The archive already exists. Choose a new versioned filename.")
files = [
    ROOT / name for name in (
        '00 双击打开.exe', '先看这里.txt', '依赖清单.md', 'README.md', '五分钟演示.md', '验收记录.md', '现场复核单.md', '启动工作台.cmd',
        'package.json', 'server.mjs', 'output/pdf/34_一页说明.pdf',
    )
]
rules = {
    "data": {".json"},
    "tools": {".ps1", ".py", ".mjs", ".cs"},
    "core": {".mjs"},
    "web": {".mjs", ".css", ".html", ".svg"},
    "tests": {".mjs", ".ps1"},
    "验收证据": {".txt", ".json", ".csv", ".md"},
}
files.extend(
    ROOT / "截图" / name for name in (
        '01_编辑可用时段.png', '02_全员校验与缺岗.png', '03_培训打卡记录.png',
        '04_大字与语音入口.png', '05_工时结算核对.png',
        '06_深色周班表.png', '07_操作日志.png',
    )
)
for directory, suffixes in rules.items():
    for item in sorted((ROOT / directory).iterdir()):
        if item.is_file() and item.suffix in suffixes and not item.name.startswith("."):
            files.append(item)
speech_files=("model.int8.onnx","tokens.txt","onnxruntime.dll","onnxruntime_providers_shared.dll","sherpa-onnx-c-api.dll","sherpa-onnx.node","LICENSE-Apache-2.0.txt","LICENSE-Sherpa-ONNX.txt","LICENSE-ONNX-Runtime.txt","NOTICE-ONNX-Runtime.txt")
files.extend(ROOT / "speech" / name for name in speech_files)
assert hashlib.sha256((ROOT/"speech/model.int8.onnx").read_bytes()).hexdigest()=="3ef6c19369b912f7caf3cef8e545c5ccd1a33d9d7ec792a46668dc41c4b229ec"
assert len([p for p in files if p.suffix=='.png']) == 7, "Expected seven application screenshots."
assert not any(p.is_symlink() or ROOT not in p.resolve().parents for p in files)
assert json.loads((ROOT/'data/cafe34.json').read_text(encoding='utf8'))['synthetic'] is True
for file in files:
    assert file.exists() and file.stat().st_size>0, file
    if file.suffix not in {'.pdf','.png','.exe','.dll','.node','.onnx'}:
        text=file.read_text(encoding="utf-8-sig")
        if re.search(r'(?i)(?:api[_-]?key|password|secret)\s*[:=]\s*["\x27]?[a-z0-9+/_-]{16,}', text):
            raise ValueError("Possible credential: "+str(file))
        if re.search(r'(?i)[a-z]:[\\/]+users[\\/]+',text):
            raise ValueError("Possible personal path: "+str(file))
TARGET.parent.mkdir(parents=True,exist_ok=True)
sums=[]
with zipfile.ZipFile(TARGET,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=8) as z:
    for file in files:
        name = file.relative_to(ROOT).as_posix()
        payload=file.read_bytes()
        sums.append(hashlib.sha256(payload).hexdigest()+"  "+name)
        z.writestr(name,payload)
    manifest='\n'.join(sums)+'\n'
    z.writestr('SHA256SUMS.txt', manifest)
    (ROOT/'SHA256SUMS.txt').write_bytes(manifest.encode('utf8'))
with zipfile.ZipFile(TARGET,'r') as z:
    assert z.testzip() is None
    print('Entries:',len(z.namelist()))
print('SHA256:',hashlib.sha256(TARGET.read_bytes()).hexdigest())
print('Bytes:',TARGET.stat().st_size)
print('Archive:',TARGET.name)
