// Dead Ground – Oberfläche: Laden, Hauptmenü, Einstellungen, Waffen/Skins, HUD, Pause, Spielende, Tasten-Editor
import { THREE, G, persist, clamp, DEFAULT_SETTINGS } from './core.js';
import { I, enableGyro, setEditMode, scaleBtn, toggleHideBtn, resetLayout, alphaBtn, resetBtn, btnName, btnInfo, selectBtn, placeButtons, releaseAll, BTN_DEFS, lastEdited } from './input.js';

const $ = s => document.querySelector(s);
const ui = document.getElementById('ui');
let mod = {}; // später geladene Module (Zyklen vermeiden)
export function bindModules(m) { mod = m; }

const CSS = `
#ui{position:absolute;inset:0;pointer-events:none;z-index:6;font-family:-apple-system,"Segoe UI",Roboto,sans-serif}
#ui *{box-sizing:border-box}
#ui.panelOpen #hud{visibility:hidden}
.scr{position:absolute;inset:0;display:none;pointer-events:auto}
.scr.on{display:flex}
.title{font-family:Impact,"Arial Black",sans-serif;letter-spacing:.06em;color:#e9e1cf;text-shadow:0 0 18px rgba(255,60,30,.35),0 3px 0 #2a0b06}
/* Laden */
#load{flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 60%,#2a1410 0%,#0a0807 60%,#000 100%)}
#load .title{font-size:min(calc(15 * var(--vh)),calc(13 * var(--vw)));line-height:.9;text-align:center}
#load .title span{display:block;font-size:.32em;letter-spacing:.5em;color:#b33;margin-top:.4em;text-shadow:none}
.bar{width:min(calc(52 * var(--vw)),520px);height:6px;background:#221a16;margin-top:calc(5 * var(--vh));border-radius:3px;overflow:hidden;box-shadow:inset 0 0 0 1px #3a2a22}
.bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#7a1810,#e0502a);transition:width .2s}
#loadTip{margin-top:calc(2.5 * var(--vh));color:#a89a88;font-size:max(12px,calc(2.2 * var(--vh)));height:calc(3 * var(--vh));text-align:center;padding:0 calc(5 * var(--vw))}
#tapStart{margin-top:calc(3 * var(--vh));color:#f0e6d0;font-size:max(15px,calc(3.2 * var(--vh)));letter-spacing:.3em;opacity:0;animation:pulse 1.6s infinite}
#load.ready #tapStart{opacity:1}
@keyframes pulse{50%{opacity:.35}}
#loadErr{color:#f66;margin-top:calc(2 * var(--vh));font-size:13px}
/* Menü */
#menu{background:linear-gradient(90deg,rgba(0,0,0,.82) 0%,rgba(0,0,0,.35) 45%,rgba(0,0,0,0) 70%)}
#menu .col{display:flex;flex-direction:column;justify-content:center;padding-left:calc(6 * var(--vw));gap:calc(1.4 * var(--vh));width:46%}
#menu .title{font-size:min(calc(12 * var(--vh)),calc(8 * var(--vw)));line-height:.9;margin-bottom:calc(2 * var(--vh))}
#menu .title small{display:block;font-size:.26em;letter-spacing:.45em;color:#c33;text-shadow:none;margin-top:.5em}
.mb{pointer-events:auto;background:linear-gradient(90deg,rgba(40,20,14,.85),rgba(40,20,14,0));border:none;border-left:3px solid #8a2a1a;color:#eae2d0;text-align:left;font:600 max(14px,calc(3.1 * var(--vh)))/1 -apple-system,"Segoe UI",sans-serif;letter-spacing:.12em;padding:calc(1.5 * var(--vh)) calc(2 * var(--vw));text-transform:uppercase;cursor:pointer;transition:all .15s}
.mb:active,.mb:hover{border-left-color:#ff5a30;background:linear-gradient(90deg,rgba(120,30,16,.9),rgba(40,20,14,0));padding-left:calc(2.8 * var(--vw))}
.mb small{display:block;font-size:.55em;letter-spacing:.08em;color:#b9a68e;margin-top:calc(.5 * var(--vh));text-transform:none;font-weight:400}
#menu .ver{position:absolute;right:calc(2 * var(--vw));bottom:calc(2 * var(--vh));color:#776;font-size:11px}
#menu .prof{position:absolute;right:calc(3 * var(--vw));top:calc(3 * var(--vh));text-align:right;color:#d8ccb4;font-size:max(12px,calc(2.4 * var(--vh)))}
#menu .prof b{font-size:1.6em;color:#ffb070}
.xpb{width:calc(24 * var(--vw));height:5px;background:#2a2420;margin-top:calc(1 * var(--vh));margin-left:auto;border-radius:3px;overflow:hidden}.xpb i{display:block;height:100%;background:#e08a3a}
/* Panel */
.panel{position:absolute;inset:calc(4 * var(--vh)) calc(4 * var(--vw));background:rgba(12,10,9,.94);border:1px solid #3a2c24;box-shadow:0 0 40px #000;display:flex;flex-direction:column;color:#e4dccb;pointer-events:auto}
.panel h2{margin:0;padding:calc(2 * var(--vh)) calc(3 * var(--vw)) calc(1 * var(--vh));font:400 max(18px,calc(4.5 * var(--vh)))/1 Impact,"Arial Black",sans-serif;letter-spacing:.08em;color:#efe5d0}
.tabs{display:flex;gap:calc(1 * var(--vw));padding:0 calc(3 * var(--vw));border-bottom:1px solid #3a2c24;flex-wrap:wrap}
.tab{padding:calc(1.2 * var(--vh)) calc(1.6 * var(--vw));background:none;border:none;color:#a99;font:600 max(12px,calc(2.4 * var(--vh))) sans-serif;letter-spacing:.1em;text-transform:uppercase;cursor:pointer;border-bottom:2px solid transparent}
.tab.on{color:#fff;border-bottom-color:#e0502a}
.pbody{flex:1;overflow:auto;padding:calc(2 * var(--vh)) calc(3 * var(--vw));-webkit-overflow-scrolling:touch;touch-action:pan-y}
.pfoot{padding:calc(1.5 * var(--vh)) calc(3 * var(--vw));border-top:1px solid #3a2c24;display:flex;gap:calc(1.5 * var(--vw));justify-content:flex-end}
.btn{pointer-events:auto;background:#3a1a12;border:1px solid #8a3a22;color:#f2e8d6;font:600 max(13px,calc(2.5 * var(--vh))) sans-serif;padding:calc(1.2 * var(--vh)) calc(2.4 * var(--vw));letter-spacing:.08em;text-transform:uppercase;cursor:pointer;border-radius:2px}
.btn.alt{background:#1d1a18;border-color:#4a3e36}
.btn:active{filter:brightness(1.4)}
.row{display:flex;align-items:center;justify-content:space-between;gap:calc(2 * var(--vw));padding:calc(1.1 * var(--vh)) 0;border-bottom:1px solid #221c18;font-size:max(13px,calc(2.5 * var(--vh)))}
.row label{flex:1}.row .v{min-width:calc(7 * var(--vw));text-align:right;color:#ffb070;font-variant-numeric:tabular-nums}
.seg{display:flex;gap:4px}.seg button{background:#1d1a18;border:1px solid #4a3e36;color:#ccc;padding:calc(.9 * var(--vh)) calc(1.4 * var(--vw));font:600 max(12px,calc(2.2 * var(--vh))) sans-serif;cursor:pointer}.seg button.on{background:#7a2414;border-color:#e0502a;color:#fff}
input[type=range]{width:calc(26 * var(--vw));accent-color:#e0502a;height:28px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(max(150px,calc(22 * var(--vw))),1fr));gap:calc(1.2 * var(--vh)) calc(1.2 * var(--vw))}
.card{background:#1a1613;border:1px solid #3a2c24;padding:calc(1.4 * var(--vh)) calc(1.2 * var(--vw));cursor:pointer;position:relative}
.card.sel{border-color:#e0502a;box-shadow:0 0 0 1px #e0502a inset}
.card b{display:block;font-size:max(13px,calc(2.5 * var(--vh)));margin-bottom:calc(.6 * var(--vh))}
.card .s{font-size:max(11px,calc(2 * var(--vh)));color:#a99a88;line-height:1.5}
.card.lock{opacity:.45}.card .lk{position:absolute;right:calc(1 * var(--vw));top:calc(1 * var(--vh));color:#e88;font-size:max(11px,calc(1.9 * var(--vh)))}
.statb{height:5px;background:#2a2420;margin:calc(.3 * var(--vh)) 0 calc(.8 * var(--vh))}.statb i{display:block;height:100%;background:#c8643a}
.wpanel{background:linear-gradient(90deg,rgba(12,10,9,.96) 52%,rgba(12,10,9,.55) 62%,rgba(12,10,9,.3))}
.split{display:flex;gap:calc(2 * var(--vw));height:100%}.split>.l{flex:1;overflow:auto;touch-action:pan-y}.split>.r{width:40%;display:flex;flex-direction:column;justify-content:flex-end;color:#ddd;font-size:max(12px,calc(2.3 * var(--vh)))}
.info p{margin:calc(.6 * var(--vh)) 0 calc(1.4 * var(--vh));line-height:1.5;font-size:max(13px,calc(2.4 * var(--vh)));color:#d4cab8}.info h3{margin:calc(2 * var(--vh)) 0 calc(.5 * var(--vh));color:#ffb070;font-size:max(14px,calc(2.8 * var(--vh)))}
/* HUD */
#hud{display:none;position:absolute;inset:0;pointer-events:none;color:#f2ead8;text-shadow:0 1px 3px #000,0 0 8px rgba(0,0,0,.6)}
#hud.on{display:block}
#hud,#menu .col{--sa:max(env(safe-area-inset-left),env(safe-area-inset-right),env(safe-area-inset-top),env(safe-area-inset-bottom))}
#hud{left:calc(var(--sa) * .8);right:calc(var(--sa) * .8)}
#menu .col{margin-left:var(--sa)}
#hRound{position:absolute;left:calc(3 * var(--vw));top:calc(2.5 * var(--vh));font:400 max(30px,calc(10 * var(--vh)))/1 Impact,"Arial Black",sans-serif;color:#b8160c;text-shadow:0 0 12px rgba(200,20,10,.6),0 2px 0 #300}
#hZone{position:absolute;left:calc(3.2 * var(--vw));top:calc(13.5 * var(--vh));font-size:max(11px,calc(2 * var(--vh)));letter-spacing:.2em;text-transform:uppercase;color:#c9bca6}
#hLeft{position:absolute;left:calc(3.2 * var(--vw));top:calc(17 * var(--vh));font-size:max(10px,calc(1.8 * var(--vh)));color:#998}
#hGold{position:absolute;right:calc(3 * var(--vw));top:calc(2.8 * var(--vh));font:700 max(18px,calc(4.4 * var(--vh)))/1 -apple-system,sans-serif;color:#ffd36a;display:flex;align-items:center;gap:calc(.6 * var(--vw))}
#hGold i{width:max(14px,calc(3 * var(--vh)));height:max(14px,calc(3 * var(--vh)));border-radius:50%;background:radial-gradient(circle at 35% 35%,#fff3b0,#e0a020 50%,#8a5a10);box-shadow:0 0 8px rgba(255,200,60,.6)}
#goldPops{position:absolute;right:calc(3 * var(--vw));top:calc(8 * var(--vh));display:flex;flex-direction:column;align-items:flex-end}
.gp{font:700 max(13px,calc(2.6 * var(--vh))) sans-serif;color:#ffe08a;animation:gp 1s forwards}.gp.neg{color:#ff7a6a}
@keyframes gp{0%{opacity:0;transform:translateX(10px)}15%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-12px)}}
#hLvl{position:absolute;left:50%;bottom:calc(1.2 * var(--vh));transform:translateX(-50%);width:calc(30 * var(--vw));text-align:center;font-size:max(10px,calc(1.7 * var(--vh)));color:#cbb}
#hLvl .xpb{width:100%;margin:calc(.4 * var(--vh)) 0 0}
#hHealth{position:absolute;left:calc(3.2 * var(--vw));top:calc(21 * var(--vh));display:flex;flex-direction:column;gap:calc(.8 * var(--vh))}
.pips{display:flex;gap:4px}.pip{width:max(14px,calc(3.2 * var(--vh)));height:max(8px,calc(1.6 * var(--vh)));background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);transform:skewX(-15deg)}
.pip.hp{background:linear-gradient(#e8e2d6,#a89e8e)}.pip.lost{background:rgba(160,20,10,.35)}
.pip.sh1{background:#d82a1a;box-shadow:0 0 8px #f33}.pip.sh2{background:#f0c020;box-shadow:0 0 8px #fd3}.pip.sh3{background:#30e070;box-shadow:0 0 8px #3f8}
#hPerks{display:flex;gap:6px;margin-top:calc(.4 * var(--vh))}#hPerks img{width:max(22px,calc(5 * var(--vh)));height:max(22px,calc(5 * var(--vh)));background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.2);border-radius:4px;padding:2px}
#hWeap{position:absolute;right:calc(3 * var(--vw));bottom:calc(4 * var(--vh));text-align:right}
#hWName{font-size:max(12px,calc(2.4 * var(--vh)));letter-spacing:.08em;color:#ddd;text-transform:uppercase}#hWName.up{color:#d9a0ff}
#hAmmo{font:700 max(26px,calc(7 * var(--vh)))/1 -apple-system,sans-serif;font-variant-numeric:tabular-nums}#hAmmo small{font-size:.45em;color:#bbb;font-weight:400}
#hAmmo.low{color:#ff6a4a}
#hReload{font-size:max(11px,calc(2 * var(--vh)));color:#ffb070;height:calc(2.4 * var(--vh))}
#hAA{font-size:max(9px,calc(1.6 * var(--vh)));color:#8c8;opacity:.8}
#cross{position:absolute;left:50%;top:50%;width:0;height:0}
#cross i{position:absolute;background:rgba(255,255,255,.85);box-shadow:0 0 2px #000}
#cross .h{width:9px;height:2px;top:-1px}#cross .v{width:2px;height:9px;left:-1px}
#cross .dot{width:3px;height:3px;left:-1.5px;top:-1.5px;border-radius:50%}
#hit{position:absolute;left:50%;top:50%;width:26px;height:26px;margin:-13px;opacity:0}
#hit i{position:absolute;width:9px;height:2px;background:#fff;left:8px;top:12px}
#hit.k i{background:#ff4a30}
#prompt{position:absolute;left:50%;bottom:calc(22 * var(--vh));transform:translateX(-50%);background:rgba(0,0,0,.55);padding:calc(1 * var(--vh)) calc(2 * var(--vw));border-left:3px solid #e0a040;font-size:max(13px,calc(2.6 * var(--vh)));white-space:nowrap;display:none}
#progress{position:absolute;left:50%;bottom:calc(30 * var(--vh));width:calc(22 * var(--vw));transform:translateX(-50%);height:6px;background:rgba(0,0,0,.6);display:none}#progress i{display:block;height:100%;background:#9cf}
#progLbl{position:absolute;left:50%;bottom:calc(32 * var(--vh));transform:translateX(-50%);font-size:max(12px,calc(2.2 * var(--vh)));color:#9cf}
#toasts{position:absolute;left:50%;top:calc(22 * var(--vh));transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:calc(.6 * var(--vh))}
.toast{background:rgba(0,0,0,.6);padding:calc(.8 * var(--vh)) calc(1.8 * var(--vw));font-size:max(13px,calc(2.5 * var(--vh)));border-radius:2px;animation:tst 2.6s forwards}.toast.big{font:400 max(20px,calc(5 * var(--vh))) Impact,sans-serif;letter-spacing:.06em;background:none;text-shadow:0 0 12px #000}
@keyframes tst{0%{opacity:0;transform:translateY(8px)}10%{opacity:1;transform:none}80%{opacity:1}100%{opacity:0}}
#roundBan{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column;opacity:0;transition:opacity .6s}
#roundBan b{font:400 max(40px,calc(16 * var(--vh)))/1 Impact,sans-serif;color:#b8160c;text-shadow:0 0 30px rgba(200,20,10,.7)}#roundBan span{font-size:max(14px,calc(3 * var(--vh)));letter-spacing:.5em;color:#ddd}
#bossBar{position:absolute;left:50%;top:calc(10 * var(--vh));transform:translateX(-50%);width:calc(44 * var(--vw));display:none;text-align:center}
#bossBar b{font:400 max(14px,calc(3 * var(--vh))) Impact,sans-serif;letter-spacing:.12em;color:#ff8a60}
#bossBar .bb{height:max(8px,calc(1.6 * var(--vh)));background:rgba(0,0,0,.6);border:1px solid #622;margin-top:calc(.5 * var(--vh))}#bossBar .bb i{display:block;height:100%;background:linear-gradient(90deg,#7a0a04,#f0401a);transition:width .15s}
#bossBar .weak{font-size:max(10px,calc(1.7 * var(--vh)));color:#fc9;margin-top:calc(.4 * var(--vh))}
#vig{position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 45%,rgba(140,0,0,.85) 100%);transition:opacity .25s}
#dirInd{position:absolute;left:50%;top:50%;width:calc(30 * var(--vh));height:calc(30 * var(--vh));margin:-calc(15 * var(--vh));pointer-events:none;opacity:0;transition:opacity .4s}
#dirInd i{position:absolute;left:50%;top:0;width:calc(6 * var(--vh));height:calc(2 * var(--vh));margin-left:-calc(3 * var(--vh));background:radial-gradient(ellipse at 50% 100%,rgba(255,30,10,.95),rgba(255,30,10,0) 70%)}
#flash{position:absolute;inset:0;pointer-events:none;opacity:0}
#shieldFx{position:absolute;inset:0;pointer-events:none;opacity:0;box-shadow:inset 0 0 calc(12 * var(--vh)) rgba(60,200,255,.8)}
#scope{position:absolute;inset:0;pointer-events:none;display:none;background:radial-gradient(circle at center,rgba(0,0,0,0) 0,rgba(0,0,0,0) calc(34 * var(--vh)),#000 calc(34.5 * var(--vh)))}
#scope:before,#scope:after{content:"";position:absolute;background:#000}
#scope:before{left:0;right:0;top:50%;height:2px;margin-top:-1px}#scope:after{top:0;bottom:0;left:50%;width:2px;margin-left:-1px}
#scope i{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:#f22;box-shadow:0 0 6px #f00}
#pauseB{position:absolute;left:50%;top:calc(1.5 * var(--vh));transform:translateX(-50%);width:max(30px,calc(6 * var(--vh)));height:max(30px,calc(6 * var(--vh)));pointer-events:auto;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.25);border-radius:50%;color:#fff;font:700 max(12px,calc(2.4 * var(--vh))) sans-serif;display:flex;align-items:center;justify-content:center;z-index:7}
#touch.kbd~#ui #hWeap{}
.tc #hWeap{right:auto;left:41%;bottom:calc(5 * var(--vh));transform:translateX(-50%);text-align:center}
.tc #hAmmo{font-size:max(22px,calc(6 * var(--vh)))}
#fps{position:absolute;left:calc(1 * var(--vw));bottom:calc(1 * var(--vh));font:11px monospace;color:#8f8}
#insta{position:absolute;left:50%;top:calc(19 * var(--vh));transform:translateX(-50%);color:#ff5a4a;font-weight:700;font-size:max(12px,calc(2.4 * var(--vh)));display:none}
/* Pause / Ende */
#pause,#over{background:rgba(0,0,0,.72);align-items:center;justify-content:center;flex-direction:column;gap:calc(1.6 * var(--vh))}
#pause .title,#over .title{font-size:max(30px,calc(10 * var(--vh)));margin-bottom:calc(2 * var(--vh))}
#over .stats{display:grid;grid-template-columns:repeat(3,auto);gap:calc(1 * var(--vh)) calc(4 * var(--vw));margin:calc(2 * var(--vh)) 0;font-size:max(13px,calc(2.6 * var(--vh)));color:#ddd;text-align:center}#over .stats b{display:block;font-size:2em;color:#ffb070}
#lvlUp{position:absolute;left:50%;top:calc(30 * var(--vh));transform:translateX(-50%);text-align:center;display:none}
#lvlUp b{font:400 max(26px,calc(7 * var(--vh))) Impact,sans-serif;color:#ffc060;text-shadow:0 0 20px rgba(255,160,40,.7)}#lvlUp div{font-size:max(12px,calc(2.4 * var(--vh)));color:#eee}
#achv{position:absolute;right:calc(3 * var(--vw));top:calc(20 * var(--vh));background:rgba(20,16,10,.9);border:1px solid #a07030;padding:calc(1 * var(--vh)) calc(1.4 * var(--vw));display:none;font-size:max(12px,calc(2.2 * var(--vh)))}#achv b{color:#ffc060;display:block}
/* Intro */
#introUI{background:transparent;pointer-events:auto}
#introTxt{position:absolute;left:0;right:0;bottom:calc(16 * var(--vh));text-align:center;font:italic 400 max(15px,calc(3.6 * var(--vh)))/1.4 Georgia,serif;color:#efe6d2;text-shadow:0 2px 8px #000;opacity:0;transition:opacity 1.2s;padding:0 calc(10 * var(--vw))}
#introBlack{position:absolute;inset:0;background:#000;transition:opacity 1.5s}
#skip{position:absolute;right:calc(3 * var(--vw));top:calc(3 * var(--vh));z-index:3}
.letter{position:absolute;left:0;right:0;height:calc(11 * var(--vh));background:#000}.letter.t{top:0}.letter.b{bottom:0}
/* Editor */
#editBar{position:absolute;left:50%;top:calc(2 * var(--vh));transform:translateX(-50%);display:none;flex-wrap:wrap;justify-content:center;row-gap:calc(1 * var(--vh));width:max-content;max-width:94%;gap:calc(1 * var(--vw));pointer-events:auto;background:rgba(0,0,0,.75);padding:calc(1 * var(--vh)) calc(1.4 * var(--vw));border:1px solid #555;align-items:center;font-size:max(12px,calc(2.2 * var(--vh)));z-index:8}
#touch.edit .tb{outline:2px dashed rgba(255,200,120,.8)}#touch.edit .tb.sel{outline:3px solid #ff8a3a;box-shadow:0 0 calc(3 * var(--vh)) rgba(255,130,50,.8)}
#editBar .grp{display:flex;align-items:center;gap:calc(.6 * var(--vw));padding:0 calc(.6 * var(--vw));border-left:1px solid #444}#editBar .grp b{color:#ffb070;min-width:calc(5 * var(--vw));text-align:center;font-variant-numeric:tabular-nums}#editBar .btn{padding:calc(.9 * var(--vh)) calc(1.4 * var(--vw));min-width:0;font-size:max(11px,calc(2.1 * var(--vh)))}#editBar #edSel{width:100%;text-align:center;color:#ffb070;font-weight:bold}#editBar.low{top:auto;bottom:calc(2 * var(--vh))}
#editBar .dis{opacity:.35;pointer-events:none}
#touch .tb{position:absolute;border-radius:50%;background:radial-gradient(circle at 50% 40%,rgba(60,50,45,.55),rgba(15,12,10,.55));border:2px solid rgba(255,240,220,.35);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#f4ead8;pointer-events:none;transition:transform .08s}
#touch .tb svg{width:46%;height:46%}#touch .tb span{font:700 max(8px,calc(1.5 * var(--vh))) sans-serif;letter-spacing:.06em;margin-top:2%}
#touch .tb.on{transform:scale(.9);background:radial-gradient(circle,rgba(200,70,40,.6),rgba(60,20,10,.6))}
#touch .tb-fire{border-color:rgba(255,120,80,.6)}
#touch .tb-use{display:none}#touch .tb-use.show,#touch.edit .tb-use{display:flex;border-color:rgba(255,210,120,.8);animation:pulse 1.4s infinite}
#touch .tb.hidden-btn{opacity:.25!important}
#touch.hide{display:none}
#touch.kbd .tb,#touch.kbd #joy{display:none!important}#touch.kbd.edit .tb{display:flex!important}
#joy{position:absolute;width:calc(24 * var(--vh));height:calc(24 * var(--vh));margin:-calc(12 * var(--vh)) 0 0 -calc(12 * var(--vh));border-radius:50%;border:2px solid rgba(255,255,255,.25);background:rgba(0,0,0,.18);display:none;pointer-events:none}
#joyKnob{position:absolute;left:50%;top:50%;width:calc(10 * var(--vh));height:calc(10 * var(--vh));border-radius:50%;background:rgba(240,230,210,.45);transform:translate(-50%,-50%)}
#rotHint{position:absolute;inset:0;display:none}
`;



