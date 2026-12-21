import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

if (!process.env.SCANIFY_ANON_KEY) process.loadEnvFile('.env.stack');
const api=process.env.SCANIFY_API_URL || 'http://127.0.0.1:54321';
const anon=process.env.SCANIFY_ANON_KEY;
const flags={auth:{persistSession:false,autoRefreshToken:false}};
const admin=createClient(api,process.env.SCANIFY_SERVICE_ROLE_KEY,flags);
const secret=()=>randomBytes(16).toString('base64url')+'9xA';
async function ok(request) {
  const {data,error}=await request;
  if (error) throw Error(JSON.stringify(error));
  return data;
}
const add=(client,t,row)=>ok(client.from(t).insert(row).select().single());
const rpc=(client,n,args)=>ok(client.rpc(n,args));
const rows=(client,t,id)=>ok(client.from(t).select('id').eq('id',id));
const sleep=(ms)=>new Promise(resolve=>setTimeout(resolve,ms));
async function poll(fn,timeout=12000) {
  const until=Date.now()+timeout;
  while (Date.now()<until) {
    const value=await fn();
    if (value) return value;
    await sleep(300);
  }
  throw Error('Timed out waiting for a backend event');
}
async function mail(email,type) {
  return poll(async()=>{
    const list=await fetch('http://127.0.0.1:54324/api/v1/messages?limit=30').then(r=>r.json());
    for (const row of list.messages || []) {
      if (row.To?.some(item=>item.Address===email)) {
        const item=await fetch('http://127.0.0.1:54324/api/v1/message/' + row.ID).then(r=>r.json());
        const match=(item.HTML||'').replaceAll('&amp;','&').match(/token_hash=([a-zA-Z0-9_-]+)&type=(email|recovery)/);
        if (match?.[2]===type) return match[1];
      }
    }
    return null;
  });
}
async function request(person,operation,body,headers={}) {
  return fetch(api+'/functions/v1/scanify/'+operation,{
    method:'POST',headers:{ authorization:'Bearer '+person.token,...headers },body,
  });
}
async function file(person,bucket,filename) {
  const response=await request(person,'upload',readFileSync(filename),{'content-type':'image/jpeg','x-scanify-bucket':bucket});
  const result=await response.json();
  assert.equal(response.status,200,JSON.stringify(result));
  return result.path;
}

