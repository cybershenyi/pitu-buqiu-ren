from pathlib import Path
import base64,os,sys,json
from pack_ocr import resources
from local_font_build import local_only
from hashlib import sha256
root=Path(__file__).resolve().parent
here=root.parent/'desktop2'
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
def read(f):return (root/f).read_text(encoding='utf8')
def js(names):return '\n'.join(read(name+'.js') for name in names.split())
version=json.loads((here/'tauri.conf.json').read_text())['version']
s=read('page.html').replace('RELEASE_LABEL',version).replace('/*FONTS*/','').replace('/*STYLE*/',read('style.css')).replace('/*SCRIPT*/',js('app'))
s=s.replace('SAMPLE_DATA','[]').replace('FONT_DATA',read('faces.json')).replace('DEVICE_DATA',read('catalog.json')).replace('WEIGHT_DATA','{}')
controls=js('controls field-tools time-tools color-sample date-overlay compare-view didi-orders')
controls+='\nconst trainingSamples={},chatTrainingSamples={};\n'
controls+=js('training-camp psd-font-training bill-ocr wechat-chat redraw-motion avatar status-clock linked-orders payee ui-oppo ticket ai-provider ai-image crop-edit export19 projects proof-watermark ui-locale font-pack')
s=s.replace('/*ENGINE*/',js('engine')).replace('/*CONTROLS*/',controls)
s=s.replace('STARTUP_TRANSFER_RECORD','{}').replace('STARTUP_TRAINING_DATA','[]')
s=s.replace('STARTUP_CALL_DATA','').replace('STARTUP_TRANSFER_DATA','')
s=s.replace('/*PSD_LIBRARY*/',read('vendor/ag-psd-34.2.3.js').replace('</script','<\\/script'))
s=s.replace('EXPORT_COMPLETE_WAV','data:audio/wav;base64,'+base64.b64encode((root/'export-complete.wav').read_bytes()).decode())
assets='<script>window.__LITE__=true;</script>'+resources()+'<script id="oppoTTF" type="application/octet-stream"></script><script id="oppoLicense" type="text/plain"></script>'
assets+='<script>/*'+read('../zip-dep/package/LICENSE')+'*/'+read('../zip-dep/package/umd/index.js')+'</script>'
s=s.replace('<body>',assets+'<body>',1)
def change(before,after):
 global s
 assert s.count(before)==1,before[:64]
 s=s.replace(before,after)
change('<aside id="assets">','<aside id="assets"><div class="assetScroll">')
change('</button></aside>\n<section id="center">','</button></div><div id="deviceDock"></div></aside>\n<section id="center">')
change('<div class="fieldlist"><details open id="recommendedGroup"><summary>推荐编辑字段</summary><div id="fields"></div></details><details id="otherGroup"><summary>其他可编辑字段</summary><div id="otherFields"></div></details></div>', '')
change('<meta charset="utf-8">','<meta charset="utf-8"><script>'+(here/'editor/bridge.js').read_text(encoding='utf8')+'</script>')
change('</body>','<style>'+(here/'editor/details.css').read_text(encoding='utf8')+'</style><script>'+(here/'editor/details.js').read_text(encoding='utf8')+'</script><script>'+(here/'editor/mcp.js').read_text(encoding='utf8')+'</script><script>'+(here/'editor/mcp-test.js').read_text(encoding='utf8')+'</script><script>'+(here/'editor/qa.js').read_text(encoding='utf8')+'</script></body>')
change("if(!await restoreExitWorkspace())","if(window.pituMcp?.trainingOnly)return;\n  if(window.__PITU_QA__||!await restoreExitWorkspace())")
change("card.draggable=true;","card.draggable=!!window.desktopFiles?.dragQuickExport;")
change('d.mime=await sourceMime(file);let match;',"""d.mime=await sourceMime(file);let match;
    if(file.size<=33554432)try{d.lookup=await desktopFiles.inspect(await file.arrayBuffer());d.importHash=d.lookup.hash}catch(e){testEditor('inspect '+e.message)}
""")
change("if(crypto.subtle){const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());const hex=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');d.importHash=hex;", """if(d.importHash||crypto.subtle){const hex=d.importHash||Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');d.importHash=hex;""")
change('if(await applyTraining(d)){restoreRegions(d);return}',"""if(await applyTraining(d)){d.usedProfile=true;restoreRegions(d);return}""")
change("}catch{d.ocrFailed=true;restoreRegions(d)}","}catch(e){testEditor('recognize '+e.message+' '+e.stack);d.ocrFailed=true;restoreRegions(d)}")
change("$('#docname').textContent=doc().name;","""$('#docname').textContent=doc().name;
 const hit=doc().lookup;
 const label=doc().usedProfile?'训练库已命中':({review:'相似样本 · 待核对',ambiguous:'多个候选',unknown:'通用识别',exact:'已匹配'})[hit?.status];
 if(label){$('#docname').textContent+=' · '+label;$('#docname').title=label+(hit?.profile?' · '+hit.profile.app+' / '+hit.profile.system:'')+(hit?' · '+hit.ms.toFixed(1)+' ms':'')}""")
(out/'editor.html').write_text(local_only(s),encoding='utf8')
fixture=root/'public-sample'
profile=json.loads((fixture/'profile.json').read_text(encoding='utf8'))
digest=sha256((fixture/'synthetic.png').read_bytes()).hexdigest()
(out/'training.json').write_text(json.dumps(dict(format='glyphdesk-training-v1',profiles={digest:profile})),encoding='utf8')
(out/'ag-psd-LICENSE.txt').write_text(read('vendor/ag-psd-LICENSE.txt'),encoding='utf8')
