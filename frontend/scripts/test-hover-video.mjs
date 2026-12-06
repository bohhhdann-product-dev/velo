import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import assert from 'node:assert/strict'
import { createRenderer, h, nextTick, markRaw } from 'vue'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('.vue')) return { url: new URL(specifier, context.parentURL).href, shortCircuit: true }
    if (specifier.startsWith('.') && /\.(vue|ts)$/.test(context.parentURL ?? '') && !/\.(vue|ts)$/.test(specifier)) return next(`${specifier}.ts`, context)
    return next(specifier, context)
  },
  load(url, context, next) {
    if (!/\.(vue|ts)$/.test(url)) return next(url, context)
    let source = readFileSync(fileURLToPath(url), 'utf8')
    if (url.endsWith('.vue')) {
      const { descriptor } = parse(source, { filename: url })
      source = "import { shallowRef, useTemplateRef, nextTick, watch, onBeforeUnmount } from 'vue';\n" + compileScript(descriptor, { id: url, inlineTemplate: true }).content
    }
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText }
  },
})
function el(type, text='') { return markRaw({ type,text,children:[],props:{},parent:null,paused:true,currentTime:0,playCount:0,
  async play() { this.playCount++; this.paused=false }, pause() { this.paused=true } }) }
const renderer=createRenderer({ createElement:el,createText:t=>el('#text',t),createComment:t=>el('#comment',t),
  setText:(e,t)=>e.text=t,setElementText:(e,t)=>{e.text=t;e.children=[]},patchProp:(e,k,o,v)=>e.props[k]=v,
  insert(e,p,a=null){ const i=a?p.children.indexOf(a):-1;p.children.splice(i<0?p.children.length:i,0,e);e.parent=p },
  remove(e){if(e.parent)e.parent.children.splice(e.parent.children.indexOf(e),1);e.parent=null},parentNode:e=>e.parent,nextSibling:e=>e.parent?.children[e.parent.children.indexOf(e)+1]??null })
const { default: HoverVideo }=await import('../app/shared/media/HoverVideo.vue')
const root=el('root'), app=renderer.createApp({render:()=>h('div',[h(HoverVideo,{src:'/a.mp4',poster:'/a.jpg'}),h(HoverVideo,{src:'/b.mp4',poster:'/b.jpg'})])})
app.mount(root)
const all=(e=root)=>[e,...e.children.flatMap(all)]
const hosts=()=>all().filter(e=>e.props.class==='hover-video')
const videos=()=>all().filter(e=>e.type==='video')
assert.equal(videos().length,0,'no video mounted or downloaded before hover')
await hosts()[0].props.onPointerenter({pointerType:'touch'})
assert.equal(videos().length,0,'touch selection never starts hover playback')
await hosts()[0].props.onPointerenter({pointerType:'mouse'})
assert.equal(videos()[0].paused,false)
assert.equal(videos()[0].props.preload,'none')
assert.equal(videos()[0].muted,true)
videos()[0].currentTime=4
await hosts()[1].props.onPointerenter({pointerType:'mouse'})
assert.equal(videos()[0].paused,true,'starting another preview stops the first')
assert.equal(videos()[0].currentTime,0)
assert.equal(videos()[1].paused,false)
hosts()[1].props.onPointerleave({pointerType:'mouse'})
assert.equal(videos()[1].paused,true)
assert.equal(videos()[1].currentTime,0)
const promise=hosts()[0].props.onPointerenter({pointerType:'mouse'})
hosts()[0].props.onPointerleave({pointerType:'mouse'})
await promise; await nextTick()
assert.equal(videos()[0].paused,true,'leaving during mount never starts late playback')
const playing=videos()[0];await hosts()[0].props.onPointerenter({pointerType:'mouse'});app.unmount()
assert.equal(playing.paused,true,'unmount stops the preview')
console.log('PASS: mounted hover previews are lazy, muted, exclusive, touch-safe and cancel late playback')
