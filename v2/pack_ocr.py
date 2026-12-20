from pathlib import Path
from base64 import b64encode
p=Path(__file__).parent
def resources():
    package=p.parent/'ocr/core/package'
    core=(package/'tesseract-core-lstm.wasm.js').read_bytes()
    worker=core+b'\n;'+(p/'ocr-worker.js').read_bytes()
    model=(p.parent/'ocr/vendor/chi_sim.traineddata').read_bytes()
    license=(package/'LICENSE').read_text(encoding='utf8')
    return ('<script type="application/octet-stream" id="ocrWorker">'+b64encode(worker).decode()+'</script>'
            '<script type="application/octet-stream" id="ocrModel">'+b64encode(model).decode()+'</script>'
            '<script type="text/plain" id="ocrLicense">Tesseract.js-core 6.0.0 and Tesseract tessdata_fast chi_sim, Apache-2.0.\n'+license+'</script>')
