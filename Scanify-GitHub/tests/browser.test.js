import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [rani,bima]=JSON.parse(readFileSync('.env.demo','utf8'));
const origin=process.env.SCANIFY_WEB_URL || 'http://127.0.0.1:3000';

async function login(page,account) {
  await page.goto(origin);
  await page.getByLabel('Alamat email').fill(account.email);
  await page.getByLabel('Kata sandi',{exact:true}).fill(account.password);
  await page.getByRole('button',{name:'Masuk',exact:true}).click();
  await page.getByRole('heading',{name:'Beranda'}).waitFor();
  await page.getByRole('heading',{name:'Ruang belajar'}).waitFor();
}

test('Browser desktop dan ponsel: kelas, editor, PDF, dan impor JSON', {timeout:90000},async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  t.after(()=>browser.close());
  const pc=await browser.newContext({viewport:{width:1366,height:920},acceptDownloads:true});
  const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const privatePage=await pc.newPage();
  const sharedPage=await phone.newPage();
  const faults=[];
  privatePage.on('pageerror',e=>faults.push(e.message));
  sharedPage.on('pageerror',e=>faults.push(e.message));
  await Promise.all([login(privatePage,rani),login(sharedPage,bima)]);
  assert.equal(await privatePage.locator('html').getAttribute('lang'),'id');
  const first=privatePage.getByRole('link',{name:/Sampling & Kuantisasi/});
  if (process.env.SCANIFY_TEST_SCREENSHOTS) await privatePage.screenshot({path:process.env.SCANIFY_TEST_SCREENSHOTS+'/beranda.png',fullPage:true});
  await first.click();
  await privatePage.getByRole('heading',{name:'Halaman catatan'}).waitFor();
  const privateUrl=privatePage.url();
  await sharedPage.goto(privateUrl);
  await sharedPage.getByRole('heading',{name:'Halaman belum dapat dibuka'}).waitFor();

  await privatePage.getByRole('button',{name:'Edit',exact:true}).click();
  const editor=privatePage.getByRole('dialog');
  await editor.getByRole('button',{name:'Putar 90°'}).click();
  await editor.getByLabel('Filter').selectOption('grayscale');
  await editor.getByRole('button',{name:'Simpan gambar'}).click();
  await privatePage.getByText('Perubahan gambar disimpan.').waitFor();

  await privatePage.getByRole('link',{name:'PDF Studio',exact:true}).click();
  await privatePage.getByRole('link',{name:/Ringkasan Praktikum Multimedia/}).click();
  await privatePage.getByRole('button',{name:'Ekspor PDF',exact:true}).click();
  const downloaded=privatePage.waitForEvent('download');
  await privatePage.getByRole('button',{name:'Buat dan unduh PDF'}).click();
  const pdf=await downloaded;
  assert.match(pdf.suggestedFilename(),/\.pdf$/);
  assert.equal(readFileSync(await pdf.path()).subarray(0,5).toString(),'%PDF-');

  await sharedPage.getByRole('button',{name:'Buka menu'}).click();
  await sharedPage.getByRole('link',{name:'Kelas Kolaborasi',exact:true}).click();
  await sharedPage.getByRole('link',{name:/Praktikum Multimedia/}).click();
  await sharedPage.getByRole('link',{name:'Model warna',exact:true}).click();
  await sharedPage.getByRole('link',{name:/Model Warna RGB/}).click();
  await sharedPage.getByRole('heading',{name:'Model Warna RGB'}).waitFor();
  assert.equal(await sharedPage.getByRole('button',{name:'Edit catatan'}).count(),0);
  const sharedUrl=sharedPage.url();
  await privatePage.goto(sharedUrl);
  await privatePage.getByRole('heading',{name:'Model Warna RGB'}).waitFor();
  const reply='Komentar sinkronisasi ' + Date.now();
  await sharedPage.getByLabel('Tambah komentar').fill(reply);
  await sharedPage.getByRole('button',{name:'Kirim',exact:true}).click();
  await privatePage.getByText(reply,{exact:true}).waitFor();
  if (process.env.SCANIFY_TEST_SCREENSHOTS) await sharedPage.screenshot({path:process.env.SCANIFY_TEST_SCREENSHOTS+'/ponsel.png',fullPage:true});
  const hasOverflow=await sharedPage.evaluate(()=>document.documentElement.scrollWidth > innerWidth);
  assert.equal(hasOverflow,false);

  await privatePage.getByRole('link',{name:'Pengaturan',exact:true}).click();
  await privatePage.getByRole('button',{name:'Impor cadangan JSON'}).click();
  const legacyKey='legacy-' + Date.now();
  const source={
    version:1,workspaces:[{id:legacyKey,name:'Mata kuliah impor uji',meeting:4,createdAt:Date.now()}],
    notes:[{id:legacyKey+'-note',workspaceId:legacyKey,title:'Catatan lama uji',data:'data:image/jpeg;base64,'+readFileSync('fixtures/graf.jpg').toString('base64'),createdAt:Date.now()}],
  };
  async function importDialog() {
    await privatePage.getByLabel('Berkas cadangan').setInputFiles({name:'scanify-uji.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(source))});
    await privatePage.getByRole('button',{name:'Periksa cadangan'}).click();
    await privatePage.getByRole('button',{name:'Impor ke akun'}).click();
    await privatePage.getByRole('dialog').waitFor({state:'hidden'});
  }
  await importDialog();
  await privatePage.getByText(/2 entri diproses/).waitFor();
  await privatePage.getByRole('button',{name:'Impor cadangan JSON'}).click();
  await importDialog();
  await privatePage.getByText(/1 sudah tersedia/).waitFor();
  await privatePage.getByRole('link',{name:'Mata Kuliah',exact:true}).click();
  await privatePage.getByRole('link',{name:/Mata kuliah impor uji/}).first().waitFor();
  await privatePage.getByRole('link',{name:/Mata kuliah impor uji/}).first().click();
  await privatePage.getByRole('button',{name:'Edit mata kuliah'}).click();
  await privatePage.getByRole('button',{name:'Hapus mata kuliah'}).click();
  await privatePage.getByRole('button',{name:'Hapus ruang'}).click();
  assert.deepEqual(faults,[]);
});
