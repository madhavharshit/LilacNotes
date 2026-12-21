const {app, BrowserWindow, ipcMain, dialog, shell, Menu} = require('electron')
const {join} = require('node:path')
const fs = require('node:fs')
const {Library} = require('./library.cjs')
const {Host, addresses} = require('./sync.cjs')
const QRCode = require('qrcode')

process.umask(0o077)
app.setName('EasyNotes')
if (!app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(launch)

async function launch() {
  const library = new Library(join(app.getPath('userData'),'library.db'))
  const win = new BrowserWindow({
    width:1110, height:755, minWidth:780, minHeight:540,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition:{x:18,y:19}, backgroundColor:'#fcfbf9',
    webPreferences:{preload:join(__dirname,'preload.cjs'), sandbox:true, contextIsolation:true, nodeIntegration:false}
  })
  app.on('second-instance',()=>{win.restore();win.show()})
  app.on('window-all-closed',()=>app.quit())
  win.webContents.on('will-navigate',event=>event.preventDefault())
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.session.setPermissionRequestHandler((_,__,cb)=>cb(false))
  const send = command => { if(!win.isDestroyed()) win.webContents.send('command',command) }
  const host = new Host(library, n => send(n ? 'received' : 'synced'))
  app.on('before-quit',()=>host.stop())
  let starting = false
  async function start(address) {
    if(starting || !addresses().includes(address)) throw Error('Select a local Wi-Fi address.')
    starting = true
    try { await host.start(address) } finally { starting = false }
  }
  const saved = library.get('address')
  if (saved && addresses().includes(saved)) {
    try { await start(saved) } catch { /* User can retry from Device sync. */ }
  }
  ipcMain.on('library',(event,action,note)=>{
    try {
      if(action==='list') event.returnValue=library.all()
      else if(action==='save') event.returnValue=library.save(note)
      else if(action==='add') event.returnValue=library.add({title:'',body:'',created:Date.now(),pinned:false})
      else event.returnValue=null
    } catch { event.returnValue=null }
  })
  ipcMain.handle('sync',async (_,action,address)=>{
    if(action==='enable') await start(address)
    if(action==='disable') host.stop(true)
    const code = host.pairing ? JSON.stringify(host.pairing) : ''
    return {addresses:addresses(),address:host.pairing?.address, configured:!!library.get('address'),
      last:Number(library.get('last')) || null, code,
      qr: code && action!=='status' ? await QRCode.toDataURL(code,{margin:2,width:264}) : null}
  })
  ipcMain.handle('import',async ()=>{
    const result = await dialog.showOpenDialog(win,{title:'Import notes',properties:['openFile','multiSelections'],
      filters:[{name:'Markdown, text or EasyNotes backup',extensions:['md','markdown','txt','zip']}]})
    if(result.canceled) return null
    return library.import(result.filePaths)
  })
  ipcMain.handle('export',async (_,id)=>{
    const note = library.all().find(n=>n.id===id)
    if(!note) return
    const name = (note.title || 'Untitled').replace(/[^\p{L}\p{N} _-]/gu,'_').slice(0,100)
    const target = await dialog.showSaveDialog(win,{defaultPath:name+'.md',filters:[{name:'Markdown',extensions:['md']}]})
    if(!target.canceled) fs.writeFileSync(target.filePath,note.body)
  })
  ipcMain.handle('link',async (_,href)=>{
    const url = new URL(href)
    if(['https:','http:'].includes(url.protocol)) await shell.openExternal(url.href)
  })
  const item = (label, accelerator, id) => ({label,accelerator,click:()=>send(id)})
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform==='darwin'?[{role:'appMenu'}]:[]),
    {label:'File',submenu:[item('New Note','CmdOrCtrl+N','newNote'),item('Import…','CmdOrCtrl+O','importNotes'),
      item('Export Markdown…','CmdOrCtrl+Shift+S','exportNote'),{type:'separator'},{role:'close'}]},
    {role:'editMenu'},
    {label:'View',submenu:[item('Search','CmdOrCtrl+F','search'),item('Toggle Preview','CmdOrCtrl+Shift+P','preview'),
      item('Device Sync','CmdOrCtrl+,','sync'),{type:'separator'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]},
    {role:'windowMenu'}
  ]))
  await win.loadFile(join(__dirname,'index.html'))
}