export function initUI() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  ui.innerHTML = `
  <div id="load" class="scr on"><div class="title">DEAD GROUND</div><div class="bar"><i id="loadBar"></i></div><div id="tapStart">TIPPE ZUM STARTEN</div><div id="loadErr"></div></div>
  <div id="menu" class="scr"><div class="col"><div class="title">DEAD GROUND<small>ZOMBIE-ÜBERLEBEN</small></div>
    <button class="mb" id="bCont" style="display:none">Fortsetzen<small id="contInfo"></small></button>
    <button class="mb" id="bPlay">Spielen<small>Neues Spiel ab Runde 1</small></button>
    <button class="mb" id="bWeap">Waffen &amp; Skins</button>
    <button class="mb" id="bSet">Einstellungen</button>
    <button class="mb" id="bInfo">Spielinformationen</button>
    <button class="mb" id="bIntro">Intro ansehen</button>
  </div><div class="prof" id="prof"></div><div class="ver">Dead Ground · eigene Entwicklung · Credits im Info-Menü</div></div>
  <div id="panel" class="scr"></div>
  <div id="hud"><div id="hRound">1</div><div id="hZone"></div><div id="hLeft"></div><div id="hLvl"></div><div id="hGold"><i></i><span>0</span></div><div id="goldPops"></div>
    <div id="hHealth"><div class="pips" id="hShield"></div><div class="pips" id="hHp"></div><div id="hPerks"></div></div>
    <div id="hWeap"><div id="hAA"></div><div id="hWName"></div><div id="hAmmo"></div><div id="hReload"></div></div>
    <div id="cross"><i class="h"></i><i class="h"></i><i class="v"></i><i class="v"></i><i class="dot"></i></div><div id="hit"><i style="transform:rotate(45deg) translateX(8px)"></i><i style="transform:rotate(135deg) translateX(8px)"></i><i style="transform:rotate(225deg) translateX(8px)"></i><i style="transform:rotate(315deg) translateX(8px)"></i></div>
    <div id="prompt"></div><div id="progress"><i></i></div><div id="progLbl"></div><div id="toasts"></div><div id="roundBan"><b></b><span></span></div>
    <div id="bossBar"><b></b><div class="bb"><i></i></div><div class="weak">Schwachpunkt: leuchtende Stelle (3-facher Schaden)</div></div><div id="insta"></div>
    <div id="lvlUp"><b></b><div></div></div><div id="achv"></div><div id="fps"></div>
    <button id="pauseB">II</button></div>
  <div id="scope"><i></i></div><div id="vig"></div><div id="dirInd"><i></i></div><div id="shieldFx"></div><div id="flash"></div>
  <div id="pause" class="scr"><div class="title">PAUSE</div><button class="btn" id="pRes">Weiter</button><button class="btn alt" id="pSet">Einstellungen</button><button class="btn alt" id="pLay">Buttons anpassen</button><button class="btn alt" id="pQuit">Speichern &amp; Hauptmenü</button></div>
  <div id="over" class="scr"><div class="title">DU BIST GEFALLEN</div><div class="stats" id="overStats"></div><div style="display:flex;gap:calc(2 * var(--vw))"><button class="btn" id="oAgain">Nochmal</button><button class="btn alt" id="oMenu">Hauptmenü</button></div></div>
  <div id="introUI" class="scr"><div class="letter t"></div><div class="letter b"></div><div id="introBlack"></div><div id="introTxt"></div><button class="btn alt" id="skip">Überspringen ›</button></div>
  <div id="editBar"><span id="edSel">Button antippen &amp; ziehen</span><span class="grp ed1">Größe<button class="btn alt" id="edMinus">−</button><b id="edSz">–</b><button class="btn alt" id="edPlus">+</button></span><span class="grp ed1">Sichtbar<button class="btn alt" id="edAm">−</button><b id="edAl">–</b><button class="btn alt" id="edAp">+</button></span><span class="grp ed1"><button class="btn alt" id="edHide">Ein/Aus</button><button class="btn alt" id="edOne">Standard</button></span><span class="grp"><button class="btn alt" id="edReset">Alle zurücksetzen</button><button class="btn" id="edDone">Fertig</button></span></div>`;
  const tap = (el, fn) => { el.addEventListener('click', e => { e.stopPropagation(); G.sfx && G.sfx('tick', null, 0.5); fn(e); }); };
  tap($('#bPlay'), () => {
    const b = $('#bPlay');
    if (G.save.run && !b.dataset.sure) { b.dataset.sure = '1'; b.querySelector('small').textContent = 'Gespeicherten Lauf verwerfen? Nochmal tippen'; setTimeout(() => { delete b.dataset.sure; b.querySelector('small').textContent = 'Neues Spiel ab Runde 1'; }, 3500); return; }
    delete b.dataset.sure; b.querySelector('small').textContent = 'Neues Spiel ab Runde 1'; G.save.run = null; startGame(false);
  });
  tap($('#bCont'), () => startGame(true));
  tap($('#bSet'), () => settings('grafik', 'menu'));
  tap($('#bWeap'), () => weapons());
  tap($('#bInfo'), () => info());
  tap($('#bIntro'), () => { showScreen('intro'); mod.playIntro(true); });
  tap($('#pauseB'), () => pause(true));
  tap($('#pRes'), () => pause(false));
  tap($('#pSet'), () => settings('steuerung', 'pause'));
  tap($('#pLay'), () => layoutEditor(true));
  tap($('#pQuit'), () => { mod.quitRun(true); pauseOff(); toMenu(); });
  tap($('#oAgain'), () => { G.save.run = null; startGame(false); });
  tap($('#oMenu'), () => toMenu());
  tap($('#skip'), () => mod.skipIntro());
  const ed = f => () => { if (edSel) { f(edSel); edShow(); } };
  tap($('#edMinus'), ed(b => scaleBtn(b, 0.9))); tap($('#edPlus'), ed(b => scaleBtn(b, 1.1)));
  tap($('#edAm'), ed(b => alphaBtn(b, -0.1))); tap($('#edAp'), ed(b => alphaBtn(b, 0.1)));
  tap($('#edHide'), ed(b => { if (b !== 'fire') toggleHideBtn(b); else toast('Der Feuer-Button bleibt immer an'); })); tap($('#edOne'), ed(b => resetBtn(b)));
  tap($('#edReset'), () => { resetLayout(); edShow(); }); tap($('#edDone'), () => layoutEditor(false));
  $('#load').addEventListener('click', () => { if (G.loaded && G.world) { toMenu(); } });
  G.toMenu = toMenu;
  document.getElementById('touch').addEventListener('touchstart', () => { const b = lastEdited(); if (b) { edSel = b; edShow(); } }, { passive: true });
  G.ui = { toast, goldPop, prompt, progress, round, roundEnd, boss, hurt, shieldFlash, flash, perks, levelUp, achievement, pause, gameOver, hud: showHud, zone };
  G.hitmarker = hitmarker;
  // Am Handy nicht bei „blur“ pausieren: Wischgesten/Tipps am Bildschirmrand lösen das sonst aus. Pausiert wird nur, wenn die App wirklich verlassen wird.
  addEventListener('blur', () => { if (G.state === 'play' && !P_down() && !G.isMobile && !I.touch) pause(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && (G.state === 'play' || G.state === 'pause')) { if (G.state === 'play') pause(true); mod.saveRun && mod.saveRun(); } });
  addEventListener('pagehide', () => { if (G.state === 'play' || G.state === 'pause') mod.saveRun && mod.saveRun(); });
}
const P_down = () => false;
let edSel = null;
function edShow() {
  $('#edSel').textContent = edSel ? btnName(edSel) + (btnInfo(edSel).hide ? ' (aus)' : '') : 'Button antippen & ziehen';
  document.querySelectorAll('#editBar .ed1').forEach(e => e.classList.toggle('dis', !edSel));
  const bt = edSel && document.querySelector('.tb-' + edSel); $('#editBar').classList.toggle('low', !!bt && bt.getBoundingClientRect && (parseFloat(bt.style.top) < I.H * 0.42));
  if (edSel) { const i = btnInfo(edSel); $('#edSz').textContent = i.size + '%'; $('#edAl').textContent = i.alpha + '%'; } else { $('#edSz').textContent = $('#edAl').textContent = '–'; }
}
export function loadProgress(p) { const b = $('#loadBar'); if (b) b.style.width = (p * 100).toFixed(0) + '%'; if (p >= 1) { G.loaded = true; $('#load').classList.add('ready'); } }
export function showScreen(s) {
  for (const id of ['load', 'menu', 'panel', 'pause', 'over', 'introUI']) $('#' + id).classList.toggle('on', id === s || (s === 'intro' && id === 'introUI'));
  if (s === 'menu') refreshMenu();
  document.getElementById('touch').classList.toggle('hide', s !== 'play');
  ui.classList.toggle('panelOpen', s === 'panel'); // Einstellungen/Waffen: Spielanzeige ausblenden, damit nichts überlappt
}
function refreshMenu() {
  const s = G.save; $('#bCont').style.display = s.run ? '' : 'none'; if (s.run) $('#contInfo').textContent = 'Runde ' + s.run.round + ' · ' + s.run.gold + ' Gold';
  $('#prof').innerHTML = `Level <b>${s.level}</b><div class="xpb"><i style="width:${(s.xp / mod.xpNeed(s.level) * 100).toFixed(1)}%"></i></div><div style="margin-top:calc(1 * var(--vh));color:#998;font-size:.85em">Beste Runde ${s.bestRound} · ${s.kills} Kills</div>`;
}
export function toMenu() { G.state = 'menu'; showHud(false); showScreen('menu'); G.music && G.music('menu'); mod.menuCam && mod.menuCam(); }
function startGame(cont) {
  requestFS(); if (G.settings.gyro && G.settings.gyro !== 'aus') enableGyro();
  if (!cont && !G.save.introSeen) { G.afterIntro = () => { showScreen('play'); mod.startRun(false); }; showScreen('intro'); mod.playIntro(false); return; }
  showScreen('play'); mod.startRun(cont);
}
function requestFS() { try { const el = document.documentElement; if (!document.fullscreenElement && el.requestFullscreen && G.isMobile) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => { }); screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => { }); } catch (e) { } }

