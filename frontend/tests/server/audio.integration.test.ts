import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import postgres from 'postgres'
import { migrate } from '../../scripts/migrate.mjs'
import { getDb, closeDb } from '../../server/utils/db'
import { getStorage } from '../../server/services/storage'
import { assetIsUsed, deleteAsset, lockOwner } from '../../server/services/media'
import { persistGeneratedMedia } from '../../server/services/generated-media'
import { getWallet } from '../../server/services/billing'
import { createAudioFix, getTakeAudio, selectTakeAudio, cancelQueuedAudio } from '../../server/services/audio/service'
import { runAudioWorkerOnce } from '../../server/services/audio/worker'
import { uploadCharacterVoice, removeCharacterVoice, getCharacterVoice, pinCharacterVoices } from '../../server/services/audio/voices'
import { ProviderFailure, type GenerationManifest } from '../../server/services/generation/provider'
import { quoteAudio } from '../../server/services/audio/provider'
import { runMediaTool, withMediaFiles } from '../../server/services/audio/ffmpeg'
const databaseUrl = process.env.VELA_TEST_DATABASE_URL

test('audio ownership, exact retry, wallet settlement, version race, ambiguous request and voice pins', { skip: !databaseUrl }, async () => {
 const url = new URL(databaseUrl!); assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname))
 const schema = `vela_audio_${randomUUID().replaceAll('-','')}`, env = { ...process.env }
 const admin = postgres(url.toString(), { max:1, onnotice:() => {} }), dir = await mkdtemp(join(tmpdir(),'vela-audio-test-'))
 try {
  await admin`CREATE SCHEMA ${admin(schema)}`; url.searchParams.set('search_path',schema)
  process.env.DATABASE_URL=url.toString();process.env.VELA_STORAGE_DRIVER='local';process.env.VELA_STORAGE_DIR=dir
  process.env.ARK_API_KEY='synthetic-never-sent';process.env.VELA_GENERATION_ENABLED='true';process.env.VELA_AUDIO_ENABLED='true'
  await migrate(process.env.DATABASE_URL)
  const db=getDb(), storage=getStorage(), owner='audio-alice'
  await db`INSERT INTO app_users(id) VALUES (${owner}),('audio-bob')`
  await db`INSERT INTO projects(id,owner_id,title,board,viewport) VALUES ('audio-project',${owner},'Audio test','{"nodes":[],"edges":[]}', '{}')`
  const media = await withMediaFiles(async directory => {
   const video=join(directory,'source.mp4'),sound=join(directory,'voice.wav')
   await runMediaTool('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=640x360:d=4:r=24','-c:v','libx264','-pix_fmt','yuv420p',video])
   await runMediaTool('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=440:duration=4','-c:a','pcm_s16le',sound])
   return {video:await readFile(video),sound:await readFile(sound)}
  })
  const asset=await db.begin(async tx=>{await lockOwner(tx,owner);return persistGeneratedMedia(tx,owner,'Video',{kind:'generated_video',source:media.video,mimeType:'video/mp4',extension:'mp4',width:640,height:360,preview:null},[])})
  const generationId=randomUUID(), takeId=randomUUID()
  const manifest:GenerationManifest={draft:{mode:'video',modelId:'seedance-2-5',prompt:'Mara says "Hello." No music.',aspect:'16:9',videoQuality:'480p',imageQuality:'1k',durationS:4,count:1,trial:false,referenceId:null,sound:true},prompt:'Mara says "Hello." No music.',provider:'modelark',providerModel:'dreamina-seedance-2-5-260628',references:[]}
  await db`INSERT INTO generations(id,owner_id,project_id,generator_id,draft,manifest) VALUES (${generationId},${owner},'audio-project','generator',${db.json(manifest.draft)},${db.json(manifest as any)})`
  await db`INSERT INTO generation_takes(id,generation_id,status,output_asset_id) VALUES (${takeId},${generationId},'done',${asset.id})`
  await assert.rejects(getTakeAudio('audio-bob',takeId),{statusCode:404})
  const quoted=await getTakeAudio(owner,takeId);assert.equal(quoted.quote!.totalTokens,105);assert.equal(quoted.enabled,false)
  const request={requestId:randomUUID(),script:'Footsteps, no music.',expectedPriceTokens:105,pricingVersion:quoteAudio(4000).version}
  await assert.rejects(createAudioFix(owner,takeId,{...request,script:' '.repeat(10)}),{statusCode:400,data:{code:'invalid_audio_script'}})
  await assert.rejects(createAudioFix(owner,takeId,request),{statusCode:503,data:{code:'audio_delivery_unavailable'}})
  process.env.VELA_STORAGE_DRIVER='s3';process.env.AWS_REGION='test';process.env.AWS_S3_BUCKET='synthetic'
  await assert.rejects(createAudioFix(owner,takeId,{...request,expectedPriceTokens:104}),{statusCode:409})
  const [first,replay]=await Promise.all([createAudioFix(owner,takeId,request),createAudioFix(owner,takeId,request)])
  assert.deepEqual(first,replay);assert.equal((await getWallet(owner)).reservedTokens,105)
  await assert.rejects(createAudioFix(owner,takeId,{...request,script:'Different'}),{statusCode:409})
  await assert.rejects(createAudioFix(owner,takeId,{...request,requestId:randomUUID()}),{statusCode:409,data:{code:'audio_active'}})
  let calls=0
  const deps={provider:{async create(){calls++;return {url:'https://example.com/audio.wav',durationMs:4000}}},videoUrl:async()=> 'https://example.com/source.mp4',download:async()=>media.sound}
  await Promise.all([runAudioWorkerOnce(deps),runAudioWorkerOnce(deps)]);assert.equal(calls,1)
  await selectTakeAudio(owner,takeId,{audioFixId:null});await runAudioWorkerOnce(deps)
  let result=await getTakeAudio(owner,takeId)
  assert.equal(result.fixes[0]!.status,'done');assert.equal(result.activeFixId,null);assert.equal(result.activeAssetId,asset.id)
  assert.equal((await getWallet(owner)).totalTokens,395);assert.equal((await getWallet(owner)).reservedTokens,0)
  result=await selectTakeAudio(owner,takeId,{audioFixId:first.fixId});assert.equal(result.activeFixId,first.fixId);assert.notEqual(result.activeAssetId,asset.id)
  await assert.rejects(selectTakeAudio('audio-bob',takeId,{audioFixId:first.fixId}),{statusCode:404})
  await assert.rejects(deleteAsset(owner,asset.id),{statusCode:409});assert.deepEqual(await storage.get(asset.source_key),media.video)
  await selectTakeAudio(owner,takeId,{audioFixId:null})
  const rejected=await createAudioFix(owner,takeId,{...request,requestId:randomUUID()})
  await runAudioWorkerOnce({...deps,provider:{async create(){throw new ProviderFailure('rejected','InputSensitiveContentDetected')}}})
  assert.equal((await getTakeAudio(owner,takeId)).fixes.find(f=>f.id===rejected.fixId)!.status,'failed')
  assert.equal((await getWallet(owner)).reservedTokens,0,'A definitive refusal returns the reservation')
  const deletedGeneration=randomUUID(), deletedTake=randomUUID()
  await db`INSERT INTO generations(id,owner_id,project_id,generator_id,draft,manifest) VALUES (${deletedGeneration},${owner},'audio-project','deleted-generator',${db.json(manifest.draft)},${db.json(manifest as any)})`
  await db`INSERT INTO generation_takes(id,generation_id,status,output_asset_id) VALUES (${deletedTake},${deletedGeneration},'done',${asset.id})`
  const deleting=await createAudioFix(owner,deletedTake,{...request,requestId:randomUUID()})
  await runAudioWorkerOnce(deps)
  await db`UPDATE generations SET deleted_at=now() WHERE id=${deletedGeneration}`
  await runAudioWorkerOnce(deps)
  const [deletedFix]=await db`SELECT f.status,f.output_asset_id,a.deleted_at,s.active_fix_id FROM take_audio_fixes f JOIN assets a ON a.id=f.output_asset_id JOIN take_audio_sources s ON s.take_id=f.take_id WHERE f.id=${deleting.fixId}`
  assert.equal(deletedFix!.status,'done');assert.equal(deletedFix!.active_fix_id,null);assert.ok(deletedFix!.deleted_at,'A late result does not revive a deleted generation')
  const next=await createAudioFix(owner,takeId,{...request,requestId:randomUUID()})
  await runAudioWorkerOnce({...deps,provider:{async create(){calls++;throw new ProviderFailure('unknown','timeout')}}})
  assert.equal((await getTakeAudio(owner,takeId)).fixes.find(f=>f.id===next.fixId)!.status,'unknown')
  assert.equal(await runAudioWorkerOnce(deps),false);assert.equal(calls,3);assert.equal((await getWallet(owner)).reservedTokens,105)
  const cdoc={name:'Mara',handle:'mara',face:{photos:{},notes:'',approved:false},body:{photos:{},notes:'',approved:false},revision:0,sheetAssetId:null,characterVersionId:null,savedAt:null}
  await db`INSERT INTO characters(id,owner_id,document) VALUES ('mara',${owner},${db.json(cdoc)})`
  const upload={bytes:media.sound,name:'mara.wav',requestId:randomUUID()}, voice=await uploadCharacterVoice(owner,'mara',upload)
  assert.equal(voice.voice!.durationMs,4000);assert.deepEqual(await uploadCharacterVoice(owner,'mara',upload),voice)
  await assert.rejects(uploadCharacterVoice(owner,'mara',{...upload,name:'other.wav'}),{statusCode:409})
  await assert.rejects(getCharacterVoice('audio-bob','mara'),{statusCode:404})
  const versionId=randomUUID()
  await db`INSERT INTO character_versions(id,character_id,owner_id,sheet_asset_id,document) VALUES (${versionId},'mara',${owner},${asset.id},${db.json(cdoc)})`
  const pinned=await db.begin(tx=>pinCharacterVoices(tx,owner,{...manifest,references:[{nodeId:'mara',assetId:asset.id,characterVersionId:versionId,role:'reference_image'}]}))
  assert.equal(pinned.voiceReferences?.[0]?.assetId,voice.voice!.assetId)
  await assert.rejects(db.begin(tx=>pinCharacterVoices(tx,owner,{...manifest,references:Array.from({length:15},(_,i)=>({nodeId:`ref-${i}`,assetId:asset.id,characterVersionId:versionId,role:'reference_image' as const}))})),{statusCode:400,data:{code:'too_many_references'}})
  await db`UPDATE generations SET manifest=${db.json(pinned as any)} WHERE id=${generationId}`
  const h3Generation=randomUUID(), h3Take=randomUUID()
  const h3Manifest={...manifest,provider:'voplica',draft:{...manifest.draft,modelId:'minimax-h3'},references:[{nodeId:'mara',assetId:asset.id,characterVersionId:versionId,role:'reference_image'}]}
  await db`INSERT INTO generations(id,owner_id,project_id,generator_id,draft,manifest) VALUES (${h3Generation},${owner},'audio-project','h3-generator',${db.json(h3Manifest.draft)},${db.json(h3Manifest as any)})`
  await db`INSERT INTO generation_takes(id,generation_id,status,output_asset_id) VALUES (${h3Take},${h3Generation},'done',${asset.id})`
  const voicedFix=await createAudioFix(owner,h3Take,{...request,requestId:randomUUID()})
  const [frozenVoice]=await db`SELECT voice_references,script FROM take_audio_fixes WHERE id=${voicedFix.fixId}`
  assert.equal(frozenVoice!.voice_references[0].assetId,voice.voice!.assetId,'An older H3 take picks the current character voice at audio admission')
  assert.match(frozenVoice!.script,/@Audio 1/)
  await removeCharacterVoice(owner,'mara');assert.equal((await getCharacterVoice(owner,'mara')).voice,null)
  assert.equal(await db.begin(tx=>assetIsUsed(tx,owner,voice.voice!.assetId)),true)
  await assert.rejects(deleteAsset(owner,voice.voice!.assetId),{statusCode:409})
  await db`UPDATE app_users SET blocked_at=now() WHERE id=${owner}`
  await db.begin(async tx=>{await lockOwner(tx,owner);await cancelQueuedAudio(tx,owner,'account_blocked')})
  const [cancelled]=await db`SELECT status,token_state FROM take_audio_fixes WHERE id=${voicedFix.fixId}`
  assert.equal(cancelled!.status,'failed');assert.equal(cancelled!.token_state,'released')
  await assert.rejects(selectTakeAudio(owner,takeId,{audioFixId:null}),{statusCode:403})
  await assert.rejects(uploadCharacterVoice(owner,'mara',{...upload,requestId:randomUUID()}),{statusCode:403})
 } finally {await closeDb();await admin`DROP SCHEMA ${admin(schema)} CASCADE`;await admin.end();await rm(dir,{recursive:true,force:true});process.env=env}
})
