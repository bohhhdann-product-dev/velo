import { approveMockIdentity } from '../fixtures/mock-identity'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm, utimes } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import postgres from 'postgres'
import { migrate } from '../../scripts/migrate.mjs'
import { getDb, closeDb } from '../../server/utils/db'
import { getStorage } from '../../server/services/storage'
import { assetIsUsed, deleteAsset, lockOwner, cleanupMedia } from '../../server/services/media'
import { persistGeneratedMedia } from '../../server/services/generated-media'
import { getWallet } from '../../server/services/billing'
import { createAudioFix, getTakeAudio, selectTakeAudio, cancelQueuedAudio } from '../../server/services/audio/service'
import { runAudioWorkerOnce } from '../../server/services/audio/worker'
import { uploadCharacterVoice, removeCharacterVoice, getCharacterVoice, pinCharacterVoices } from '../../server/services/audio/voices'
import { ProviderFailure, type GenerationManifest } from '../../server/services/generation/provider'
import { quoteAudio } from '../../server/services/audio/provider'
import { runMediaTool, withMediaFiles } from '../../server/services/audio/ffmpeg'
import { prepareMutedVideo } from '../../server/services/audio/delivery'
import { NO_DIALOGUE_INSTRUCTION } from '../../server/services/audio/script'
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
  await approveMockIdentity(owner)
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
  let calls=0, disposed=0
  const temporaryKeys: string[] = []
  const deps={provider:{async create(){calls++;return {url:'https://example.com/audio.wav',durationMs:4000}}},video:async()=> {
   const prepared=await prepareMutedVideo(storage,asset.source_key,async key=>{temporaryKeys.push(key);return `https://example.com/${key}`})
   return {...prepared,dispose:async()=>{disposed++;await prepared.dispose()}}
  },download:async()=>media.sound}
  await Promise.all([runAudioWorkerOnce(deps),runAudioWorkerOnce(deps)]);assert.equal(calls,1)
  assert.equal(disposed,1);await assert.rejects(storage.get(temporaryKeys[0]!),{code:'ENOENT'})
  const [scriptRow]=await db`SELECT script FROM take_audio_fixes WHERE id=${first.fixId}`
  assert.equal(scriptRow!.script,`${request.script}\n\n${NO_DIALOGUE_INSTRUCTION}`,'Provider instructions are appended once, after admission')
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
  assert.equal(disposed,2,'A provider refusal removes the temporary video')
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
  assert.equal(disposed,4,'An ambiguous paid response still removes its input copy, without resubmitting')
  assert.equal((await getTakeAudio(owner,takeId)).fixes.find(f=>f.id===next.fixId)!.status,'unknown')
  assert.equal(await runAudioWorkerOnce(deps),false);assert.equal(calls,3);assert.equal((await getWallet(owner)).reservedTokens,105)
  // If a process dies before finally, the existing private-media sweep can find and remove its unreferenced copy.
  const orphan=await prepareMutedVideo(storage,asset.source_key,async key=>{temporaryKeys.push(key);return `https://example.com/${key}`})
  const orphanKey=temporaryKeys.at(-1)!, yesterday=new Date(Date.now()-25*3600_000)
  await utimes(join(dir,orphanKey),yesterday,yesterday)
  assert.ok((await cleanupMedia()).orphanKeys.includes(orphanKey))
  await cleanupMedia({dryRun:false});await assert.rejects(storage.get(orphanKey),{code:'ENOENT'})
  await orphan.dispose();assert.deepEqual(await storage.get(asset.source_key),media.video)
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
  const beforeKyc=(await getWallet(owner)).reservedTokens, beforeCalls=calls
  process.env.VELA_KYC_MODE='disabled'
  await assert.rejects(createAudioFix(owner,h3Take,{...request,requestId:randomUUID()}),{statusCode:403,data:{code:'identity_verification_required'}})
  await assert.rejects(uploadCharacterVoice(owner,'mara',{...upload,requestId:randomUUID()}),{statusCode:403,data:{code:'identity_verification_required'}})
  assert.equal((await getWallet(owner)).reservedTokens,beforeKyc,'Missing identity approval never reserves audio tokens')
  assert.ok((await getTakeAudio(owner,h3Take)).originalUrl,'Reading saved audio remains available')
  process.env.VELA_KYC_MODE='mock'
  const stopped=await createAudioFix(owner,h3Take,{...request,requestId:randomUUID()})
  process.env.VELA_KYC_MODE='disabled'
  await runAudioWorkerOnce(deps)
  assert.equal(calls,beforeCalls,'Queued real-person audio must not submit when verification becomes unavailable')
  assert.equal((await getWallet(owner)).reservedTokens,beforeKyc)
  assert.equal((await db`SELECT error_code FROM take_audio_fixes WHERE id=${stopped.fixId}`)[0]!.error_code,'identity_verification_required')
  process.env.VELA_KYC_MODE='mock'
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
  // A version is a usable result, not a failed attempt. Keep earlier versions visible after many failures.
  await db`UPDATE app_users SET blocked_at=NULL WHERE id=${owner}`
  await db`INSERT INTO token_ledger(id,owner_id,kind,amount,reserved_delta,idempotency_key,label)
    VALUES (${randomUUID()},${owner},'welcome',1000,0,'cap-fixture-grant','Synthetic test balance')`
  const capGeneration=randomUUID(),capTake=randomUUID()
  await db`INSERT INTO generations(id,owner_id,project_id,generator_id,draft,manifest)
    VALUES (${capGeneration},${owner},'audio-project','cap-fixture',${db.json(manifest.draft)},${db.json(manifest as any)})`
  await db`INSERT INTO generation_takes(id,generation_id,status,output_asset_id) VALUES (${capTake},${capGeneration},'done',${asset.id})`
  await db`INSERT INTO take_audio_sources(take_id,original_asset_id,duration_ms) VALUES (${capTake},${asset.id},4000)`
  for (let i=0;i<60;i++) await db`INSERT INTO take_audio_fixes(id,take_id,owner_id,request_id,fingerprint,script,provider_model,source_asset_id,duration_ms,status,price_tokens,token_state,output_asset_id,created_at,source_revision)
    VALUES (${randomUUID()},${capTake},${owner},${randomUUID()},${`fixture-${i}`},'Rain.',${'dola-seed-audio-1-5-261128'},${asset.id},4000,
      ${i<9?'done':'failed'},0,${i<9?'spent':'released'},${i<9?asset.id:null},${new Date(Date.now()-100000+i*1000)},0)`
  assert.equal((await getTakeAudio(owner,capTake)).fixes.filter(f=>f.status==='done').length,9)
  const contenders=await Promise.allSettled([1,2].map(()=>createAudioFix(owner,capTake,{...request,requestId:randomUUID()})))
  assert.equal(contenders.filter(c=>c.status==='fulfilled').length,1,'Only one concurrent tenth version can be admitted')
  assert.equal(contenders.filter(c=>c.status==='rejected'&&c.reason.data?.code==='audio_active').length,1)
  await runAudioWorkerOnce({...deps,provider:{async create(){throw new ProviderFailure('rejected','SpeechContentNotSpecifiedByPrompt')}}})
  const tenthRequest={...request,requestId:randomUUID()},tenth=await createAudioFix(owner,capTake,tenthRequest)
  await runAudioWorkerOnce(deps);await runAudioWorkerOnce(deps)
  assert.equal((await getTakeAudio(owner,capTake)).fixes.filter(f=>f.status==='done').length,10)
  const heldBefore=(await getWallet(owner)).reservedTokens
  await assert.rejects(createAudioFix(owner,capTake,{...request,requestId:randomUUID()}),{data:{code:'audio_version_limit'}})
  assert.equal((await getWallet(owner)).reservedTokens,heldBefore,'The cap rejects before another reservation')
  assert.deepEqual(await createAudioFix(owner,capTake,tenthRequest),tenth,'A replay at the cap still answers its existing request')
  const legacyRequest={...request,requestId:randomUUID(),script:`  Mara (@Audio 1): "Hello." ${'x'.repeat(9450)}\n `}
  const legacyId=randomUUID(),legacyFingerprint=createHash('sha256').update(JSON.stringify([capTake,legacyRequest.script.trim(),105,request.pricingVersion])).digest('hex')
  await db`INSERT INTO take_audio_fixes(id,take_id,owner_id,request_id,fingerprint,script,provider_model,source_asset_id,duration_ms,status,price_tokens,token_state,output_asset_id,source_revision)
    VALUES (${legacyId},${capTake},${owner},${legacyRequest.requestId},${legacyFingerprint},${`Voice references: Mara (@Audio 1).\n\n${legacyRequest.script.trim()}`},
      ${'dola-seed-audio-1-5-261128'},${asset.id},4000,'done',105,'spent',${asset.id},0)`
  assert.deepEqual(await createAudioFix(owner,capTake,legacyRequest),{fixId:legacyId},'Accepted legacy scripts keep their raw trimmed fingerprint, even beyond the new editor limit and with later voice binding')
  assert.deepEqual(await createAudioFix(owner,capTake,{...legacyRequest,script:legacyRequest.script.trim()}),{fixId:legacyId})
  await assert.rejects(createAudioFix(owner,capTake,{...legacyRequest,script:`${legacyRequest.script} changed`}),{data:{code:'mutation_id_reused'}})
 } finally {await closeDb();await admin`DROP SCHEMA ${admin(schema)} CASCADE`;await admin.end();await rm(dir,{recursive:true,force:true});process.env=env}
})
