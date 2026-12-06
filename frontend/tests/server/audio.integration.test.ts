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
import { createAudioFix, getTakeAudio, selectTakeAudio } from '../../server/services/audio/service'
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
  const next=await createAudioFix(owner,takeId,{...request,requestId:randomUUID()})
  await runAudioWorkerOnce({...deps,provider:{async create(){calls++;throw new ProviderFailure('unknown','timeout')}}})
  assert.equal((await getTakeAudio(owner,takeId)).fixes.find(f=>f.id===next.fixId)!.status,'unknown')
  assert.equal(await runAudioWorkerOnce(deps),false);assert.equal(calls,2);assert.equal((await getWallet(owner)).reservedTokens,105)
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
  await db`UPDATE generations SET manifest=${db.json(pinned as any)} WHERE id=${generationId}`
  await removeCharacterVoice(owner,'mara');assert.equal((await getCharacterVoice(owner,'mara')).voice,null)
  assert.equal(await db.begin(tx=>assetIsUsed(tx,owner,voice.voice!.assetId)),true)
  await assert.rejects(deleteAsset(owner,voice.voice!.assetId),{statusCode:409})
  await db`UPDATE app_users SET blocked_at=now() WHERE id=${owner}`
  await assert.rejects(selectTakeAudio(owner,takeId,{audioFixId:null}),{statusCode:403})
  await assert.rejects(uploadCharacterVoice(owner,'mara',{...upload,requestId:randomUUID()}),{statusCode:403})
 } finally {await closeDb();await admin`DROP SCHEMA ${admin(schema)} CASCADE`;await admin.end();await rm(dir,{recursive:true,force:true});process.env=env}
})
