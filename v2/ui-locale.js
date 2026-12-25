// Translate interface labels only. Image text, filenames, and entered values keep their source language.
const uiStrings=new Map(`
界面快捷设置|Interface shortcuts
界面设置|Interface settings
界面缩放|UI scale
切换到浅色主题|Switch to light theme
切换到高级灰主题|Switch to graphite theme
切换到装逼黑主题|Switch to dark theme
主题|Theme
高级灰|Graphite
装逼黑|Dark
浅色|Light
画布辅助|Canvas guides
点阵|Dot grid
标尺|Rulers
配置 API|Configure API
快捷键|Keyboard shortcuts
项目主页|Projects
更新日志|Release notes
暂无更新记录。|No release notes yet.
知道了|Got it
返回工作台|Back to workspace
← 返回工作台|← Back to workspace
工作台|Workspace
字体库|Fonts
导入图片|Import images
选择图片|Choose images
导出全部|Export all
导出前设置|Export settings
快速导出 F12|Quick export F12
本地工作区|Local workspace
模型接口|Model settings
设备库|Device library
素材栏|Assets
重命名|Rename
清空|Clear
当前工作区|Current workspace
图片|Images
推荐编辑字段|Recommended fields
其他可编辑字段|Other editable fields
拖入更多截图|Drop more screenshots
画布|Canvas
编辑视图|Editing view
原图视图|Original view
从图片取字重命名|Rename from image text
撤销|Undo
重做|Redo
按住看原图|Hold to show original
双联|Split view
平移|Pan
选择|Select
框选|Select region
T 添加文字|T Add text
添加文字|Add text
AI 图像工具|AI image tools
AI 助手|AI Assistant
返回助手|Back to Assistant
工作区暂无图片|Workspace is empty
拖入、粘贴或选择图片开始编辑|Drop, paste, or choose images to start editing
字形对照|Glyph comparison
原图取样|Original sample
文字图层|Text layer
属性检查|Inspector
图像与设备|Image and device
复核|Review
分辨率|Resolution
推测机型|Likely device
全部重绘|Redraw all
框选正文|Select body text
＋ 框选正文|＋ Select body text
训练营|Training
训练库|Training library
导入训练库|Import training library
已导入训练库|Training library imported
已切换训练库|Training library switched
当前版本|Active version
当前使用内置训练库|Using built-in training library
切换到此版本|Use this version
保留最近导入的三个版本。重新导入原图即可应用当前版本。|Keeps the three most recently imported versions. Reimport a source image to use the active version.
原图文案 · 只读|Original text · Read only
原值叠合|Original overlay
实时编辑|Live edit
替换为|Replace with
复制|Copy
字体与颜色|Font and color
文字生成方式|Text rendering
重绘（默认）|Redraw (default)
抠图|Use source pixels
正文字体|Body font
数字字体|Number font
选择本地字体…|Choose local font…
字号 · px|Font size · px
微调粗细 · px|Stroke weight · px
字间距 · px|Letter spacing · px
抗锯齿|Antialiasing
平滑（默认）|Smooth (default)
浑厚|Strong
锐利|Sharp
无|None
文字颜色|Text color
整组对齐|Group alignment
文字对齐|Text alignment
左对齐|Align left
居中对齐|Center
右对齐|Align right
叠印与定位|Overlay and position
叠印不透明度|Overlay opacity
显示叠印|Show overlay
隐藏叠印|Hide overlay
红色|Red
绿色|Green
X 偏移 · px|X offset · px
Y 偏移 · px|Y offset · px
水平居中|Center horizontally
垂直居中|Center vertically
位置复位|Reset position
头像|Avatar
替换头像|Replace avatar
框选圆形头像|Select round avatar
重新框选|Select again
裁切头像|Crop avatar
还原头像|Restore avatar
完成裁切|Apply crop
取消裁切|Cancel crop
缩放|Zoom
图层|Layers
新建图层|New layer
背景|Background
关闭|Close
保存|Save
确定|OK
取消|Cancel
应用|Apply
清空素材|Clear assets
指令编辑|Edit by instruction
字体与区域（Beta）|Fonts and regions (Beta)
当前模型|Active model
你想怎么改？|What would you like to change?
输入编辑指令或粘贴截图分析需求|Enter an edit instruction or paste a screenshot
添加聊天截图|Add chat screenshot
语音输入|Voice input
取消录音|Cancel recording
提交|Submit
重新提交|Resubmit
执行指令|Run instruction
用 途|Purpose
用途|Purpose
服务商|Provider
生图与图像编辑|Image generation and editing
语音转文字|Speech to text
测试连接|Test connection
获取 API Key|Get API key
格式|Format
跟随原格式|Keep source format
单页|Single page
全览|Overview
当前页|Current page
裁切图片|Cropped image
整张图片|Full image
导出当前页|Export current page
导出成功|Exported
更改文件夹|Change folder
使用下载目录|Use Downloads
记住当前设置|Remember settings
导入截图|Import screenshots
将图片拖到这里|Drop images here
或点此选择多张图片|Or click to select multiple files
打开图片或 PSD…|Open image or PSD…
交易金额|Amount
常驻金额|Pinned amount
聊天消息|Chat message
聊天金额|Amount in chat
货币符号|Currency symbol
转账说明|Transfer description
转账对象|Transfer recipient
群聊成员|Group member
交易时间|Transaction time
交易单号|Transaction ID
商户单号|Merchant order ID
状态栏时间|Status bar time
商户名称|Merchant name
商户全称|Full merchant name
年份|Year
月与日|Month and day
时分秒|Time
完整日期|Full date
待标注|Unmarked
本机文字识别|On-device OCR
性别|Gender
`.trim().split('\n').map(line=>line.split('|')));
const uiLocaleKey='glyphdesk.locale';
let uiLanguage='zh-CN';
try{if(localStorage.getItem(uiLocaleKey)==='en')uiLanguage='en'}catch{}
const localeDocuments=new Map();
const localeNodes=new WeakMap();
const localeAttrs=new WeakMap();
const localeAttributes=['title','aria-label','placeholder'];
const userText='script,style,code,.paper,.file,.fileCard,.fieldbtn>span:last-child,#docname,#foot,#appBrand,#quickLanguage,.textMirror,.qAttachmentName,.exportFileName,.trainingFileName';

