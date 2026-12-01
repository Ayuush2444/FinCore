import { execFileSync } from 'node:child_process'
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const mode=process.argv[2]
const passphrase=process.env.FINCORE_BACKUP_PASSPHRASE
if (!passphrase || passphrase.length<16) throw new Error('Set FINCORE_BACKUP_PASSPHRASE to at least 16 characters.')
const directory='evidence/backups'
mkdirSync(directory,{recursive:true})
function docker(args,input) {
  return execFileSync('docker',['compose','exec','-T','postgres',...args],{input,maxBuffer:128*1024*1024})
}
const magic=Buffer.from('FCB1')
if (mode==='backup') {
  const dump=docker(['pg_dump','-U','fincore','-d','fincore','--no-owner','--no-privileges','-Fc'])
  const salt=randomBytes(16)
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',scryptSync(passphrase,salt,32),iv)
  const encrypted=Buffer.concat([cipher.update(dump),cipher.final()])
  const path=join(directory,new Date().toISOString().replaceAll(':','-')+'.enc')
  writeFileSync(path,Buffer.concat([magic,salt,iv,cipher.getAuthTag(),encrypted]),{flag:'wx'})
  console.log(path)
} else if (mode==='verify') {
  const packed=readFileSync(process.argv[3])
  if (!packed.subarray(0,4).equals(magic) || packed.length<49) throw new Error('Invalid backup format')
  const decipher=createDecipheriv('aes-256-gcm',scryptSync(passphrase,packed.subarray(4,20),32),packed.subarray(20,32))
  decipher.setAuthTag(packed.subarray(32,48))
  const dump=Buffer.concat([decipher.update(packed.subarray(48)),decipher.final()])
  const restoreDb='restore_'+randomBytes(8).toString('hex')
  docker(['createdb','-U','fincore',restoreDb])
  try {
    docker(['pg_restore','-U','fincore','-d',restoreDb,'--exit-on-error','--single-transaction'],dump)
    const count=docker(['psql','-At','-v','ON_ERROR_STOP=1','-U','fincore','-d',restoreDb,
      '-c',"SELECT count(*) FROM (SELECT j.id FROM ledger_transactions j LEFT JOIN ledger_entries e ON e.journal_id=j.id GROUP BY j.id HAVING count(e.wallet_id)<>2 OR sum(CASE e.side WHEN 'credit' THEN e.amount ELSE -e.amount END)<>0) invalid"]).toString().trim()
    if (count!=='0') throw new Error('Restored journals failed integrity validation')
    console.log('Backup authenticated, restored to an isolated database, and passed the journal balance check.')
  } finally { docker(['dropdb','-U','fincore',restoreDb]) }
} else throw new Error('Usage: node scripts/recovery.mjs backup | verify <encrypted-file>')

