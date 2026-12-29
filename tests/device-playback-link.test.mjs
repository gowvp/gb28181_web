import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const exports={};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../app/pages/device-recording/playback-link.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,URL});
const normalize=exports.devicePlaybackLink,base="https://owl.example/web/device-recording/detail";
test("完整WebRTC链接不再重复拼scheme",()=>assert.equal(normalize("webrtc://owl.example/proxy/sms?stream=ch_playback",base),"webrtc://owl.example/proxy/sms?stream=ch_playback"));
test("相对地址与HTTP(S)地址统一成播放器WebRTC信令链接",()=>{
 assert.equal(normalize("/proxy/sms?stream=ch_playback",base),"webrtc://owl.example/proxy/sms?stream=ch_playback");
 assert.equal(normalize("https://owl.example/proxy/sms",base),"webrtc://owl.example/proxy/sms");
 assert.equal(normalize("//owl.example/proxy/sms",base),"webrtc://owl.example/proxy/sms");
});
test("缺少/未知协议不冒充有效回放链接",()=>{
 assert.equal(normalize(undefined,base),"");
 assert.equal(normalize("webrtc:webrtc://owl.example",base),"");
 assert.equal(normalize("javascript:alert(1)",base),"");
});