// ---------- Einstellungen ----------
function seg(key, opts, cb) { return `<div class="seg" data-k="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${G.settings[key] == v ? 'on' : ''}">${l}</button>`).join('')}</div>`; }
function slider(key, min, max, step, fmt = v => v) { return `<input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${G.settings[key]}"><span class="v" data-v="${key}">${fmt(G.settings[key])}</span>`; }
const pct = v => Math.round(v * 100) + ' %';
function gyroText() {
  if (G.settings.gyro === 'aus') return 'Aus';
  return { an: '✔ Aktiv', wartet: 'Wird verbunden …', aus: 'Tippe „Spielen“ zum Aktivieren', verweigert: '✖ Erlaubnis verweigert', fehlt: '✖ Kein Gyroskop', blockiert: '✖ Hier blockiert – als App vom Homescreen starten' }[I.gyroState] || '';
}
function settings(tab, from) {
  const P = $('#panel');
  const body = {
    grafik: `<div class="row"><label>Qualität</label>${seg('quality', [['niedrig', 'Niedrig'], ['hoch', 'Hoch'], ['ultra', 'Ultra']])}</div>
      <div class="row"><label>Sichtfeld</label>${slider('fov', 60, 95, 1, v => v + '°')}</div>
      <div class="row"><label>FPS anzeigen</label>${seg('showFps', [[false, 'Aus'], [true, 'An']])}</div>
      <div class="row" style="color:#998;font-size:.85em;border:none">Die Auflösung passt sich automatisch an, um 60 FPS zu halten.</div>`,
    steuerung: `<div class="row"><label><b>Buttons anpassen</b><div style="color:#998;font-size:.85em">Feuer, Nachladen, Zielen, Sprung und alle anderen: verschieben, Größe, Sichtbarkeit, ein-/ausblenden</div></label><button class="btn" id="sLay">Buttons anpassen</button></div>
      <div class="row"><label>Empfindlichkeit</label>${slider('sens', 0.3, 2.5, 0.05, v => (+v).toFixed(2))}</div>
      <div class="row"><label>Empfindlichkeit beim Zielen</label>${slider('adsSens', 0.3, 1.5, 0.05, v => (+v).toFixed(2))}</div>
      <div class="row"><label>Empfindlichkeit Zielfernrohr</label>${slider('scopeSens', 0.15, 1.2, 0.05, v => (+v).toFixed(2))}</div>
      <div class="row"><label>X-Achse umkehren</label>${seg('invertX', [[false, 'Nein'], [true, 'Ja']])}</div>
      <div class="row"><label>Y-Achse umkehren</label>${seg('invertY', [[false, 'Nein'], [true, 'Ja']])}</div>
      <div class="row"><label>Zielen-Button</label>${seg('adsMode', [['tippen', 'Tippen (an/aus)'], ['halten', 'Gedrückt halten']])}</div>
      <div class="row"><label>Auto-Feuer beim Zielen<div style="color:#998;font-size:.85em">„Bei Ziel“: schießt von selbst, sobald ein Zombie im Fadenkreuz ist</div></label>${seg('autoFire', [['aus', 'Aus'], ['ziel', 'Bei Ziel'], ['immer', 'Immer']])}</div>
      <div class="row"><label>Zielhilfe</label>${seg('aim', [['aus', 'Aus'], ['schwach', 'Schwach'], ['mittel', 'Mittel'], ['stark', 'Stark']])}</div>
      <div class="row"><label>Alle Buttons: Größe</label>${slider('btnScale', 0.6, 1.6, 0.05, pct)}</div>
      <div class="row"><label>Alle Buttons: Sichtbarkeit</label>${slider('btnAlpha', 0.2, 1, 0.05, pct)}</div>
      <div class="row"><label>Vibration</label>${seg('vibration', [[true, 'An'], [false, 'Aus']])}</div>
      <div class="row"><label>Schild voll nach Kills</label>${slider('shieldKills', 5, 20, 1)}</div>
`,
    gyro: `<div class="row"><label>Gyroskop</label>${seg('gyro', [['aus', 'Aus'], ['zielen', 'Nur beim Zielen'], ['immer', 'Immer']])}</div>
      <div class="row" style="border:none"><label>Status</label><span class="v" id="gyroSt" style="min-width:0">${gyroText()}</span></div>
      <div class="row"><label>Gyro-Empfindlichkeit</label>${slider('gyroSens', 0.2, 3, 0.05, v => (+v).toFixed(2))}</div>
      <div class="row"><label>Gyro beim Zielen</label>${slider('gyroAdsSens', 0.2, 2, 0.05, v => (+v).toFixed(2))}</div>
      <div class="row"><label>Gyro Zielfernrohr</label>${slider('gyroScopeSens', 0.1, 1.5, 0.05, v => (+v).toFixed(2))}</div>
      <div class="row"><label>Horizontal umkehren</label>${seg('gyroInvX', [[false, 'Nein'], [true, 'Ja']])}</div>
      <div class="row"><label>Vertikal umkehren</label>${seg('gyroInvY', [[false, 'Nein'], [true, 'Ja']])}</div>
      <div class="row" style="color:#998;font-size:.85em;border:none">„Immer“: Die Kamera folgt dem Handy in alle Richtungen – Handy nach links/rechts drehen oder nach oben/unten neigen, und du schaust dorthin. „Nur beim Zielen“: so nur, solange du zielst. Wischen funktioniert zusätzlich weiter. Mit der Empfindlichkeit über 1 drehst du dich weiter, als du das Handy drehst.</div>`,
    audio: `<div class="row"><label>Gesamtlautstärke</label>${slider('master', 0, 1, 0.05, pct)}</div><div class="row"><label>Musik</label>${slider('musicVol', 0, 1, 0.05, pct)}</div><div class="row"><label>Effekte</label>${slider('sfxVol', 0, 1, 0.05, pct)}</div>`,
  };
  P.innerHTML = `<div class="panel"><h2>EINSTELLUNGEN</h2><div class="tabs">${['grafik', 'steuerung', 'gyro', 'audio'].map(t => `<button class="tab ${t === tab ? 'on' : ''}" data-t="${t}">${{ grafik: 'Grafik', steuerung: 'Steuerung', gyro: 'Gyro', audio: 'Audio' }[t]}</button>`).join('')}</div><div class="pbody">${body[tab]}</div><div class="pfoot"><button class="btn alt" id="sDef">Standard</button><button class="btn" id="sBack">Zurück</button></div></div>`;
  showScreen('panel'); if (from === 'pause') $('#pause').classList.remove('on');
  P.querySelectorAll('.tab').forEach(b => b.onclick = () => settings(b.dataset.t, from));
  P.querySelectorAll('.seg').forEach(sg => sg.querySelectorAll('button').forEach(b => b.onclick = () => { let v = b.dataset.v; if (v === 'true') v = true; else if (v === 'false') v = false; G.settings[sg.dataset.k] = v; persist(); applySetting(sg.dataset.k);
    if (sg.dataset.k === 'gyro' && v !== 'aus') enableGyro().then(() => { settings(tab, from); setTimeout(() => { const e = $('#gyroSt'); if (e) e.textContent = gyroText(); }, 1700); });
    settings(tab, from); }));
  P.querySelectorAll('input[type=range]').forEach(r => r.oninput = () => { G.settings[r.dataset.k] = +r.value; const sp = P.querySelector(`[data-v="${r.dataset.k}"]`); if (sp) sp.textContent = (r.dataset.k === 'fov' ? r.value + '°' : /sens/i.test(r.dataset.k) ? (+r.value).toFixed(2) : r.dataset.k === 'shieldKills' ? r.value : pct(r.value)); applySetting(r.dataset.k); persist(); });
  $('#sBack').onclick = () => { if (from === 'pause') { showScreen('play'); $('#pause').classList.add('on'); } else showScreen('menu'); };
  $('#sDef').onclick = () => { const keep = G.settings.layout; Object.assign(G.settings, DEFAULT_SETTINGS, { layout: keep }); persist(); ['quality', 'master', 'fov', 'btnScale'].forEach(applySetting); settings(tab, from); };
  const sl = $('#sLay'); if (sl) sl.onclick = () => { if (from !== 'pause') { $('#panel').classList.remove('on'); G.editFromMenu = true; } layoutEditor(true); };
}
function applySetting(k) {
  if (k === 'quality') G.applyQuality && G.applyQuality();
  if (k === 'master' || k === 'musicVol' || k === 'sfxVol') mod.setVolumes && mod.setVolumes();
  if (k === 'fov' && G.camera) { G.camera.fov = G.settings.fov; G.camera.updateProjectionMatrix(); }
  if (k === 'btnScale' || k === 'btnAlpha') placeButtons();
}
function layoutEditor(on) {
  setEditMode(on); $('#editBar').style.display = on ? 'flex' : 'none'; edSel = null; selectBtn(null); edShow();
  document.getElementById('touch').classList.toggle('hide', !on && G.state !== 'play');
  if (on) { $('#pause').classList.remove('on'); $('#panel').classList.remove('on'); $('#menu').classList.remove('on'); G.prevState = G.state; G.state = G.state === 'menu' ? 'menu' : 'pause'; }
  else { persist(); if (G.editFromMenu) { G.editFromMenu = false; showScreen('menu'); settings('steuerung', 'menu'); } else { $('#pause').classList.add('on'); } }
}

