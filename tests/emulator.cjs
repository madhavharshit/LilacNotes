// Usage: node tests/emulator.cjs emulator-5586  (fresh test emulator only)
const { Library } = require('../desktop/library.cjs')
const { Host } = require('../desktop/sync.cjs')
const { promisify } = require('node:util')
const exec = promisify(require('node:child_process').execFile)
const assert = require('node:assert/strict')
const serial = process.argv[2]
assert.match(serial, /^emulator-\d+$/)
async function adb(...args) {
  const {stdout} = await exec('adb',['-s',serial,...args])
  return stdout
}
async function test() {
  const db = new Library(':memory:')
  db.add({title:'Desktop',body:'test',created:Date.now(),pinned:false})
  const host = new Host(db)
  try {
    const pairing = await host.start('127.0.0.1',0)
    const config = Buffer.from(JSON.stringify({...pairing,address:'10.0.2.2'})).toString('base64')
    for (const path of ['fdroid/debug/app-fdroid-debug','androidTest/fdroid/debug/app-fdroid-debug-androidTest']) {
      await adb('install','-r','android/app/build/outputs/apk/'+path+'.apk')
    }
    const result = await adb('shell','am','instrument','-w','-e','pairing',config,
      'me.sawaransh.easynotes.sync.debug.test/androidx.test.runner.AndroidJUnitRunner')
    console.log(result)
    assert.match(result,/OK \(1 test\)/)
    assert.equal(db.all().length,2)
    assert.ok(db.all().find(x=>x.title==='Desktop').deleted)
    assert.ok(db.all().find(x=>x.title==='Android').pinned)
  } finally { host.stop() }
}
test().catch(e=>{console.error(e.message);process.exitCode=1})
