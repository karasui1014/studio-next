// 夫婦引き継ぎ書のブラウザテスト。  node shukatsu/tests/run.mjs
// 先に python3 shukatsu/build-standalone.py で public/ を作っておく。中身はすべて架空。
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'index.html');
const PUB = path.join(HERE, '..', '..', 'public');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'hikitsugi-'));
const A = 'yama-1234', B = 'hana-5678';
let n = 0; const fails = [];
const ok = (name, cond, got) => { n++; if (!cond) fails.push(name); console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || got === undefined ? '' : '  → ' + got)); };
const noise = e => !/fonts\.g|net::ERR|status of 404 \(\)/.test(e);

const srv = http.createServer((q, r) => {
  let p = path.join(PUB, decodeURIComponent(q.url.split('?')[0]));
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!fs.existsSync(p)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.png') ? 'image/png' : 'application/json' });
  fs.createReadStream(p).pipe(r);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const U = `http://127.0.0.1:${srv.address().port}/shukatsu/`;
const br = await chromium.launch();
const errs = [];
async function open(url, opt = {}) {
  const c = await br.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, ...opt });
  await c.route(/fonts\.g/, r => r.abort());
  /* 共有ページの中と同じく、確認も印刷も効かない */
  if (opt.mock) await c.addInitScript(() => { window.confirm = () => false; window.print = () => {}; window.claude = { use: k => Promise.resolve(k === 'artifact'
    ? { publish: h => { window.__pub = h; return Promise.resolve({ version: 'v' }); } }
    : k === 'downloads' ? { save: f => { window.__file = f; return Promise.resolve({}); } } : null) }; });
  const p = await c.newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  p.on('response', r => r.status() >= 400 && errs.push(r.status() + ' ' + r.url()));
  await p.goto(url, { waitUntil: 'domcontentloaded' }); await p.locator('.lockcard, .seccard').first().waitFor();
  return p;
}
const home = p => p.locator('.seccard').first().waitFor();
async function setup(p, pass) {
  const pw = p.locator('.lockcard input[type=password]');
  await pw.nth(0).fill(pass); await pw.nth(1).fill(pass); await p.locator('#agree-lost').check();
  await p.getByRole('button', { name: 'この暗証番号にする' }).click(); await home(p);
}
async function unlock(p, pass) { await p.locator('.lockcard input[type=password]').fill(pass); await p.getByRole('button', { name: 'ひらく', exact: true }).click(); }
const edit = async p => { const b = p.locator('.topbar-in .btn[aria-pressed]'); if (await b.getAttribute('aria-pressed') !== 'true') await b.click(); };
const sec = async (p, name) => { await p.locator('.brand').click(); await p.locator('.seccard', { has: p.locator('.sec-name', { hasText: new RegExp('^' + name + '$') }) }).click(); };
const field = (p, label) => p.locator('.field', { has: p.locator('.f-label', { hasText: label }) }).first();
const menu = async (p, name) => { await p.getByRole('button', { name: 'メニュー' }).click(); await p.getByRole('button', { name }).click(); };
const ls = p => p.evaluate(() => ({ ...localStorage }));
const save = async p => { await p.getByRole('button', { name: '保存する' }).click(); await p.locator('.savebar').waitFor({ state: 'detached' }); };
const data = h => JSON.parse(h.match(/id="note-data">([\s\S]*?)<\/script>/)[1]);

console.log('\n[1] 保存のキー（消すと書いた内容が消える）');
{
  const h = fs.readFileSync(APP, 'utf8'), a = h.indexOf('var SCHEMA = [');
  const S = new Function(h.match(/var PLACES = \[[\s\S]*?\];/)[0] + h.slice(a, h.indexOf('\n];', a) + 3) + 'return SCHEMA;')();
  const have = new Set();
  S.forEach(s => s.f.forEach(f => { const k = s.id + '.' + f.k; have.add(k + ':' + f.t);
    (f.o || []).forEach(o => have.add(k + '=' + o)); (f.items || []).forEach(i => have.add(k + '#' + (i.id || i)));
    (f.c || []).forEach(c => { have.add(k + '[].' + c.k); (c.o || []).forEach(o => have.add(k + '[].' + c.k + '=' + o)); }); }));
  const lost = JSON.parse(fs.readFileSync(path.join(HERE, 'keys.json'))).filter(k => !have.has(k));
  ok('公開ずみのキー・選択肢・文言が残っている', !lost.length, lost.join(', '));
  const ids = new Set(S.map(s => s.id));
  ok('手順のリンク先の章がある', S.every(s => s.f.every(f => (f.items || []).every(i => (i.see || []).every(x => ids.has(x))))));
}