// ---------- Waffen & Skins ----------
function weapons(sel) {
  const { WDEF, SKINS } = mod; const ids = Object.keys(WDEF); sel = sel || G.uiWeapon || ids[0]; G.uiWeapon = sel;
  const d = WDEF[sel]; const skinSel = G.save.skin[sel] || 'militaer';
  const bar = (v, m) => `<div class="statb"><i style="width:${clamp(v / m * 100, 4, 100)}%"></i></div>`;
  const dmg = d.dmg * (d.pellets || 1), rpm = d.rpm;
  const P = $('#panel');
  P.innerHTML = `<div class="panel wpanel"><h2>WAFFEN &amp; SKINS</h2><div class="pbody"><div class="split"><div class="l"><div class="grid">${ids.map(id => `<div class="card ${id === sel ? 'sel' : ''}" data-w="${id}"><b>${WDEF[id].name}</b><div class="s">${WDEF[id].cls}${WDEF[id].price ? ' · Wand: ' + WDEF[id].price + ' G' : id === 'pistole' ? ' · Startwaffe' : id === 'blitz' ? ' · Kiste/Labor' : WDEF[id].wonder ? ' · Kiste' : ' · Nachschubkiste'}</div></div>`).join('')}</div>
    <h3 style="margin:calc(2.4 * var(--vh)) 0 calc(1 * var(--vh));color:#ffb070;font-size:max(14px,calc(2.8 * var(--vh)))">Skin für ${d.name}</h3><div class="grid">${SKINS.map(k => { const lock = G.save.level < k.lvl; return `<div class="card ${k.id === skinSel ? 'sel' : ''} ${lock ? 'lock' : ''}" data-s="${k.id}"><b>${k.name}</b><div class="s">${lock ? 'Ab Level ' + k.lvl : 'Freigeschaltet'}</div>${lock ? '<span class="lk">🔒</span>' : ''}</div>`; }).join('')}</div></div>
    <div class="r"><div style="flex:1"></div><b style="font-size:1.3em">${d.name}</b><div style="color:#c9a;margin-bottom:calc(1 * var(--vh))">${d.cls} · Verstärkt: ${d.up}</div>
    Schaden ${Math.round(dmg)}${d.pellets ? ' (' + d.pellets + ' Schrot)' : ''}${bar(dmg, 1500)}Feuerrate ${rpm}/min${bar(rpm, 750)}Magazin ${d.mag} / ${d.res}${bar(d.mag, 100)}Genauigkeit${bar(1 - d.spread * 10, 1)}Nachladen ${d.reload}s${bar(5 - d.reload, 5)}
    </div></div></div><div class="pfoot"><button class="btn" id="wBack">Zurück</button></div></div>`;
  showScreen('panel');
  G.preview = { id: sel, skin: skinSel };
  P.querySelectorAll('[data-w]').forEach(c => c.onclick = () => weapons(c.dataset.w));
  P.querySelectorAll('[data-s]').forEach(c => c.onclick = () => { const k = SKINS.find(x => x.id === c.dataset.s); if (G.save.level < k.lvl) { toast('Skin ab Level ' + k.lvl); return; } G.save.skin[sel] = k.id; persist(); mod.clearVMCache && mod.clearVMCache(); weapons(sel); });
  $('#wBack').onclick = () => { G.preview = null; showScreen('menu'); };
}
// ---------- Infos ----------
function info() {
  const { PERKS, LEVEL_UNLOCKS, ACHIEVEMENTS } = mod; const P = $('#panel');
  P.innerHTML = `<div class="panel"><h2>SPIELINFORMATIONEN</h2><div class="pbody info">
  <h3>Ziel</h3><p>Überlebe endlose Runden gegen die Untoten. Runde 1–5 sind leichter, danach wird es von Runde zu Runde härter.</p>
  <h3>Gold</h3><p>Jeder Treffer bringt <b>10 Gold</b> (einmal pro Zombie und Schuss), jeder Kill <b>60 Gold</b> zusätzlich. Gold wird nie verdoppelt. Damit öffnest du Türen, kaufst Waffen, Perks, die Nachschubkiste (950 G) und den Verstärker (5000 G).</p>
  <h3>Gesundheit</h3><p>Ohne Perk hältst du 3 Treffer aus. Nach ein paar Sekunden ohne Treffer erholst du dich. Schaden trifft immer zuerst den Schild, dann die Gesundheit.</p>
  <h3>Perks</h3>${Object.values(PERKS).map(p => `<p><b style="color:#${new THREE.Color(p.col).getHexString()}">${p.name}</b> – ${p.name === 'Wiederbelebung' ? 'ab 500' : p.price} G: ${p.desc}</p>`).join('')}<p>Es gibt kein Perk-Limit.</p>
  <h3>Strom & Geheimlabor</h3><p>Starte die drei Generatoren in Kaserne, Schlachtfeld und Kirche (Aktion gedrückt halten). Dann öffnet sich die Tresortür im Bunker: dort warten der Verstärker und die Werkbank des Blitzwerfers.</p>
  <h3>Steuerung (Touch)</h3><p>Links: Joystick (zweimal tippen oder ganz nach vorne = Sprinten). Rechts wischen: Umsehen. Feuer-Taste gedrückt halten und wischen = schießen und zielen gleichzeitig. Alle Tasten lassen sich unter Einstellungen → Steuerung verschieben, vergrößern und ausblenden.</p>
  <h3>Steuerung (Tastatur)</h3><p>WASD Laufen · Maus Umsehen · Linksklick Feuer · Rechtsklick Zielen · Shift Sprint · Leertaste Springen · R Nachladen · Q Wechseln · E Aktion · V Messer · Esc Pause</p>
  <h3>Level-Freischaltungen</h3>${LEVEL_UNLOCKS.map(u => `<p>Level ${u.lvl}: ${u.text} ${G.save.level >= u.lvl ? '✔' : ''}</p>`).join('')}<p>Skins werden ebenfalls über Level freigeschaltet (siehe Waffen &amp; Skins).</p>
  <h3>Erfolge</h3>${ACHIEVEMENTS.map(a => `<p>${G.save.achievements[a[0]] ? '🏆' : '▫️'} <b>${a[1]}</b> – ${a[2]}</p>`).join('')}
  <h3>Credits</h3><p>Programmierung, Waffenmodelle, Klänge und Musik: eigens für dieses Spiel erstellt. Zombie-Figuren und Animationen: <b>Mixamo</b> (Adobe). P08 Luger: „Low-Poly P08 Luger“ von <b>TastyTony</b> (sketchfab.com/TastyTony), Lizenz CC-BY 4.0. MP-40: „WW2 German MP40“ von <b>Tactical_Gamer</b> (sketchfab.com/Tactical_Beard), CC-BY 4.0. Strahlenpistole: „Retro ray-gun“ von <b>Daniel Santalla</b> (sketchfab.com/danielsantalla), CC-BY 4.0. Frostkanone: „Steampunk Raygun“ von <b>Jacob_Schrader</b> (sketchfab.com/Jacob_Schrader), CC-BY 4.0. Texturen, Himmel-HDRI und Requisiten (inkl. Pistole und Repetiergewehr): <b>Poly Haven</b> (CC0) – u. a. von Mateusz Sadek, James Ray Cock, Ulan Cabanilla, Rob Tuytel, Jenelle van Heerden. 3D-Engine: three.js (MIT).</p>
  </div><div class="pfoot"><button class="btn" id="iBack">Zurück</button></div></div>`;
  showScreen('panel'); $('#iBack').onclick = () => showScreen('menu');
}

