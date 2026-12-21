const api = window.notesAPI
const $ = id => document.getElementById(id)
const article = document.querySelector('article')
const markdown = window.markdownit({html:false,breaks:true})
markdown.renderer.rules.image = (tokens,i) => '[Image: '+markdown.utils.escapeHtml(tokens[i].content)+']'
lucide.createIcons()
if(api.mac) document.body.classList.add('mac')
else document.querySelector('kbd').textContent='Ctrl N'

let notes = api.list() || []
let current = null, filter='all', reading=false, dirty=false, alphabetical=false
let timer, notice
const brief = ms => new Date(ms).toLocaleDateString(undefined,{month:'short',day:'numeric'})
function toast(message) {
  $('toast').textContent=message
  $('toast').hidden=false
  clearTimeout(notice)
  notice=setTimeout(()=>$('toast').hidden=true,3500)
}
function matches(n,f) {
  return f==='trash' ? n.deleted : !n.deleted && (f==='all'||n.pinned)
}
function results() {
  const q = $('search').value.trim().toLowerCase()
  return notes.filter(n=>matches(n,filter) && (n.title+' '+n.body).toLowerCase().includes(q))
    .sort((a,b)=>Number(b.pinned)-Number(a.pinned) || (alphabetical ? a.title.localeCompare(b.title) : b.modified-a.modified))
}
function sidebar() {
  for(const button of document.querySelectorAll('nav button')) {
    button.classList.toggle('active',button.dataset.filter===filter)
    button.querySelector('span').textContent=notes.filter(n=>matches(n,button.dataset.filter)).length
  }
  $('sectionName').textContent=$('search').value?'Results':alphabetical?'By title':'Recent'
  const list=$('list')
  list.replaceChildren()
  for(const n of results()) {
    const card=document.createElement('button')
    card.className='card'+(current?.id===n.id?' selected':'')
    if(n.pinned) card.append($('pin').querySelector('svg').cloneNode(true))
    const name=document.createElement('strong'), description=document.createElement('span')
    name.textContent=n.title || 'Untitled'
    description.textContent=brief(n.modified)+'   ·   '+(n.body.trim().slice(0,140).replace(/\s+/g,' ') || 'Empty note')
    card.append(name,description)
    const id=n.id
    card.onclick=()=>{if(flush())show(notes.find(item=>item.id===id))}
    list.append(card)
  }
  if(!list.childElementCount) {
    const p=document.createElement('p')
    p.textContent=$('search').value?'No matches':filter==='trash'?'Trash is empty':filter==='pinned'?'No pinned notes':'No notes yet'
    list.append(p)
  }
}
function details() {
  $('date').textContent='Edited '+new Date(current.modified).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
  const words=current.body.match(/\S+/g)?.length||0
  $('words').textContent=words+' word'+(words===1?'':'s')
  $('pin').classList.toggle('active',current.pinned)
  $('pin').title=current.pinned?'Unpin note':'Pin note'
}
function mode(preview) {
  reading=preview
  $('format').hidden=$('body').hidden=reading
  article.hidden=!reading
  $('title').readOnly=reading
  $('write').classList.toggle('active',!reading)
  $('preview').classList.toggle('active',reading)
  if(reading) {
    article.innerHTML=markdown.render(current.body)
    for (const item of article.querySelectorAll('li')) {
      const first = item.firstChild
      if(first?.nodeType===Node.TEXT_NODE && /^\[[ xX]\] /.test(first.textContent)) {
        const box=document.createElement('input')
        box.type='checkbox'
        box.disabled=true
        box.checked=first.textContent[1]!==' '
        first.textContent=first.textContent.slice(4)
        item.prepend(box)
        item.classList.add('task')
      }
    }
    article.scrollTop=0
  }
}
function show(n,preview=false) {
  current=n?{...n}:null
  sidebar()
  $('editor').hidden=$('tools').hidden=!current
  $('empty').hidden=!!current
  $('saveStatus').textContent=current?'Saved locally':''
  if(!current) {
    const first=!notes.length
    $('empty').querySelector('h1').textContent=first?'Your first note':filter==='trash'?'Trash is empty':filter==='pinned'?'No pinned notes':'No notes here'
    $('empty').querySelector('p').textContent=first?'Capture an idea or bring your notes over from Android.':filter==='trash'?'Deleted notes can be restored here.':filter==='pinned'?'Pin a note to keep it close at hand.':'Start a note or restore one from Trash.'
    return
  }
  $('title').value=n.title
  $('body').value=n.body
  $('body').scrollTop=0
  $('pin').hidden=$('trash').hidden=document.querySelector('.tabs').hidden=n.deleted
  $('restore').hidden=!n.deleted
  details()
  mode(preview||n.deleted)
}
function flush() {
  clearTimeout(timer)
  if(!dirty) return true
  const saved=api.save(current)
  if(!saved) {
    $('saveStatus').textContent='Save failed'
    toast('Could not save. Copy your text before closing.')
    return false
  }
  if(current.id!==saved.id) {
    toast('Concurrent edit saved as a conflict copy.')
    $('title').value=saved.title
  }
  dirty=false
  current=saved
  notes=api.list()
  $('saveStatus').textContent='Saved locally'
  details()
  sidebar()
  return true
}
function edit() {
  dirty=true
  current.title=$('title').value
  current.body=$('body').value
  $('saveStatus').textContent='Saving…'
  clearTimeout(timer)
  timer=setTimeout(flush,250)
}
$('title').oninput=$('body').oninput=edit
$('title').onkeydown=e=>{if(e.key==='Enter')$('body').focus()}
window.addEventListener('beforeunload',e=>{if(!flush())e.returnValue=false})
window.addEventListener('blur',flush)
$('write').onclick=()=>{mode(false);$('body').focus()}
$('preview').onclick=()=>{if(flush())mode(true)}
article.onclick=e=>{
  const a=e.target.closest('a')
  if(a) {e.preventDefault();api.link(a.href)}
}
function reset() {
  filter='all'
  $('search').value=''
  $('list').scrollTop=0
}
$('start').onclick=$('newNote').onclick=()=>{
  if(!flush())return
  const n=api.add()
  if(!n)return toast('Unable to create a note.')
  reset()
  notes=api.list()
  show(n)
  $('title').focus()
}
$('pin').onclick=()=>{
  current.pinned=!current.pinned
  dirty=true
  if(flush() && filter==='pinned' && !current.pinned)show(results()[0])
}
$('restore').onclick=$('trash').onclick=()=>{
  if(!flush())return
  current.deleted=!current.deleted
  dirty=true
  if(!flush())return
  if(current.deleted){toast('Moved to Trash');show(results()[0])}
  else {reset();show(current)}
}
$('exportNote').onclick=async()=>{
  if(current && flush())try {await api.exportFile(current.id)}catch{toast('Export failed. Check file permissions.')}
}
$('importEmpty').onclick=$('importNotes').onclick=async()=>{
  if(!flush())return
  try {
    const count=await api.importFiles()
    if(count===null)return
    reset()
    notes=api.list()
    show(results()[0])
    toast(count+' notes imported. Vault notes and duplicates are skipped.')
  }catch{toast('Use Markdown, text, or an unpassworded EasyNotes v4 ZIP up to 32 MB.')}
}
for(const button of document.querySelectorAll('nav button'))button.onclick=()=>{
  if(!flush())return
  filter=button.dataset.filter
  $('search').value=''
  show(results()[0])
}
$('sort').onclick=()=>{alphabetical=!alphabetical;sidebar()}
$('search').oninput=sidebar
$('search').onkeydown=e=>{
  if(e.key==='Enter' && results().length && flush())show(results()[0])
  if(e.key==='Escape'){$('search').value='';sidebar()}
}
$('toggle').onclick=()=>document.body.classList.toggle('collapsed')
function format(button) {
  const area=$('body')
  const wrap=button.dataset.wrap || ''
  const prefix=button.dataset.prefix || ''
  const start=prefix?area.value.lastIndexOf('\n',area.selectionStart-1)+1:area.selectionStart
  const text=area.value.slice(start,area.selectionEnd)
  area.focus()
  area.setSelectionRange(start,area.selectionEnd)
  document.execCommand('insertText',false,prefix ? prefix+text.split('\n').join('\n'+prefix) : wrap+text+wrap)
  if(wrap)area.setSelectionRange(start+wrap.length,start+wrap.length+text.length)
  edit()
}
for(const button of document.querySelectorAll('#format button'))button.onclick=()=>format(button)
$('body').onkeydown=e=>{
  if(!(e.metaKey||e.ctrlKey))return
  const index={b:1,i:2}[e.key.toLowerCase()]
  if(index){e.preventDefault();format(document.querySelectorAll('#format button')[index])}
}

