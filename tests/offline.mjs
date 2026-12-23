import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { test } from "node:test";

const origin = "https://writing.example";
const listeners = {};
const removed = [];
const cached = [];
const worker = readFileSync("scripts/offline-worker.js", "utf8");
runInNewContext(worker, {
  CACHE_NAME: "ecriture-shell-new",
  FILES: ["/index.html", "/assets/topics.json"],
  URL,
  self: {location:{origin}, clients:{claim(){}}, addEventListener:(event,fn)=>{listeners[event]=fn;}},
  caches: {
    keys:async()=>["ecriture-shell-old","other-app","ecriture-shell-new"],
    delete:async key=>removed.push(key),
    match:async key=>{cached.push(key);return new Response("offline");},
  },
});
test("Offline worker matches only static assets and root navigation", async () => {
  const send = (path,options={}) => {
    let response;
    listeners.fetch({
      request:{url:new URL(path,origin).href,method:"GET",mode:"navigate",headers:new Headers(),...options},
      respondWith(value){response=value;},
    });
    return response;
  };
  assert.equal(await (await send("/")).text(),"offline");
  await send("/assets/topics.json");
  for (const path of ["/api/gemini","/api/evaluate?id=1","/?code=private","https://other.example/index.html","/unknown"])
    assert.equal(send(path),undefined);
  assert.equal(send("/",{method:"POST"}),undefined);
  assert.equal(send("/index.html",{headers:new Headers({Authorization:"test"})}),undefined);
  assert.deepEqual(cached,["/index.html","/assets/topics.json"]);
});
test("Updating the app preserves unrelated caches", async () => {
  let done;
  listeners.activate({waitUntil(value){done=value;}});
  await done;
  assert.deepEqual(removed,["ecriture-shell-old"]);
});
