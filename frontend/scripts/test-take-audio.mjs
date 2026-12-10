import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import { createRenderer, h, markRaw, nextTick, shallowRef } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('~/')) return { url: new URL(`../app/${specifier.slice(2)}${specifier.endsWith('.vue') ? '' : '.ts'}`, import.meta.url).href, shortCircuit: true }
    if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts') && !specifier.endsWith('.ts')) return next(specifier + '.ts', context)
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.endsWith('/VModal.vue') || url.endsWith('/CharacterPhotoSlot.vue')) return {
      format: 'module', shortCircuit: true, source: 'export default { inheritAttrs: false, render() { return this.$slots.default?.() } }',
    }
    let source
    if (url.endsWith('.vue')) {
      const { descriptor } = parse(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url) })
      source = compileScript(descriptor, { id: url, inlineTemplate: true }).content
    } else if (url.endsWith('.ts')) source = readFileSync(fileURLToPath(url), 'utf8')
    else return next(url, context)
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText }
  },
})
const { default: Dialog } = await import('../app/features/audio/TakeAudioDialog.vue')
const { useWorkspaceStore } = await import('../app/stores/workspace.ts')
const { providePreferences } = await import('../app/shared/i18n/useLocale.ts')
const all = el => [el, ...el.children.flatMap(all)]
const text = el => [el.text, ...el.children.map(text)].join('')
const element = (type, text = '') => markRaw({ type, text, children: [], props: {}, parent: null, addEventListener() {}, removeEventListener() {} })
const renderer = createRenderer({
  createElement: element, createText: text => element('#text', text), createComment: text => element('#comment', text),
  setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text; el.children = [] },
  patchProp: (el, key, _old, value) => { el.props[key] = value },
  insert(el, parent, anchor = null) { if (el.parent) this.remove(el); const index = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(index < 0 ? parent.children.length : index, 0, el); el.parent = parent },
  remove(el) { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null },
  parentNode: el => el.parent, nextSibling: el => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
})
const settle=async()=>{for(let i=0;i<6;i++){await Promise.resolve();await nextTick()}}
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{resolve,reject,promise}}
const base={script:'Footsteps. No music.',enabled:true,reason:null,quote:{totalTokens:105,version:'v1'},activeFixId:null,activeAssetId:'original',originalUrl:'/original.mp4',fixes:[]}
const previousDocument=globalThis.document;globalThis.document={activeElement:null}
function mount(request){const pinia=createPinia();setActivePinia(pinia);const workspace=useWorkspaceStore(pinia);workspace.request=request;workspace.userId='audio-test';const root=element('root'),open=shallowRef(true),id=shallowRef('take-one');let updates=0
 const app=renderer.createApp({setup(){providePreferences(shallowRef('uk'),shallowRef('light'));return()=>h(Dialog,{takeId:id.value,open:open.value,onClose:()=>{open.value=false},onUpdated:()=>{updates++}})}});app.use(pinia);app.mount(root)
 return {root,workspace,open,id,app,updates:()=>updates,button:()=>all(root).find(e=>e.type==='button'&&/Покращити звук|Повторити запит/.test(text(e))),close(){app.unmount();workspace.disconnect()}}
}
try{
 const post=deferred(),calls=[]
 const view=mount(async(path,options)=>{calls.push({path,options});if(options?.method==='POST')return post.promise;return structuredClone(base)})
 await settle();assert.match(text(view.root),/105 токенів/);assert.equal(view.button().props.disabled,false)
 view.button().props.onClick();view.button().props.onClick();await settle();assert.equal(calls.filter(c=>c.options?.method==='POST').length,1,'Double activation submits once');assert.equal(view.button().props.disabled,true)
 const first=calls.find(c=>c.options?.method==='POST').options.body
 post.reject(new Error('Network interrupted'));await settle();assert.match(text(view.button()),/Повторити запит/)
 view.workspace.request=async(path,options)=>{if(options?.method==='POST'){assert.deepEqual(options.body,first,'Unknown-outcome retry keeps exact payload and ID');return {fixId:'accepted'}}return {...base,fixes:[{id:'accepted',status:'done',url:'/new.mp4',priceTokens:105}]}}
 await view.button().props.onClick();await settle();assert.ok(text(view.root).includes('Версії звуку'));view.close()
 const late=deferred();const changed=mount(()=>late.promise);await settle();changed.workspace.disconnect();await settle();late.resolve({...base,activeAssetId:'private-other-session'});await settle();assert.doesNotMatch(text(changed.root),/105 токенів/,'A previous session response cannot populate the dialog');changed.close()
 const repricedPosts=[];let priceReads=0
 const repriced=mount(async(path,options)=>{
  if(options?.method==='POST'){
   repricedPosts.push(options.body)
   if(repricedPosts.length===1)throw Object.assign(new Error('Price changed'),{status:409,code:'price_changed'})
   return {fixId:'new-price'}
  }
  priceReads++;return {...base,script:'Server prefill must not replace edits',quote:priceReads===1?base.quote:{totalTokens:210,version:'v2'}}
 })
 await settle();const editedField=all(repriced.root).find(e=>e.type==='textarea');editedField.value='Keep this edited dialogue.';editedField.props['onUpdate:modelValue'](editedField.value)
 await repriced.button().props.onClick();await settle()
 assert.equal(repricedPosts.length,1,'A refreshed quote must not automatically submit a paid request')
 assert.match(text(repriced.button()),/210 токенів/)
 await repriced.button().props.onClick();await settle()
 assert.equal(repricedPosts.length,2);assert.equal(repricedPosts[1].expectedPriceTokens,210);assert.equal(repricedPosts[1].pricingVersion,'v2')
 assert.equal(repricedPosts[1].script,'Keep this edited dialogue.');assert.notEqual(repricedPosts[1].requestId,repricedPosts[0].requestId)
 repriced.close()
 let unavailablePriceReads=0
 const unavailablePrice=mount(async(_path,options)=>{
  if(options?.method==='POST')throw Object.assign(new Error('Price changed'),{status:409,code:'price_changed'})
  if(unavailablePriceReads++)throw new Error('Quote connection lost')
  return structuredClone(base)
 })
 await settle();await unavailablePrice.button().props.onClick();await settle();assert.equal(unavailablePrice.button().props.disabled,true,'A failed refresh must not re-enable the old quote');unavailablePrice.close()
 const paused=mount(async()=>({...base,enabled:false,reason:'audio_delivery_unavailable'}));await settle();assert.equal(paused.button().props.disabled,true);assert.match(text(paused.root),/приватного сховища відео/);paused.close()
 const versions=Array.from({length:10},(_,i)=>({id:`version-${10-i}`,status:'done',script:'Rain.',url:`/audio-${10-i}.mp4`,errorCode:null,createdAt:new Date(1000-i).toISOString()}))
 let selections=0
 const capped=mount(async(_path,options)=>{if(options?.method==='PUT'){selections++;return {...base,fixes:versions,activeFixId:options.body.audioFixId}}return {...base,fixes:versions}})
 await settle();assert.equal(capped.button().props.disabled,true);assert.match(text(capped.root),/10 покращених версій/)
 const older=all(capped.root).find(e=>e.type==='button'&&/Покращений звук 3/.test(text(e)))
 await older.props.onClick();await settle();assert.equal(selections,1);assert.equal(older.props['aria-pressed'],true,'A full history still lets the user select any saved version');capped.close()
 const failed=mount(async()=>({...base,fixes:[{id:'bad-script',status:'failed',errorCode:'SpeechContentNotSpecifiedByPrompt'},{id:'blocked-audio',status:'failed',errorCode:'InputAudioSensitiveContentDetected.PolicyViolation'},...versions.slice(0,9)]}))
 await settle();assert.equal(failed.button().props.disabled,false,'Failed attempts do not consume version slots')
 assert.match(text(failed.root),/точні репліки в лапках/);assert.match(text(failed.root),/не пройшов модерацію/)
 const longField=all(failed.root).find(e=>e.type==='textarea');longField.value='x'.repeat(9301);longField.props['onUpdate:modelValue'](longField.value);await settle();assert.equal(failed.button().props.disabled,true,'Provider-added instructions have reserved character space');failed.close()
}finally{if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument}
console.log('PASS: audio dialog quotes, singleflight, exact retry, refreshed quote without auto-submit, session isolation and unavailable delivery')
