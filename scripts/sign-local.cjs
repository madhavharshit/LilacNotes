const {execFileSync} = require('node:child_process')
if (process.platform === 'darwin') {
  const bundle = 'dist/EasyNotes-darwin-'+process.arch+'/EasyNotes.app'
  execFileSync('codesign',['--force','--deep','--sign','-',bundle],{stdio:'inherit'})
  execFileSync('codesign',['--verify','--deep','--strict',bundle],{stdio:'inherit'})
}