console.log('\n[2] 施錠');
let p = await open(U + 'otto/');
ok('初回は本文を出さない', await p.locator('.seccard').count() === 0 && (await p.locator('.lock-t').textContent()) === '夫の暗証番号を決める');
ok('文字も打てる入力欄', await p.locator('.lockcard input[type=password]').first().getAttribute('inputmode') !== 'numeric');
const err = async want => { await p.getByRole('button', { name: 'この暗証番号にする' }).click(); const t = await p.locator('.lockerr').textContent(); ok(want + 'を弾く', t.includes(want), t); };
const pw = p.locator('.lockcard input[type=password]');
await pw.nth(0).fill('123'); await err('4文字以上');
await pw.nth(0).fill(A); await pw.nth(1).fill('x'); await err('一致');
await pw.nth(1).fill(A); await p.locator('.lockcard input[type=text]').fill('番号は' + A); await err('ヒント');
await p.locator('.lockcard input[type=text]').fill('いつもの'); await err('チェック');
await setup(p, A);
await edit(p); await p.locator('#owner-in').fill('山田太郎');
await sec(p, 'わたしのこと'); await field(p, '本籍地').locator('.in').fill('架空県テスト市1番地');
await save(p);
let st = await ls(p), all = JSON.stringify(st);
ok('本文も番号も平文で残らない', !all.includes('テスト市') && !all.includes(A));
ok('名前だけは平文', st['endingnote.v1.otto.label'] === '山田太郎');
await p.reload({ waitUntil: 'domcontentloaded' }); await home(p); ok('同じタブの再読み込みは開いたまま', true);
await p.evaluate(() => { const k = 'endingnote.v1.otto.sk', o = JSON.parse(sessionStorage[k]); o.until = 1; sessionStorage[k] = JSON.stringify(o); });
await p.reload({ waitUntil: 'domcontentloaded' }); await p.locator('.lockcard').waitFor();
ok('1時間過ぎた鍵では開かない', (await p.locator('.lock-hint').textContent()).includes('いつもの'));
await unlock(p, 'wrong'); await p.locator('.lockerr:visible').waitFor(); ok('違う番号では開かない', await p.locator('.seccard').count() === 0);
await unlock(p, A); await home(p);
await edit(p); await sec(p, 'わたしのこと'); await field(p, '氏名').locator('.in').fill('山田 太郎');
await p.getByRole('button', { name: '鍵をかける' }).click();
ok('施錠で本文が消える', !(await p.locator('body').innerText()).includes('テスト市'));
await unlock(p, A); await home(p); await sec(p, 'わたしのこと');
ok('打った直後に施錠しても残る', await field(p, '氏名').locator('.in').inputValue() === '山田 太郎');

console.log('\n[3] ふたりぶん（公開版）');
await menu(p, /別の人の引き継ぎ書をひらく/);
await p.locator('.who').nth(1).click(); ok('相手は初回画面', (await p.locator('.lock-t').textContent()) === '妻の暗証番号を決める');
await setup(p, B); ok('相手の中身は空', (await p.locator('.cover-title').textContent()) === '妻の引き継ぎ書');
await p.getByRole('button', { name: '鍵をかける' }).click(); await p.locator('.who').first().click();
await unlock(p, B); await p.locator('.lockerr:visible').waitFor(); ok('相手の番号では開かない', await p.locator('.seccard').count() === 0);
await unlock(p, A); await home(p);
const q = await open(U + 'tsuma/'); ok('人ごとのURLはその人から', (await q.locator('.who.on .who-n').textContent()) === '妻'); await q.context().close();

console.log('\n[4] 手順と期限');
await sec(p, 'そのときの手順');
await p.locator('#died-in').fill('2026-10-31');
const badge = id => p.locator(`#g-${id} .badge.due`).last().textContent();
const has = async (id, t) => { const b = await badge(id); ok(`${id} は ${t}`, b.includes(t), b); };
await has('a3', '11月6日(金)'); await has('a5', '11月13日(金)'); await has('a10', '1月31日'); await has('a11', '2月28日'); await has('a12', '8月31日'); await has('a13', '2029年10月31日');
await p.locator('#g-a4 .gopen').click(); await p.locator('#g-a4 .gcheck').click();
ok('済をつけても閉じない', await p.locator('#g-a4 .gbody').isVisible() && await p.locator('#g-a4').getAttribute('data-done') === '1');
await p.locator('#g-a4 .gsee .qchip').first().click(); ok('手順から章へ飛べる', (await p.locator('.sec-title').textContent()).includes('お金のこと'));
await p.locator('.brand').click();
const nd = await p.locator('.nd').allTextContents(); ok('表紙に次の期限が3つ', nd.length === 3 && nd[0].includes('死亡届') && !nd.join().includes('年金を止める'), nd.join(' | '));
await p.locator('.nd').first().click(); ok('期限からその手順が開く', await p.locator('#g-a3 .gbody').isVisible());