const dialog=document.querySelector('dialog')
let pairing=''
async function status(action='status') {
  const state=await api.sync(action,$('address').value)
  $('state').textContent=state.address ? (state.last?'Synced '+new Date(state.last).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'Waiting for device') : state.configured?'Reconnect Wi-Fi':'Set up sync'
  if(action==='status')return
  pairing=state.code
  $('address').replaceChildren(...state.addresses.map(ip=>new Option(ip,ip)))
  if(state.address && !state.addresses.includes(state.address)){
    $('address').add(new Option(state.address+' (offline)',state.address))
  }
  if(state.address)$('address').value=state.address
  $('pair').hidden=!pairing
  $('enable').hidden=!!pairing
  $('disable').hidden=!state.configured
  $('enable').disabled=!state.addresses.length
  $('syncInfo').textContent=!state.addresses.length?'Join a private Wi-Fi network to enable sync.':pairing?'':'Enable sync only on a trusted network.'
  if(state.qr)$('qr').src=state.qr
}
$('address').onchange=()=>{
  $('pair').hidden=true
  $('enable').hidden=false
}
$('pairEmpty').onclick=$('sync').onclick=async()=>{await status('show');dialog.showModal()}
$('close').onclick=()=>dialog.close()
dialog.onclose=()=>{pairing='';$('qr').removeAttribute('src')}
$('copy').onclick=async()=>{await navigator.clipboard.writeText(pairing);$('syncInfo').textContent='Private pairing code copied.'}
$('enable').onclick=async()=>{
  $('enable').disabled=true
  try{await status('enable')}catch{$('syncInfo').textContent='Could not listen on this address. Check Wi-Fi and port 47321.'}
  finally{$('enable').disabled=false}
}
$('disable').onclick=()=>status('disable')
api.command(id=>{
  if(id==='received'||id==='synced'){
    status()
    if(id==='synced'||!flush())return
    notes=api.list()
    const next=notes.find(n=>n.id===current?.id && matches(n,filter))
    if(!next || next.rev!==current?.rev)show(next||results()[0],reading)
    else sidebar()
    return
  }
  if(dialog.open)return
  if(id==='search'){document.body.classList.remove('collapsed');$('search').focus();return}
  if(id==='preview'){if(current&&!current.deleted)mode(!reading);return}
  if(!$(id).hidden)$(id).click()
})
show(results()[0])
status()