// ---------- HUD ----------
function showHud(on) { $('#hud').classList.toggle('on', on); document.getElementById('touch').classList.toggle('hide', !on); if (!on) { $('#bossBar').style.display = 'none'; $('#scope').style.display = 'none'; $('#vig').style.opacity = 0; } }
function toast(t, col, big) { const e = document.createElement('div'); e.className = 'toast' + (big ? ' big' : ''); e.textContent = t; if (col) e.style.color = col; $('#toasts').appendChild(e); setTimeout(() => e.remove(), 2700); while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove(); }
let gpAcc = 0, gpT = 0;
function goldPop(n) { const box = $('#goldPops'); const e = document.createElement('div'); e.className = 'gp' + (n < 0 ? ' neg' : ''); e.textContent = (n > 0 ? '+' : '') + n; box.appendChild(e); setTimeout(() => e.remove(), 1000); while (box.children.length > 5) box.firstChild.remove(); }
let promptTxt = '';
function prompt(t, col) { const p = $('#prompt'); if (t !== promptTxt) { promptTxt = t; p.textContent = t; p.style.display = t ? 'block' : 'none'; p.style.borderLeftColor = col ? '#' + new THREE.Color(col).getHexString() : '#e0a040'; } }
function progress(k, lbl) { const p = $('#progress'); p.style.display = k > 0 ? 'block' : 'none'; p.firstChild.style.width = (k * 100) + '%'; $('#progLbl').textContent = k > 0 ? (lbl || '') : ''; }
function round(n, boss) { const b = $('#roundBan'); b.querySelector('b').textContent = n; b.querySelector('span').textContent = boss ? 'ETWAS GROSSES ERWACHT' : 'RUNDE'; b.style.opacity = 1; setTimeout(() => b.style.opacity = 0, 3200); }
function roundEnd(n) { toast('Runde ' + n + ' überstanden', '#ddd'); }
let bossRef = null;
function boss(z) { bossRef = z; $('#bossBar').style.display = 'block'; $('#bossBar b').textContent = z.boss.name.toUpperCase(); }
let vigT = 0, dirT = 0;
function hurt(k, from) { vigT = 1; $('#vig').style.opacity = 0.5 + (1 - k) * 0.5; if (from && G.camera) { const dx = from.x - G.camera.position.x, dz = from.z - G.camera.position.z; const a = Math.atan2(dx, -dz) + G.camera.rotation.y; $('#dirInd').style.transform = `rotate(${a}rad)`; $('#dirInd').style.opacity = 1; dirT = 1; } }
function shieldFlash() { const e = $('#shieldFx'); e.style.transition = 'none'; e.style.opacity = 1; requestAnimationFrame(() => { e.style.transition = 'opacity .6s'; e.style.opacity = 0; }); }
function flash(col, a) { const e = $('#flash'); e.style.background = col; e.style.transition = 'none'; e.style.opacity = a; requestAnimationFrame(() => { e.style.transition = 'opacity 1.2s'; e.style.opacity = 0; }); }
function perks() { const r = mod.GAME.run; const box = $('#hPerks'); if (!r) { box.innerHTML = ''; return; } box.innerHTML = Object.keys(mod.PERKS).filter(k => r.perks[k]).map(k => `<img src="${mod.perkIconURL(k)}" alt="">`).join(''); }
function levelUp(l, un) { const e = $('#lvlUp'); e.querySelector('b').textContent = 'LEVEL ' + l; e.querySelector('div').innerHTML = un.length ? 'Freigeschaltet: ' + un.join(', ') : ''; e.style.display = 'block'; clearTimeout(e._t); e._t = setTimeout(() => e.style.display = 'none', 3200); }
function achievement(n, d) { const e = $('#achv'); e.innerHTML = `<b>🏆 ${n}</b>${d}`; e.style.display = 'block'; clearTimeout(e._t); e._t = setTimeout(() => e.style.display = 'none', 3500); }
function zone(n) { toast('Neuer Bereich: ' + n, '#cdb'); }
let hitT = 0;
function hitmarker(head) { const h = $('#hit'); h.classList.toggle('k', !!head); h.style.opacity = 1; hitT = 0.15; G.sfx && G.sfx('hitmarker', null, 0.35); }
export function pause(on) {
  if (on && G.state !== 'play') return;
  if (on) { G.state = 'pause'; releaseAll(); $('#pause').classList.add('on'); document.exitPointerLock && document.exitPointerLock(); }
  else { G.state = 'play'; $('#pause').classList.remove('on'); }
}
function pauseOff() { $('#pause').classList.remove('on'); }
function gameOver(s) {
  showHud(false); const m = Math.floor(s.time / 60), sec = Math.floor(s.time % 60);
  $('#overStats').innerHTML = `<div><b>${s.round}</b>Runde</div><div><b>${s.kills}</b>Kills</div><div><b>${s.heads}</b>Kopfschüsse</div><div><b>${m}:${String(sec).padStart(2, '0')}</b>Zeit</div><div><b>+${s.xp}</b>XP</div><div><b>${s.level}</b>Level</div>`;
  showScreen('over'); document.exitPointerLock && document.exitPointerLock();
}