console.log('\n[5] 読む・渡す・消す（公開版）');
await p.locator('.topbar-in .btn[aria-pressed]').click(); await sec(p, 'わたしのこと');
ok('読むときは空欄を並べない', await p.locator('.f-empty').count() === 0 && (await field(p, 'まだ書いていない項目').textContent()).includes('血液型'));
await sec(p, 'ペット'); await p.getByRole('button', { name: 'この章を書く' }).click(); ok('その場で書きはじめられる', await p.getByRole('button', { name: /ペットを追加/ }).isVisible());
await menu(p, /パートナーに渡す/); ok('URLでは渡らないと伝える', (await p.locator('body').innerText()).includes('相手のスマホには空の引き継ぎ書が開く'));
const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'バックアップを保存する' }).last().click()]);
const bak = path.join(TMP, 'b.json'); await dl.saveAs(bak); ok('バックアップがファイルで出る', JSON.parse(fs.readFileSync(bak)).d.basic.name === '山田 太郎');
const box = p.locator('.sheet[aria-label="たしかめて"]');
const load = async f => { await p.getByRole('button', { name: 'メニュー' }).click(); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: /バックアップから読み込む/ }).click()]); await fc.setFiles(f); const said = await box.innerText(); await box.getByRole('button', { name: '置きかえる' }).click(); await p.locator('.toast', { hasText: '読み込んだ' }).waitFor(); return said; };
const evil = path.join(TMP, 'e.json'); fs.writeFileSync(evil, '{"v":1,"owner":"<img src=x onerror=window.__x=1>","d":{"__proto__":{"bad":1},"basic":{"name":"<img src=x onerror=window.__x=1>","nope":"x"}}}');
const said = await load(evil);
ok('誰のものを置きかえるか聞く', said.includes('いま開いている「山田太郎」'), said);
ok('取り込みで汚染・実行されない', await p.evaluate(() => ({}).bad === undefined && window.__x === undefined));
await p.reload({ waitUntil: 'domcontentloaded' }); await home(p);
await load(bak); await p.locator('.cover-title', { hasText: '山田太郎' }).waitFor(); ok('バックアップから元に戻せる', true);
await edit(p); await sec(p, 'デジタルのこと'); const sf = field(p, 'スマートフォン');
await sf.locator('.in').fill('暗証番号：1234'); ok('番号そのものを注意する', await sf.locator('.secret').isVisible());
await sf.locator('.in').fill('暗証番号は金庫の封筒の中'); ok('ありかなら注意しない', !(await sf.locator('.secret').isVisible()));
await menu(p, /この端末から消す/); ok('全部消えると断る', (await box.innerText()).includes('二度と元に戻せません'));
await box.getByRole('button', { name: 'やめる' }).click(); ok('やめれば消えない', !!(await ls(p))['endingnote.v1.otto.vault']);
await menu(p, /この端末から消す/); await box.getByRole('button', { name: 'すべて消す' }).click(); await p.locator('.lockcard').waitFor(); st = await ls(p);
ok('消すのは開いている人だけ', !st['endingnote.v1.otto.vault'] && !!st['endingnote.v1.tsuma.vault']);
ok('消したあとは初回に戻る', (await p.locator('.lock-t').textContent()).includes('決める'));
await p.context().close();

