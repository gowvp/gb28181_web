import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
function load(post){
 const code=ts.transpileModule(readFileSync(new URL("../app/service/api/device-recording/device-recording.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};
 vm.runInNewContext(code,{exports,require:id=>{if(id==="~/service/config/http")return{POST:post,GET:()=>{throw Error("unexpected GET")}};throw Error(id)}});
 return exports.ControlDevicePlayback;
}
test("回放控制只向同通道 control 端点发送带会话身份的INFO请求",async()=>{
 const calls=[];const control=load(async(...args)=>{calls.push(args);return{data:{session:"dialog-fixture",stream:"stream_playback",paused:false,speed:1}}});
 for(const params of [{action:"pause"},{action:"resume"},{action:"speed",speed:2},{action:"seek",position:42}]){
  const payload={...params,session:"dialog-fixture"};const result=await control("ch-fixture",payload);
  assert.equal(result.data.stream,"stream_playback");
  assert.deepEqual(calls.at(-1),["/channels/ch-fixture/playback/control",payload,undefined,15000]);
 }
 assert.equal(calls.length,4);
});
test("失败直接向界面传播，不自动重启或回退旧控制方式",async()=>{
 let count=0;const error=new Error("SIP INFO rejected");
 const control=load(async()=>{count++;throw error});
 await assert.rejects(control("ch",{action:"pause",session:"old-dialog"}),e=>e===error);
 assert.equal(count,1);
});
