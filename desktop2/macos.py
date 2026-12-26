from pathlib import Path
import json,plistlib,subprocess,os,sys,shutil
here=Path(__file__).resolve().parent
bundle=Path(sys.argv[1]).resolve()/'P图不求人.app/Contents'
res=bundle/'Resources'
subprocess.run([sys.executable,here.parent/'v2/build.py',res],check=True)
subprocess.run(['cargo','build','--release','--locked'],cwd=here,check=True)
exe=bundle/'MacOS/Pitu'
exe.parent.mkdir(exist_ok=True,parents=True)
shutil.copy2(Path(os.environ.get('CARGO_TARGET_DIR',here/'target'))/'release/pitu-lab',exe)
shutil.copy2(here/'icons/app.icns',res/'app.icns')
version=json.loads((here/'tauri.conf.json').read_text())['version']
info=dict(CFBundleExecutable='Pitu',CFBundleIconFile='app.icns',CFBundleIdentifier='com.cybershenyi.pitu2',CFBundleName='P图不求人',CFBundleDisplayName='P图不求人',CFBundlePackageType='APPL',CFBundleShortVersionString=version,CFBundleVersion='20038',NSHighResolutionCapable=True,LSMinimumSystemVersion='14.0')
(bundle/'Info.plist').write_bytes(plistlib.dumps(info))
if os.getenv('PITU_SIGN_IDENTITY'):subprocess.run(['codesign','--force','--sign',os.environ['PITU_SIGN_IDENTITY'],'--options','runtime','--timestamp',bundle.parent],check=True)