console.log('\n[6] 共有版（自分自身を公開し直す）');
const wrap = path.join(TMP, 'a.html'); fs.writeFileSync(wrap, '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>img{max-width:100%}</style></head><body>' + fs.readFileSync(APP, 'utf8') + '</body></html>');
const strip = h => h.replace(/(id="note-data">)[\s\S]*?(<\/script>)/, '$1$2');
p = await open('file://' + wrap, { mock: 1 }); await setup(p, A); await edit(p); await p.locator('#owner-in').fill('山田太郎');
await p.getByRole('button', { name: '保存する' }).click(); await p.waitForFunction(() => window.__pub);
const pubA = await p.evaluate(() => window.__pub); await p.context().close();
ok('完全なHTMLで公開される', pubA.startsWith('<!doctype html>') && (pubA.match(/id="app-js"/g) || []).length === 1 + (fs.readFileSync(APP, 'utf8').match(/id="app-js"/g).length - 1));
const fa = path.join(TMP, 'pa.html'); fs.writeFileSync(fa, pubA);
p = await open('file://' + fa, { mock: 1 }); await p.locator('.who').nth(1).click(); await setup(p, B); await edit(p); await p.locator('#owner-in').fill('山田花子');
await p.getByRole('button', { name: '保存する' }).click(); await p.waitForFunction(() => window.__pub);
const pubB = await p.evaluate(() => window.__pub); await p.context().close();
ok('相手の金庫を1バイトも変えない', JSON.stringify(data(pubA).notes.otto) === JSON.stringify(data(pubB).notes.otto) && !!data(pubB).notes.tsuma);
ok('データ以外は同じまま', strip(pubA) === strip(pubB)); ok('公開HTMLに平文が無い', !pubB.includes('山田'));
const fb = path.join(TMP, 'pb.html'); fs.writeFileSync(fb, pubB);
p = await open('file://' + fb, { mock: 1 }); await unlock(p, A); await p.locator('.cover-title', { hasText: '山田太郎' }).waitFor(); ok('自分の番号で開き直せる', true);
ok('開いただけでは未保存にならない', await p.locator('.savebar').count() === 0);
await edit(p); await sec(p, 'わたしのこと'); await field(p, '氏名').locator('.in').fill('山田 太郎'); await p.waitForFunction(at => JSON.parse(localStorage['endingnote.v1.otto.vault'] || '{"at":0}').at > at, data(pubB).notes.otto.at);
p.on('dialog', d => d.accept());
await p.reload({ waitUntil: 'domcontentloaded' }); await home(p);
await p.locator('.savebar').waitFor({ timeout: 4000 }).then(() => ok('公開していない下書きに気づける', true), () => ok('公開していない下書きに気づける', false));
await p.getByRole('button', { name: '元にもどす' }).click(); await p.locator('.sheet').getByRole('button', { name: '元にもどす' }).click(); await sec(p, 'わたしのこと');
ok('元にもどすと公開ぶんに戻る', await field(p, '氏名').locator('.in').inputValue() === '');
await sec(p, 'ペット'); await p.getByRole('button', { name: /ペットを追加/ }).click(); await p.locator('.row .in').first().fill('ポチ<b>');
await menu(p, /全文を表示/); await p.getByRole('button', { name: '全文を印刷用に保存する' }).click(); const pf = await p.waitForFunction(() => window.__file).then(h => h.jsonValue());
ok('共有版でも印刷用に保存できる', pf.filename.endsWith('.html') && pf.data.includes('ポチ&lt;b&gt;') && !pf.data.includes('<script'));
await sec(p, 'ペット'); await p.locator('.row .del').click(); await p.locator('.sheet').getByRole('button', { name: '削除する' }).click(); ok('共有版でも行を消せる', await p.locator('.row').count() === 0);
await p.context().close();

console.log('\n[7] 生成物と表示');
for (const f of ['', 'otto/', 'tsuma/']) { const h = fs.readFileSync(path.join(PUB, 'shukatsu', f, 'index.html'), 'utf8');
  ok(`公開ページは空（/${f}）`, h.includes('id="note-data">{"v":1}</script>')); }
/* 絵の縦横比も見る。注意書きの顔が、長い文に押されて細くつぶれていたことがある */
const squashed = p => p.evaluate(async () => { const im = [...document.images]; await Promise.all(im.map(i => i.decode().catch(() => {})));
  return im.filter(i => i.offsetParent).map(i => { const r = i.getBoundingClientRect(); return Math.round(100 * r.width / r.height / (i.naturalWidth / i.naturalHeight)); }).filter(k => Math.abs(k - 100) > 3); });
await Promise.all([['公開版', U, 320, 'light'], ['公開版', U, 390, 'dark'], ['公開版', U, 1280, 'light'], ['共有版', 'file://' + wrap, 390, 'light']].map(async ([v, url, width, colorScheme]) => {
  const p = await open(url, { colorScheme, viewport: { width, height: 844 }, mock: v === '共有版' }), wide = [], thin = [];
  const look = async nm => { if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) wide.push(nm); const k = await squashed(p); if (k.length) thin.push(nm + ' 幅' + k + '%'); };
  await look('鍵'); await setup(p, A); await edit(p); await look('表紙');
  const names = await p.locator('.sec-name').allTextContents();
  for (const nm of names) { await sec(p, nm); if (nm === 'そのときの手順') await p.locator('#died-in').fill('2026-12-20');
    await p.evaluate(() => document.querySelectorAll('.gopen').forEach(g => g.click())); await look(nm); }
  await p.locator('.brand').click(); await p.getByRole('button', { name: '聞き込みモードで書く' }).click(); await look('聞き込み');
  ok(`横にはみ出さない（${v} ${width}px ${colorScheme}・${names.length}章）`, !wide.length, wide.join());
  ok(`絵がつぶれない（${v} ${width}px）`, !thin.length, thin.join(' | ')); await p.context().close();
}));
ok('エラーなし', !errs.filter(noise).length, errs.filter(noise).join(' | '));

await br.close(); srv.close(); fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${n}件` + (fails.length ? `、落ちた ${fails.length}件: ${fails.join(' / ')}` : '、すべて通りました'));
process.exit(fails.length ? 1 : 0);
