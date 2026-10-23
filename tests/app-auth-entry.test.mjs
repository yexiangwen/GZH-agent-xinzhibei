import {createConversationGeneration} from '../src/conversationGeneration.js';
import {createGenerationTransport} from '../src/generationClient.js';
import * as wechatState from '../src/wechatConnectionState.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { transformWithEsbuild } from 'vite';

test('service refresh explicitly requests the displayed account and material library',async t=>{
 const app=await mountApp(bootstrap(verifiedUser));t.after(()=>app.dispose());
 assert.ok(app.requests.some(r=>r.path==='/services?workspaceId=account-private&libraryId=personal-library'));
});

const compiledApp = readFile(new URL('../src/App.jsx', import.meta.url), 'utf8').then(source =>
  transformWithEsbuild(source, 'App.jsx', { loader: 'jsx', format: 'cjs', jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment', target: 'es2022' }),
);

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

const verifiedUser = { email: 'member@example.com', workspace: 'account-private', materialWorkspace: 'personal-library' };
function bootstrap(user, mode = 'live') {
  return { user, services: { mode, email: true, ai: false, vision: false, wechat: false }, sampleArticle: null, sampleMaterials: [], libraries: { activeId: user?.materialWorkspace, libraries: [] } };
}

// Execute the real App and its effects, stopping at child component boundaries.
// Deferred API responses let assertions observe the temporary account-clearing
// render, before a new bootstrap resolves, without a DOM or external services.
async function mountApp(initialBootstrap, pathname = '/', overrides = {}) {
  const slots = [];
  const effects = [];
  const bootstrapResponses = [initialBootstrap];
  const requests = [];
  let cursor = 0, dirty = true, disposed = false, tree;
  const changed = (before, after) => !before || !after || before.length !== after.length || after.some((value, index) => !Object.is(value, before[index]));
  const hooks = {
    ...React,
    useState(initial) {
      const index = cursor++;
      slots[index] ??= { value: typeof initial === 'function' ? initial() : initial };
      return [slots[index].value, value => {
        const next = typeof value === 'function' ? value(slots[index].value) : value;
        if (!Object.is(next, slots[index].value)) { slots[index].value = next; dirty = !disposed; }
      }];
    },
    useRef(initial) {
      const index = cursor++;
      slots[index] ??= { current: initial };
      return slots[index];
    },
    useCallback(callback, dependencies) {
      const index = cursor++;
      if (!slots[index] || changed(slots[index].dependencies, dependencies)) slots[index] = { callback, dependencies };
      return slots[index].callback;
    },
    useEffect(callback, dependencies) {
      const index = cursor++;
      if (!slots[index] || changed(slots[index].dependencies, dependencies)) {
        const previous = slots[index];
        slots[index] = { dependencies, cleanup: previous?.cleanup };
        effects.push(() => { slots[index].cleanup?.(); slots[index].cleanup = callback(); });
      }
    },
  };
  const window = {
    confirm:()=>true,
    location: { hostname: 'workspace.example.test', pathname },
    addEventListener() {}, removeEventListener() {},
    history: { pushState(_state, _unused, path) { window.location.pathname = path; }, replaceState(_state, _unused, path) { window.location.pathname = path; } },
  };
  const api = async (path, options = {}) => {
    requests.push({ path, options });
    if (overrides.api) { const result=overrides.api(path,options); if(result!==undefined)return result; }
    if (path === '/bootstrap') {
      assert.ok(bootstrapResponses.length, 'An unexpected bootstrap request was made');
      return bootstrapResponses.shift();
    }
    if (path === '/materials' || path === '/drafts') return [];
    if (path === '/auth/logout') return { ok: true };
    throw new Error(`Unexpected API request: ${path}`);
  };
  const localLibrary = {
    localLibrarySupported: () => false,
    getMaterialDirectoryStatus: async () => 'unregistered',
    getRegisteredDirectoryName: async () => '',
    getMaterialDirectorySummary: async () => null,
  };
  const boundaries = new Map();
  const boundary = name => {
    if (!boundaries.has(name)) { const component = () => null; component.displayName = name; boundaries.set(name, component); }
    return boundaries.get(name);
  };
  const require = id => {
    if (id === 'react') return hooks;
    if (id === './api.js') return { api };
    if (id === './conversationGeneration.js') return {createConversationGeneration};
    if (id === './generationClient.js') return {createGenerationTransport:overrides.transport?()=>overrides.transport:createGenerationTransport};
    if (id === './wechatConnectionState.js') return wechatState;
    if (id === './localMaterialLibrary.js') return localLibrary;
    if (id === '@phosphor-icons/react' || id.startsWith('./components/')) return new Proxy({}, { get: (_target, name) => boundary(name) });
    throw new Error(`Unexpected App dependency: ${id}`);
  };
  const module = { exports: {} };
  const { code } = await compiledApp;
  new Function('require', 'module', 'exports', 'React', 'window', 'document', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', '__MATERIAL_API_TARGET__', code)(
    require, module, module.exports, React, window, { visibilityState: 'visible' }, () => 1, () => {}, () => 1, () => {}, 'https://workspace.example.test',
  );
  function find(predicate, node) {
    if (!node || typeof node !== 'object') return undefined;
    if (Array.isArray(node)) return node.map(child => find(predicate, child)).find(Boolean);
    if (predicate(node)) return node;
    return find(predicate, node.props?.children);
  }
  const app = {
    requests,
    element:predicate=>find(predicate,tree),
    queueBootstrap(response) { bootstrapResponses.push(response); },
    component(name) { return find(node => node.type === boundaries.get(name), tree); },
    async flush() {
      for (let pass = 0; pass < 30; pass++) {
        if (dirty) { dirty = false; cursor = 0; tree = module.exports.App(); }
        for (const effect of effects.splice(0)) effect();
        await new Promise(resolve => setImmediate(resolve));
        if (!dirty && !effects.length) return;
      }
      throw new Error('App did not settle after 30 renders');
    },
    dispose() { disposed = true; for (const slot of slots) slot?.cleanup?.(); },
  };
  await app.flush();
  return app;
}

test('anonymous startup automatically opens the email login dialog', async t => {
  const app = await mountApp(bootstrap(null));
  t.after(() => app.dispose());
  assert.ok(app.component('LoginModal'));
  assert.equal(app.component('CreationAccess').props.user, null);
  assert.deepEqual(app.requests.map(request => request.path), ['/bootstrap']);
});

test('online image mode shows manual review before sync and keeps the original toggle usable when disabled',async t=>{
 const app=await mountApp(bootstrap(verifiedUser));t.after(()=>app.dispose());
 assert.equal(app.component('ArticlePreview').props.autoSync,false);
 app.component('ArticlePreview').props.setAutoSync(true);await app.flush();
 assert.equal(app.component('ArticlePreview').props.autoSync,false);
 app.component('Composer').props.setUseOnlineImages(false);await app.flush();
 app.component('ArticlePreview').props.setAutoSync(true);await app.flush();
 assert.equal(app.component('ArticlePreview').props.autoSync,true);
});

test('startup still prompts a local demo account to use email login', async t => {
  const demo = { email: 'demo@local.invalid', workspace: 'demo-workspace', materialWorkspace: 'demo-workspace' };
  const app = await mountApp(bootstrap(demo, 'demo'));
  t.after(() => app.dispose());
  assert.ok(app.component('LoginModal'));
});

for (const pathname of ['/', '/drafts/00000000-0000-4000-8000-000000000001']) {
  test(`verified library refresh does not reopen login while clearing old data (${pathname})`, async t => {
    const app = await mountApp(bootstrap(verifiedUser), pathname);
    t.after(() => app.dispose());
    assert.equal(app.component('LoginModal'), undefined, 'A verified session should enter directly');
    app.component('CreationAccess').props.onInvite();
    await app.flush();
    const dialog = app.component('MaterialLibraries');
    assert.ok(dialog);
    assert.equal(dialog.props.focusInvite, true);

    const nextBootstrap = deferred();
    app.queueBootstrap(nextBootstrap.promise);
    dialog.props.onClose();
    const refreshing = dialog.props.onChanged();
    await app.flush();
    assert.equal(app.component('CreationAccess').props.user, null, 'The old workspace must be cleared while refreshing');
    assert.equal(app.component('LoginModal'), undefined, 'A temporary clearing render must not be treated as logout');

    nextBootstrap.resolve(bootstrap({ ...verifiedUser, materialWorkspace: 'joined-library' }));
    await refreshing;
    await app.flush();
    assert.equal(app.component('CreationAccess').props.user.materialWorkspace, 'joined-library');
    assert.equal(app.component('LoginModal'), undefined, 'The verified library refresh must preserve the session');
  });
}

test('logout opens email login after the anonymous bootstrap is resolved', async t => {
  const app = await mountApp(bootstrap(verifiedUser));
  t.after(() => app.dispose());
  app.component('ArticlePreview').props.onSettings();
  await app.flush();
  const nextBootstrap = deferred();
  app.queueBootstrap(nextBootstrap.promise);
  const loggingOut = app.component('Settings').props.onLogout();
  await app.flush();
  assert.equal(app.component('LoginModal'), undefined, 'Do not prompt from the temporary clearing state');
  nextBootstrap.resolve(bootstrap(null));
  await loggingOut;
  await app.flush();
  assert.ok(app.requests.some(request => request.path === '/auth/logout'));
  assert.ok(app.component('LoginModal'), 'A resolved anonymous session must prompt for email login');
});

test('an upload chosen during generation survives the older completed result',async t=>{
 const done=deferred(),asset={id:'new-upload',kind:'document',name:'资料',status:'ready'},draft={id:'d',status:'local',title:'标题',digest:'',sections:[],sources:[],materialWorkspace:verifiedUser.materialWorkspace};let uploaded=false;
 const app=await mountApp({...bootstrap(verifiedUser),services:{mode:'live',ai:true}},'/',{transport:{run:()=>done.promise,cancel:async()=>({status:'cancelled'})},api:(path,options)=>{if(path==='/materials'&&options.method==='POST'){uploaded=true;return asset;}if(path==='/materials')return uploaded?[asset]:[];}});t.after(()=>app.dispose());
 app.component('Composer').props.setPrompt('原需求');await app.flush();await app.component('Composer').props.onSend();await app.flush();
 await app.component('Composer').props.onUpload(new Blob(['资料']));await app.flush();assert.deepEqual(app.component('Composer').props.selected,['new-upload']);
 done.resolve({status:'completed',draft});await app.flush();assert.deepEqual(app.component('Composer').props.selected,['new-upload']);
});

test('a follow-up received during completion refresh prevents automatic WeChat submission',async t=>{
 const done=deferred(),refresh=deferred();let block=false;
 const draft={id:'d',status:'local',title:'标题',digest:'',sections:[],sources:[],materialWorkspace:verifiedUser.materialWorkspace};
 const app=await mountApp({...bootstrap(verifiedUser),services:{mode:'live',ai:true}},'/',{transport:{run:()=>done.promise,cancel:async()=>({status:'completed',draft})},api:path=>path==='/materials'&&block?refresh.promise:undefined});t.after(()=>app.dispose());
 app.component('Composer').props.setUseOnlineImages(false);app.component('Composer').props.setPrompt('原需求');await app.flush();await app.component('Composer').props.onSend();await app.flush();block=true;done.resolve({status:'completed',draft});await app.flush();
 app.component('Composer').props.setPrompt('补充方向');await app.flush();await app.component('Composer').props.onSend();await app.flush();block=false;refresh.resolve([]);await app.flush();
 assert.ok(!app.requests.some(r=>r.path==='/drafts/d/sync'),'continuous edits must remain local');
});
test('deleting the current completed draft clears the next generation base',async t=>{
 const done=deferred(),calls=[],draft={id:'d',status:'local',title:'标题',digest:'',sections:[],sources:[],materialWorkspace:verifiedUser.materialWorkspace};
 const app=await mountApp({...bootstrap(verifiedUser),services:{mode:'live',ai:true}},'/',{transport:{run:(_id,body)=>{calls.push(body);return done.promise;},cancel:async()=>({status:'cancelled'})},api:(path,options)=>path==='/drafts/d'&&options.method==='DELETE'?{ok:true}:undefined});t.after(()=>app.dispose());
 app.component('Composer').props.setPrompt('首稿');await app.flush();await app.component('Composer').props.onSend();await app.flush();done.resolve({status:'completed',draft});await app.flush();
 app.element(node=>node.type==='button'&&Array.isArray(node.props.children)&&node.props.children.some(child=>child?.type==='span'&&child.props.children==='草稿记录')).props.onClick();await app.flush();await app.component('DraftHistory').props.onDelete(draft);await app.flush();
 app.element(node=>node.type==='button'&&node.props.className==='brand').props.onClick();await app.flush();app.component('Composer').props.setPrompt('新的完整需求');await app.flush();await app.component('Composer').props.onSend();await app.flush();assert.equal(calls[1].previousId,null);
});