function interfaceEnglish(text){
 const label=text.trim();
 const translated=uiStrings.get(label)||
  (label.match(/^导出全部\s*(\d+)\s*页$/)?.[1]&&label.replace(/^导出全部\s*(\d+)\s*页$/,'Export all $1 pages'))||
  (label.match(/^已标注\s*(\d+)\s*项$/)?.[1]&&label.replace(/^已标注\s*(\d+)\s*项$/,'$1 marked'));
 return translated?text.replace(label,translated):text;
}

function localizeUi(root){
 const translateText=node=>{
  if(!node.parentElement||node.parentElement.closest(userText))return;
  const previous=localeNodes.get(node);
  const source=previous?.shown===node.data?previous.source:node.data;
  const shown=uiLanguage==='en'?interfaceEnglish(source):source;
  if(source!==shown||previous)localeNodes.set(node,{source,shown});
  if(shown!==node.data)node.data=shown;
 };
 if(root.nodeType===3){translateText(root);return}
 if(root.nodeType!==1)return;
 const translateAttrs=element=>{
  if(element.closest(userText))return;
  let state=localeAttrs.get(element);
  for(const name of localeAttributes){
   const text=element.getAttribute(name);
   if(!text)continue;
   const previous=state?.[name];
   const source=previous?.shown===text?previous.source:text;
   const shown=uiLanguage==='en'?interfaceEnglish(source):source;
   if(source!==shown||previous){
    if(!state)localeAttrs.set(element,state={});
    state[name]={source,shown};
   }
   if(shown!==text)element.setAttribute(name,shown);
  }
 };
 translateAttrs(root);
 for(const node of root.querySelectorAll('[title],[aria-label],[placeholder]'))translateAttrs(node);
 const text=root.ownerDocument.createTreeWalker(root,4);
 for(let node=text.nextNode();node;node=text.nextNode())translateText(node);
}

function addLocaleDocument(page){
 if(localeDocuments.has(page))return;
 const observer=new MutationObserver(records=>{
  if(!page.defaultView||page.defaultView.closed){observer.disconnect();localeDocuments.delete(page);return}
  for(const record of records){
   if(record.type==='childList')record.addedNodes.forEach(localizeUi);
   else localizeUi(record.target);
  }
 });
 localeDocuments.set(page,observer);
 observer.observe(page.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:localeAttributes});
 page.documentElement.lang=uiLanguage;
 localizeUi(page.body);
}

function updateUiLanguage(){
 for(const [page,observer] of localeDocuments){
  if(!page.defaultView||page.defaultView.closed){observer.disconnect();localeDocuments.delete(page);continue}
  page.documentElement.lang=uiLanguage;
  if(page!==document)page.title=uiLanguage==='en'?'AI Assistant':'AI 助手';
  localizeUi(page.body);
 }
 const button=$('#quickLanguage');
 button.textContent=uiLanguage==='en'?'🇺🇸 EN':'🇨🇳 简中';
 button.title=button.ariaLabel=uiLanguage==='en'?'Switch to 简体中文':'切换到 English';
}
addLocaleDocument(document);
updateUiLanguage();
$('#quickLanguage').onclick=()=>{
 uiLanguage=uiLanguage==='en'?'zh-CN':'en';
 try{localStorage.setItem(uiLocaleKey,uiLanguage)}catch{}
 updateUiLanguage();
};
