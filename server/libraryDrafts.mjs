import { AppError } from './domain.mjs';

// Drafts follow the selected material library, while credentials and other
// records stay in the account workspace. Historical rows keep their owner.
export function createLibraryDraftStore(store, libraries) {
 const accountFor=store.db.prepare('SELECT email,workspace FROM users WHERE workspace=? LIMIT 1');
 const rowFor=store.db.prepare("SELECT workspace,data FROM records WHERE kind='draft' AND id=?");
 const rowsFor=store.db.prepare("SELECT workspace,data FROM records WHERE kind='draft' ORDER BY updated DESC");
 const libraryOf=row=>JSON.parse(row.data).materialWorkspace||row.workspace;
 const scopeFor=workspace=>{
  const account=accountFor.get(workspace);
  const library=account?libraries.active(account):workspace;
  const allowed=library===workspace||Boolean(account&&libraries.member(account.email,library));
  return {library,allowed,account,workspace};
 };
 const readable=(row,scope)=>Boolean(row&&(libraryOf(row)===scope.workspace||scope.account&&libraries.member(scope.account.email,libraryOf(row))));
 const inSelection=(row,scope)=>readable(row,scope)&&scope.allowed&&libraryOf(row)===scope.library;
 const assertWritable=(row,scope)=>{
  if(!readable(row,scope))throw new AppError('无权修改此素材库的草稿。',403);
  if(libraryOf(row)!==scope.workspace&&!inSelection(row,scope))throw new AppError('素材库已切换，请重新打开草稿。',409);
 };
 const captureDraftAccess=(id,workspace)=>{
  const selected=scopeFor(workspace).library;
  return ()=>{const scope=scopeFor(workspace);return selected===scope.library&&readable(rowFor.get(id),scope);};
 };
 return {
  ...store,
  ownsDraft(id,workspace){const row=rowFor.get(id);return Boolean(row&&row.workspace===workspace&&readable(row,scopeFor(workspace)));},
  captureDraftAccess,
  forDraftSync(id,workspace){
   const row=rowFor.get(id),scope=scopeFor(workspace);
   if(!readable(row,scope))throw new AppError('草稿不存在。',404);
   assertWritable(row,scope);
   const mayReturn=captureDraftAccess(id,workspace);
   // An already-authorized external write must retain its receipt even if the
   // account changes libraries or loses membership while WeChat is replying.
   const check=(kind,key,actor)=>{if(kind!=='draft'||key!==id||actor!==workspace)throw new AppError('草稿操作不匹配。',403);};
   return {
    mayReturn,
    assertMaySend(){if(!mayReturn())throw new AppError('素材库权限已变化，已停止微信同步。',403);},
    get(kind,key,actor){check(kind,key,actor);return store.get(kind,key,row.workspace);},
    put(kind,key,actor,data){
     check(kind,key,actor);
     const current=store.get(kind,key,row.workspace);
     if(!current)throw new AppError('草稿不存在。',404);
     const receipt=Object.fromEntries(['status','mediaId','risks','syncedAt','syncError'].filter(field=>Object.hasOwn(data,field)).map(field=>[field,data[field]]));
     return store.put(kind,key,row.workspace,{...current,...receipt,materialWorkspace:libraryOf(row)});
    },
   };
  },
  get(kind,id,workspace){
   if(kind!=='draft')return store.get(kind,id,workspace);
   const row=rowFor.get(id);
   return readable(row,scopeFor(workspace))?JSON.parse(row.data):null;
  },
  list(kind,workspace){
   if(kind!=='draft')return store.list(kind,workspace);
   const scope=scopeFor(workspace);
   return scope.allowed?rowsFor.all().filter(row=>inSelection(row,scope)).map(row=>JSON.parse(row.data)):[];
  },
  put(kind,id,workspace,data){
   if(kind!=='draft')return store.put(kind,id,workspace,data);
   const scope=scopeFor(workspace),row=rowFor.get(id);
   if(row)assertWritable(row,scope);
   else if(!scope.allowed)throw new AppError('无权修改此素材库的草稿。',403);
   const materialWorkspace=row?libraryOf(row):data.materialWorkspace||scope.library;
   if(data.materialWorkspace&&data.materialWorkspace!==materialWorkspace||!row&&materialWorkspace!==scope.library)throw new AppError('素材库已切换，请重新打开草稿。',409);
   return store.put(kind,id,row?.workspace||workspace,{...data,materialWorkspace});
  },
  remove(kind,id,workspace){
   if(kind!=='draft')return store.remove(kind,id,workspace);
   const row=rowFor.get(id);
   const scope=scopeFor(workspace);
   if(!readable(row,scope))return false;
   assertWritable(row,scope);
   return store.remove(kind,id,row.workspace);
  },
 };
}