test('Auth, PostgreSQL RLS, storage, invitations, Realtime and ownership transfer', { timeout:75000 }, async t=>{
  const suffix=Date.now();
  const users=[];
  const channels=[];
  t.after(async()=>{
    for (const [client,channel] of channels) await client.removeChannel(channel);
    for (const user of users.reverse()) await admin.auth.admin.deleteUser(user.id);
  });
  async function provision(name,verify=false) {
    const c=createClient(api,anon,flags);
    const email='scanify-'+name+'-'+suffix+'@example.com', pwd=secret();
    let user;
    if (verify) {
      const signup=await ok(c.auth.signUp({email,password:pwd,options:{data:{full_name:name}}}));
      assert.equal(signup.session,null);
      assert.match((await c.auth.signInWithPassword({email,password:pwd})).error.message,/not confirmed/i);
      const token_hash=await mail(email,'email');
      user=(await ok(c.auth.verifyOtp({token_hash,type:'email'}))).user;
    } else {
      user=(await ok(admin.auth.admin.createUser({email,password:pwd,email_confirm:true,user_metadata:{full_name:name}}))).user;
    }
    const {session}=await ok(c.auth.signInWithPassword({email,password:pwd}));
    const person={c,email,pwd,id:user.id,token:session.access_token};
    users.push(person);
    return person;
  }
  const a=await provision('pemilik',true), b=await provision('anggota'), outsider=await provision('orang-luar');
  const anonymous=createClient(api,anon,flags);
  assert.ok((await anonymous.from('courses').select('*')).error);
  assert.equal((await ok(a.c.from('profiles').select('full_name').eq('id',a.id).single())).full_name,'pemilik');
  const course=await add(a.c,'courses',{name:'Mata kuliah pribadi'});
  const m=await add(a.c,'meetings',{course_id:course.id,title:'Pribadi',meeting_number:1});
  const n=await add(a.c,'notes',{meeting_id:m.id,title:'Catatan pribadi',status:'ready'});
  assert.deepEqual(await rows(b.c,'courses',course.id),[]);
  assert.deepEqual(await rows(b.c,'notes',n.id),[]);
  assert.ok((await b.c.from('notes').insert({meeting_id:m.id,title:'Ini harus ditolak'})).error);
  const rejected=await request(a,'upload','berkas palsu',{'content-type':'image/jpeg','x-scanify-bucket':'original-scans'});
  assert.equal(rejected.status,400);
  await rejected.text();
  const original=await file(a,'original-scans','fixtures/sampling.jpg');
  const processed=await file(a,'processed-scans','fixtures/sampling.jpg');
  const thumb=await file(a,'thumbnails','fixtures/sampling-mini.jpg');
  const p=await rpc(a.c,'save_note_page',{
    p_note:n.id,p_page:null,p_version:null,p_original:original,p_processed:processed,p_thumbnail:thumb,
    p_width:950,p_height:1160,p_quality:83,p_rotation:0,p_filter:'original',p_settings:{},
  });
  const signed=await ok(a.c.storage.from('processed-scans').createSignedUrl(processed,120));
  const fileResponse=await fetch(signed.signedUrl);
  assert.equal(fileResponse.status,200);
  assert.equal((await fileResponse.arrayBuffer()).byteLength,readFileSync('fixtures/sampling.jpg').length);
  assert.ok((await b.c.storage.from('processed-scans').createSignedUrl(processed,60)).error);
  assert.ok((await a.c.storage.from('processed-scans').upload('langsung.jpg',readFileSync('fixtures/sampling.jpg'),{contentType:'image/jpeg'})).error);
  const room=await rpc(a.c,'create_classroom',{p_name:'Praktikum'});
  const meeting=await add(a.c,'meetings',{classroom_id:room.id,title:'Pengantar',meeting_number:1});
  const [invite]=await rpc(a.c,'make_invite',{p_room:room.id,p_hours:4,p_max_uses:1});
  assert.deepEqual(await rows(b.c,'classrooms',room.id),[]);
  assert.ok((await b.c.from('classroom_members').insert({classroom_id:room.id,user_id:b.id,role:'owner'})).error);
  assert.ok((await a.c.from('classroom_invites').select('code_hash').eq('id',invite.id)).error);
  const joins=await Promise.all(Array.from({length:2},()=>rpc(b.c,'redeem_invite',{p_code:invite.code})));
  assert.equal(joins[0].classroom_id,room.id);
  assert.equal(joins[1].classroom_id,room.id);
  assert.ok((await rpc(outsider.c,'redeem_invite',{p_code:invite.code})).error);
  assert.equal((await ok(a.c.from('classroom_invites').select('usage_count').eq('id',invite.id).single())).usage_count,1);
  assert.ok((await b.c.rpc('set_member_role',{p_room:room.id,p_person:b.id,p_role:'admin'})).error);
  let realtime=0;
  const channel=b.c.channel('scanify:class:'+room.id,{config:{private:true}});
  channels.push([b.c,channel]);
  await new Promise((resolve,reject)=>channel.on('broadcast',{event:'ubah'},()=>realtime++).subscribe((status,error)=>{
    if (status==='SUBSCRIBED') resolve();
    if (status==='CHANNEL_ERROR' || status==='TIMED_OUT') reject(error || Error(status));
  }));
  const shared=await add(a.c,'notes',{meeting_id:meeting.id,title:'Catatan kelas'});
  await poll(()=>realtime);
  assert.equal((await rows(b.c,'notes',shared.id)).length,1);
  assert.deepEqual(await rows(outsider.c,'notes',shared.id),[]);
  const project=await add(a.c,'pdf_projects',{classroom_id:room.id,title:'Proyek kelas'});
  assert.ok((await a.c.rpc('save_pdf_project',{
    p_project:project.id,p_version:1,p_title:project.title,p_page_size:'a4',p_orientation:'portrait',p_margin:10,p_quality:82,p_pages:[p.id],
  })).error);
  assert.deepEqual(await rows(b.c,'notifications',p.id),[]);
  await add(b.c,'comments',{note_id:shared.id,content:'Catatan bersama terbaca.'});
  const answer=await ok(a.c.from('notifications').select('id').eq('reference_id',shared.id));
  assert.ok(answer.length);
  assert.deepEqual(await rows(outsider.c,'notifications',answer[0].id),[]);
  await rpc(a.c,'set_member_role',{p_room:room.id,p_person:b.id,p_role:'viewer'});
  assert.ok((await b.c.from('comments').insert({note_id:shared.id,content:'Akses harus ditolak'})).error);
  assert.deepEqual(await rows(b.c,'notes',shared.id),[{id:shared.id}]);
  const newer=await rpc(a.c,'update_note',{p_id:shared.id,p_version:shared.version,p_title:'Pembaruan',p_description:null});
  assert.equal(newer.version,shared.version+1);
  assert.ok((await a.c.rpc('update_note',{p_id:shared.id,p_version:shared.version,p_title:'Versi basi',p_description:null})).error);
  await rpc(a.c,'set_member_role',{p_room:room.id,p_person:b.id,p_role:null});
  assert.deepEqual(await rows(b.c,'notes',shared.id),[]);
  const again=await rpc(a.c,'make_invite',{p_room:room.id,p_hours:4,p_max_uses:4});
  await rpc(a.c,'revoke_invite',{p_id:again[0].id});
  assert.ok((await rpc(b.c,'redeem_invite',{p_code:again[0].code})).error);
  const newInvite=await rpc(a.c,'make_invite',{p_room:room.id,p_hours:4,p_max_uses:3});
  await rpc(b.c,'redeem_invite',{p_code:newInvite[0].code});

  const recover=createClient(api,anon,flags);
  await ok(recover.auth.resetPasswordForEmail(outsider.email,{redirectTo:'http://localhost:3000'}));
  const token_hash=await mail(outsider.email,'recovery');
  await ok(recover.auth.verifyOtp({token_hash,type:'recovery'}));
  await ok(recover.auth.updateUser({password:secret()}));

  await rpc(a.c,'transfer_classroom',{p_room:room.id,p_person:b.id});
  assert.equal((await ok(b.c.from('classrooms').select('owner_id').eq('id',room.id).single())).owner_id,b.id);
  assert.deepEqual(await rows(b.c,'notes',shared.id),[{id:shared.id}]);
});
