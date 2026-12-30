// Release-only check. The daily source refresh and regular tests use the current boards.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFileSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import pkg from '../package.json' with {type:'json'}
import {exercise} from '../test/installed.js'

const root=dirname(import.meta.dirname)
const files=['LICENSE','README.md','package.json','data/boards.json','scripts/cli.js',
  'scripts/mcp.js','scripts/strict-json.js','scripts/tools.js','src/core.js','src/sources.js'].sort()
const name='job-radar-public-1.0.1.tgz'
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const source=file=>readFileSync(join(root,file))
const snapshot=source('data/boards.json')
const boards=JSON.parse(snapshot)
assert.deepEqual(pkg.offlineSnapshot,{date:'2026-12-30',boards:8,jobs:736,
  sha256:'e201e0021fb9de4da9457c24ff10675814a4725c51e5df4db5945b0498326ad8'})
assert.equal(sha(snapshot),pkg.offlineSnapshot.sha256,'Snapshot changed. Use the original v1.0.1 checkout.')
assert.equal(boards.length,8)
assert.equal(boards.flatMap(b=>b.jobs).length,736)
const readme=source('README.md').toString()
assert.ok(readme.includes(sha(snapshot)))
for(const b of boards)assert.ok(readme.includes(`| ${b.slug} | ${b.jobs.length} | ${b.checked} |`))

assert.equal(pkg.private,true)
assert.deepEqual(pkg.files.toSorted(),files)
assert.deepEqual(pkg.bin,{'job-radar':'scripts/cli.js','job-radar-mcp':'scripts/mcp.js'})
for(const key of ['dependencies','optionalDependencies','peerDependencies','bundledDependencies','bundleDependencies'])
  assert.equal(pkg[key],undefined)
for(const hook of ['preinstall','install','postinstall','prepare','preprepare','postprepare','prepublish','prepack','postpack'])
  assert.equal(pkg.scripts[hook],undefined)
const lock=JSON.parse(source('package-lock.json'))
assert.equal(lock.version,pkg.version)
assert.equal(lock.packages[''].version,pkg.version)
assert.deepEqual(lock.packages[''].bin,pkg.bin)

const temp=realpathSync(mkdtempSync(join(tmpdir(),'job-radar-')))
const env={PATH:dirname(process.execPath)+':'+process.env.PATH,HOME:temp,
  npm_config_offline:'true',npm_config_update_notifier:'false',npm_config_userconfig:'/dev/null'}
function npm(cwd,cache,...args){
  return execFileSync('npm',[...args,'--offline','--ignore-scripts','--no-audit','--no-fund','--cache',join(temp,cache)],
    {cwd,env,encoding:'utf8',timeout:30000})
}
function pack(cwd,dest){
  mkdirSync(dest)
  const [report]=JSON.parse(npm(cwd,'pack-cache','pack','--pack-destination',dest,'--json'))
  assert.equal(report.filename,name)
  assert.deepEqual(report.files.map(f=>f.path).sort(),files)
  assert.deepEqual(report.bundled,[])
  const path=join(dest,name)
  const entries=execFileSync('tar',['-tzf',path],{encoding:'utf8'}).trimEnd().split('\n')
  assert.deepEqual(entries.sort(),files.map(file=>'package/'+file))
  assert.deepEqual(execFileSync('tar',['-xOf',path,'package/data/boards.json']),snapshot)
  return readFileSync(path)
}

try{
  // Compare a direct pack with one from only the approved regular files.
  const stage=join(temp,'source'),install=join(temp,'private install'),cwd=join(temp,'unrelated')
  mkdirSync(cwd)
  for(const file of files){
    assert.ok(lstatSync(join(root,file)).isFile())
    mkdirSync(dirname(join(stage,file)),{recursive:true})
    copyFileSync(join(root,file),join(stage,file))
  }
  const archive=pack(root,install)
  assert.deepEqual(pack(stage,join(temp,'repeat')),archive)
  console.log('Two identical packs, 10 files, pinned 2026-12-30 snapshot verified.')
  mkdirSync(join(temp,'cold-cache'))
  npm(install,'cold-cache','install','--prefix','.','--no-save','--package-lock=false','./'+name)
  assert.deepEqual(readdirSync(join(install,'node_modules')).filter(f=>!f.startsWith('.')),[pkg.name])
  const dir=join(install,'node_modules',pkg.name)
  for(const file of files)assert.deepEqual(readFileSync(join(dir,file)),source(file),file)
  for(const [bin,file] of Object.entries(pkg.bin)){
    assert.equal(realpathSync(join(install,'node_modules/.bin',bin)),join(dir,file))
    assert.ok(lstatSync(join(dir,file)).mode & 0o111)
  }
  exercise({install,dir,cwd,env,boards})
  assert.deepEqual(source('data/boards.json'),snapshot)
  assert.deepEqual(readdirSync(cwd),[])
  const out=join(root,'artifacts')
  mkdirSync(out,{recursive:true})
  const checksum=sha(archive)+'  '+name+'\n'
  writeFileSync(join(out,name),archive)
  writeFileSync(join(out,name+'.sha256'),checksum)
  console.log('Verified '+archive.length+' bytes in artifacts/\n'+checksum)
}finally{
  rmSync(temp,{recursive:true,force:true})
}
