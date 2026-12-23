// 1000 points de souris envoyés par Windows : combien en reçoit la page, selon l'agrandissement ?
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const s = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<body style="margin:0;height:100vh;background:#223"><script>let x=0,n=0;onmousemove=(e)=>{if(document.pointerLockElement){x+=e.movementX;n++}};let etat="";const prendre=(brut)=>document.body.requestPointerLock(brut?{unadjustedMovement:true}:{}).then(()=>etat="ok",(e)=>etat=String(e))</script>'); }).listen(8123);
const bouger = () => execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -Name S -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, System.UIntPtr e);'
for ($i = 0; $i -lt 100; $i++) { [W.S]::mouse_event(1, 10, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 8 }`]);
for (const echelle of [1, 1.25, 1.5]) {
  const n = await puppeteer.launch({ executablePath: edge, headless: false, defaultViewport: null, args: [`--force-device-scale-factor=${echelle}`, '--no-first-run', '--start-maximized'] });
  const p = (await n.pages())[0];
  console.log('version', await n.version());
  await p.goto('http://localhost:8123/');
  for (const brut of [true, false]) {
    await p.bringToFront();
    await p.evaluate((b) => { x = 0; n = 0; document.body.onclick = () => prendre(b); }, brut);
    await p.mouse.click(300, 300);
    await pause(900);
    await p.evaluate(() => { x = 0; n = 0; });
    bouger();
    await pause(500);
    console.log(`MESURE echelle=${echelle} brut=${brut}`, JSON.stringify(await p.evaluate(() => ({ x, n, etat, verrou: !!document.pointerLockElement, dpr: devicePixelRatio }))));
    await p.evaluate(() => document.exitPointerLock());
    await pause(1600);
  }
  await n.close();
}
s.close();
process.exit(0);