// ---------- je Bild ----------
let last = {};
export function updateUI(dt) {
  const kb = !I.touch && !G.isMobile; if (last.kb !== kb) { last.kb = kb; document.getElementById('touch').classList.toggle('kbd', kb); ui.classList.toggle('tc', !kb); }
  if (G.state === 'play' || G.state === 'pause') {
    const h = G.hud, w = G.hudW;
    if (h) {
      if (last.round !== h.round) { $('#hRound').textContent = h.round; last.round = h.round; }
      if (last.zone !== h.zone) { $('#hZone').textContent = h.zone; last.zone = h.zone; }
      const lt = h.left > 0 ? 'Zombies übrig: ' + h.left : ''; if (last.left !== lt) { $('#hLeft').textContent = lt; last.left = lt; }
      if (last.gold !== h.gold) { $('#hGold span').textContent = h.gold.toLocaleString('de-DE'); last.gold = h.gold; }
      const hk = h.hp + '/' + h.maxHp + '/' + h.shield;
      if (last.hk !== hk) { last.hk = hk; $('#hHp').innerHTML = Array.from({ length: h.maxHp }, (_, i) => `<div class="pip ${i < h.hp ? 'hp' : 'lost'}"></div>`).join(''); $('#hShield').innerHTML = h.shield >= 0 ? Array.from({ length: 3 }, (_, i) => `<div class="pip ${i < h.shield ? 'sh' + h.shield : ''}"></div>`).join('') : ''; }
      const lv = h.level + '/' + h.xp; if (last.lv !== lv) { last.lv = lv; $('#hLvl').innerHTML = `Level ${h.level}<div class="xpb"><i style="width:${(h.xp / h.xpNeed * 100).toFixed(1)}%"></i></div>`; }
      const ins = h.insta > 0 ? 'SOFORT-TOD ' + Math.ceil(h.insta) + 's' : ''; if (last.ins !== ins) { last.ins = ins; $('#insta').textContent = ins; $('#insta').style.display = ins ? 'block' : 'none'; }
    }
    if (w) {
      if (last.wn !== w.name) { $('#hWName').textContent = w.name; $('#hWName').classList.toggle('up', w.up); last.wn = w.name; }
      const am = w.mag + '|' + w.res; if (last.am !== am) { last.am = am; $('#hAmmo').innerHTML = `${w.mag}<small> / ${w.res}</small>`; $('#hAmmo').classList.toggle('low', w.mag <= Math.ceil(w.magMax * 0.25)); }
      const rl = w.reloading ? 'NACHLADEN ' + Math.round(w.reloadK * 100) + '%' : (w.mag === 0 && w.res === 0 ? 'KEINE MUNITION' : w.mag <= Math.ceil(w.magMax * 0.25) ? 'NACHLADEN!' : ''); if (last.rl !== rl) { last.rl = rl; $('#hReload').textContent = rl; }
      const aa = G.settings.aim !== 'aus' ? 'Zielhilfe: ' + G.settings.aim + (w.aa ? ' ●' : '') : ''; if (last.aa !== aa) { last.aa = aa; $('#hAA').textContent = aa; }
    }
    // Fadenkreuz
    const sp = mod.WS ? (1 - mod.WS.adsK) : 1; const gap = 6 + sp * (10 + (mod.WS?.burst || 0) * 4);
    const cr = $('#cross'); if (last.gap !== Math.round(gap) || last.cv !== (sp > 0.2)) { last.gap = Math.round(gap); last.cv = sp > 0.2; const i = cr.children; i[0].style.left = (-gap - 9) + 'px'; i[1].style.left = gap + 'px'; i[2].style.top = (-gap - 9) + 'px'; i[3].style.top = gap + 'px'; cr.style.opacity = sp > 0.2 ? 1 : 0; }
    hitT -= dt; if (hitT <= 0) $('#hit').style.opacity = 0;
    // Boss
    if (bossRef) { if (!bossRef.alive) { bossRef = null; $('#bossBar').style.display = 'none'; } else $('#bossBar .bb i').style.width = (bossRef.hp / bossRef.maxHp * 100).toFixed(1) + '%'; }
    vigT -= dt * 0.8; if (vigT <= 0 && last.vig !== 0) { $('#vig').style.opacity = 0; last.vig = 0; } else if (vigT > 0) last.vig = 1;
    const hpLow = h && h.hp < h.maxHp && h.hp <= 1; if (hpLow && vigT <= 0) $('#vig').style.opacity = 0.35 + Math.sin(G.t * 4) * 0.15;
    dirT -= dt; if (dirT <= 0) $('#dirInd').style.opacity = 0;
    $('#scope').style.display = G.scopeK > 0.95 ? 'block' : 'none';
    if (G.settings.showFps) { $('#fps').textContent = Math.round(G.fps) + ' FPS · ' + (G.dynScale * 100).toFixed(0) + '%'; } else if (last.fps !== 0) { $('#fps').textContent = ''; last.fps = 0; }
  }
}
export { toast };
