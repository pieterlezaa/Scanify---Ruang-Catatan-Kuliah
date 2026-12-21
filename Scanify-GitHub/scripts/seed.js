import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

process.loadEnvFile('.env.stack');
const url = 'http://127.0.0.1:54321';
const key = process.env.SCANIFY_ANON_KEY;
const admin = createClient(url,process.env.SCANIFY_SERVICE_ROLE_KEY,{ auth:{ persistSession:false,autoRefreshToken:false } });
const credentialsPath = '.env.demo';
const accountList = [
  { email:'rani@scanify.test', name:'Rani Pratama' },
  { email:'bima@scanify.test', name:'Bima Putra' },
].map(user=>({ ...user,password:randomBytes(15).toString('base64url') + '9aA' }));
const reused = existsSync(credentialsPath);
const accounts = reused ? JSON.parse(readFileSync(credentialsPath,'utf8')) : accountList;

async function get(result) {
  const {data,error}=await result;
  if (error) throw Error(error.message);
  return data;
}
async function user(account) {
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  return { client,session:(await get(client.auth.signInWithPassword(account))).session };
}
const add = (client,table,row)=>get(client.from(table).insert(row).select().single());
const rpc = (client,name,args)=>get(client.rpc(name,args));
async function loadScans(person,meeting,title,slug) {
  const n=await add(person.client,'notes',{meeting_id:meeting,title,status:'ready'});
  const uploads = [
    ['original-scans','original'],['processed-scans','processed'],['thumbnails','thumbnail'],
  ];
  const result={};
  for (const [bucket,type] of uploads) {
    const input=readFileSync('fixtures/' + slug + (type==='thumbnail' ? '-mini' : '') + '.jpg');
    const response=await fetch(url+'/functions/v1/scanify/upload',{
      method:'POST',headers:{ authorization:'Bearer '+person.session.access_token,'content-type':'image/jpeg','x-scanify-bucket':bucket },body:input,
    });
    const out=await response.json();
    if (!response.ok) throw Error(out.error);
    result['p_'+type]=out.path;
  }
  return rpc(person.client,'save_note_page',{
    ...result,p_note:n.id,p_page:null,p_version:null,p_width:950,p_height:1160,
    p_quality:83,p_rotation:0,p_filter:'original',p_settings:{quality:83},
  });
}
if (!reused) {
  for (const account of accounts) {
    await get(admin.auth.admin.createUser({email:account.email,password:account.password,email_confirm:true,user_metadata:{full_name:account.name}}));
  }
  writeFileSync(credentialsPath,JSON.stringify(accounts),{mode:0o600});
}
const owner=await user(accounts[0]), member=await user(accounts[1]);
const existing=await get(owner.client.from('courses').select('id').eq('name','Sistem Multimedia').limit(1).maybeSingle());
if (!existing) {
  const course=await add(owner.client,'courses',{ name:'Sistem Multimedia',course_code:'MM201',lecturer:'Ibu Dewi',description:'Dasar pengolahan media digital.' });
  const course2=await add(owner.client,'courses',{ name:'Struktur Data',course_code:'IF204',lecturer:'Bapak Adi',description:'Representasi data, graf, dan penelusuran.' });
  const meeting=await add(owner.client,'meetings',{course_id:course.id,title:'Sampling dan kuantisasi',meeting_number:3});
  const other=await add(owner.client,'meetings',{course_id:course2.id,title:'Pengantar graf',meeting_number:5});
  await loadScans(owner,meeting.id,'Sampling & Kuantisasi','sampling');
  await loadScans(owner,other.id,'Pengantar Graf','graf');
  const room=await rpc(owner.client,'create_classroom',{p_name:'Praktikum Multimedia',p_course_code:'MM201-L',p_description:'Ruang berbagi catatan dan membahas praktik pengolahan media.'});
  const [invite]=await rpc(owner.client,'make_invite',{p_room:room.id,p_hours:72,p_max_uses:5});
  const joined=await rpc(member.client,'redeem_invite',{p_code:invite.code});
  if (joined.error) throw Error(joined.error);
  await rpc(owner.client,'revoke_invite',{p_id:invite.id});
  const shared=await add(owner.client,'meetings',{classroom_id:room.id,title:'Model warna',meeting_number:1});
  const page=await loadScans(owner,shared.id,'Model Warna RGB','warna');
  await add(member.client,'comments',{note_id:page.note_id,content:'Aku sudah menambahkan poin tentang kedalaman bit di catatan pribadi. Terima kasih untuk ringkasannya!'});
  const project=await add(owner.client,'pdf_projects',{classroom_id:room.id,title:'Ringkasan Praktikum Multimedia'});
  await rpc(owner.client,'save_pdf_project',{p_project:project.id,p_version:1,p_title:project.title,p_page_size:'a4',p_orientation:'portrait',p_margin:10,p_quality:82,p_pages:[page.id]});
}
console.log('Data contoh Scanify siap. Kredensial lokal tersedia di .env.demo.');
