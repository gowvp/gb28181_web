import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { chromium } from "playwright";

const out = process.env.SIM_UI_ARTIFACTS || "/tmp/owl-simulator-ui-evidence";
const webURL = process.env.SIM_UI_WEB_URL || "http://127.0.0.1:18394/web/developer/simulator";
const standaloneHTML = process.env.SIM_UI_STANDALONE_HTML;
if (!standaloneHTML) throw Error("SIM_UI_STANDALONE_HTML must reference candidate cmd/simulator/index.html");
mkdirSync(out, { recursive: true });
const localServer = "127.0.0.1:15060", localPlatform = "34010000002000000001", externalServer = "example.test:5060", externalPlatform = "34020000002000000001";
const fixture = () => ({
  Config: { Server: localServer, Platform: localPlatform, Device: "34010000001110000001", Transport: "UDP", Version: "2022", Password: "" },
  Local: true, DefaultServer: localServer, DefaultPlatform: localPlatform,
  Version:"fixture", HasPassword: true, Running: false, Registered: false, Source: "fixture.mp4", Streams: 0,
  Channels: [{ ID: "34010000001320000001", Name: "实验通道", Online: true }], Log: [],
  position: { longitude: 117.23, latitude: 31.86, speed: 0, direction: 0, altitude: 30 },
  basic: { name: "模拟设备", expiration: 3600, heartbeat_interval: 60, heartbeat_count: 3 },
  subscriptions: [],
  ptz: [{ channel_id: "34010000001320000001", pan: 12, tilt: -3, zoom: 4, pan_speed: 2, tilt_speed: 1, zoom_speed: 0, presets: [{ id: 1, name: "门口", pan: 12, tilt: -3, zoom: 4 }], cruise: [{ id: 1, name: "巡航1", points: [1, 2], speed: 1, stay_time: 5 }], home: { enabled: 1, reset_time: 30, preset_index: 1 }, active_cruise: 1 }],
});
function mock(state, calls, path, input={}, standalone=false) {
  calls.push({path,input});
  if(path==="/config"||path==="/save"||(standalone&&path==="/start")) {
    const nextServer= input.Local===true?localServer:input.Server||state.Config.Server;
    const nextPlatform= input.Local===true?localPlatform:input.Platform||state.Config.Platform;
    if (nextServer!==state.Config.Server||nextPlatform!==state.Config.Platform) state.HasPassword = !!input.Password;
    else if ("Password" in input) state.HasPassword = !!input.Password;
    if ("Local" in input) state.Local=input.Local;
    state.Config={...state.Config,Server:nextServer,Platform:nextPlatform,Device:input.Device||state.Config.Device,Password:""};
  }
  if(path==="/start"){state.Running=true;state.Registered=false;state.Log=["REGISTER sent"];setTimeout(()=>{state.Registered=true;state.Log=["REGISTER 200 OK"];state.subscriptions=[{kind:"MobilePosition",target:state.Config.Device,expires_at:"2030-01-01T00:00:00Z"}]},450)}
  if(path==="/stop"){state.Running=false;state.Registered=false;state.subscriptions=[]}
  if(path==="/position"){state.position=input;}
  if(path==="/transport")state.Config.Transport=input.Transport;
  if(path==="/version")state.Config.Version=input.Version;
  return structuredClone(state);
}
const wait = (ms) => new Promise(r=>setTimeout(r,ms));
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"});
const tests=[];
try {
  const state=fixture(),calls=[];
  const page = await browser.newPage({viewport:{width:1440,height:1000},locale:"zh-CN"});
  await page.addInitScript(()=>{localStorage.setItem("GOWVP_TOKEN","synthetic-fixture-token");localStorage.setItem("i18nextLng","zh-CN")});
  await page.route((url)=>url.origin===new URL(webURL).origin&&url.pathname.startsWith("/api/"), async route=>{
    const req=route.request(),path=new URL(req.url()).pathname;
    if(path.startsWith("/api/simulator")){
      const suffix=path.slice("/api/simulator".length)||"/state";
      const data=req.method()==="GET"?{}:req.postDataJSON()||{};
      return route.fulfill({json:mock(state,calls,suffix,data)});
    }
    return route.fulfill({json:{}});
  });
  page.on("pageerror",e=>console.warn("browser page error",e.message));
  await page.goto(webURL,{waitUntil:"domcontentloaded"});
  const server=page.getByLabel("平台地址和端口"), platform=page.getByLabel("平台国标编号"), password=page.getByLabel("注册密码");
  await server.waitFor({state:"visible",timeout:60000});await page.waitForFunction(()=>document.querySelector('input[id$="Server"]')?.value==="127.0.0.1:15060");
  assert.equal(await server.getAttribute("readonly"),"");
  await page.getByText("外部",{exact:true}).click();
  await server.fill(externalServer);await platform.fill(externalPlatform);
  assert.equal(await password.getAttribute("placeholder"),"请输入注册密码");
  await wait(2250);assert.equal(await server.inputValue(),externalServer);
  await page.getByRole("button",{name:"保存配置"}).click();
  await page.waitForFunction(()=>document.querySelector('input[id$="Server"]')?.value==="example.test:5060");
  await wait(200);assert.deepEqual(calls.filter(c=>c.path==="/config").at(-1).input,{Local:false,Server:externalServer,Platform:externalPlatform,Device:state.Config.Device});
  await page.screenshot({path:out+"/web-external.png",fullPage:true});
  await page.getByRole("button",{name:"注册设备"}).click();
  await page.getByText("已注册",{exact:true}).waitFor({timeout:9000});
  assert.equal(await server.isDisabled(),true);
  await page.getByText("已订阅",{exact:true}).waitFor({timeout:9000});
  const lon=page.getByLabel("经度",{exact:true});await lon.fill("118.123456");await wait(2300);assert.equal(await lon.inputValue(),"118.123456");
  await page.getByRole("button",{name:"更新位置"}).click();await wait(200);
  assert.equal(calls.filter(c=>c.path==="/position").at(-1).input.longitude,118.123456);
  await page.locator("details").filter({hasText:"云台"}).locator("summary").click();
  assert.match(await page.locator("details[open]").innerText(),/门口/);
  await page.screenshot({path:out+"/web-running.png",fullPage:true});
  await page.getByRole("button",{name:"注销并停止"}).click();await page.getByText("未注册",{exact:true}).waitFor();
  await page.getByText("本机",{exact:true}).click();assert.equal(await server.inputValue(),localServer);
  await page.getByRole("button",{name:"保存配置"}).click();
  await wait(200);assert.equal(calls.filter(c=>c.path==="/config").at(-1).input.Local,true);
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:out+"/web-mobile.png",fullPage:true});
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2);assert.equal(overflow,false);
  tests.push("Web: real /web/developer/simulator route, local/external, dirty poll, save/start/stop, registration state, position, subscription/PTZ, mobile fit");
  await page.close();
  const state2=fixture(),calls2=[];
  let server2;
  try {
    server2=createServer((req,res)=>{
      if(req.method==="GET"){res.setHeader("content-type","text/html; charset=utf-8");res.end(readFileSync(standaloneHTML));return}
      let body="";req.on("data",d=>body+=d);req.on("end",()=>{
        res.setHeader("content-type","application/json");
        res.end(JSON.stringify(mock(state2,calls2,req.url,JSON.parse(body||"{}"),true)));
      });
    });
    await new Promise(r=>server2.listen(0,"127.0.0.1",r));
    const p=await browser.newPage({viewport:{width:1120,height:780},locale:"zh-CN"});
    await p.goto("http://127.0.0.1:"+server2.address().port+"/");
    const host=p.getByLabel("平台地址和端口");await p.waitForFunction(()=>document.querySelector('[name=Server]').value==="127.0.0.1:15060");
    assert.equal(await p.getByLabel("注册密码").inputValue(),"");
    await host.fill(externalServer);await p.getByLabel("平台国标编号").fill(externalPlatform);await wait(1200);assert.equal(await host.inputValue(),externalServer);
    assert.equal(await p.getByLabel("注册密码").getAttribute("placeholder"),"请输入注册密码");
    await p.getByRole("button",{name:"保存配置"}).click();await wait(200);
    assert.equal(calls2.filter(c=>c.path==="/save").at(-1).input.Server,externalServer);
    assert.equal(calls2.filter(c=>c.path==="/save").at(-1).input.Password,"");
    await p.getByRole("button",{name:"注册设备"}).click();await p.locator("#reg").filter({hasText:"已注册"}).waitFor({timeout:5000});
    assert.equal(await host.isDisabled(),true);
    const lon2=p.getByLabel("经度",{exact:true});await lon2.fill("118.123456");await wait(1200);assert.equal(await lon2.inputValue(),"118.123456");
    await p.getByRole("button",{name:"更新位置"}).click();await wait(200);
    assert.equal(calls2.filter(c=>c.path==="/position").at(-1).input.longitude,118.123456);
    await p.locator("details.ptz summary").click();assert.match(await p.locator("details[open]").innerText(),/门口/);
    await p.screenshot({path:out+"/standalone-running.png",fullPage:true});
    await p.getByRole("button",{name:"注销并停止"}).click();await p.locator("#reg").filter({hasText:"未注册"}).waitFor();
    assert.equal(await host.isDisabled(),false);
    tests.push("Standalone: actual embedded HTML entry with deterministic API fixture; no password echo, external save, start/stop lock, dirty position, real state details");
    await p.close();
  } finally {if(server2)await new Promise(r=>server2.close(r))}
  console.log(JSON.stringify({mode:"UI browser with deterministic API fixture, not actual SIP end-to-end",tests},null,2));
} finally {await browser.close()}
