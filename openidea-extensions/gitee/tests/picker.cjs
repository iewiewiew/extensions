const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");

async function setup(t) {
  const browser = await chromium.launch({ channel:process.env.CHROME_CHANNEL });
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:340,height:540}});
  page.setDefaultTimeout(2500);
  await page.addInitScript(() => {
    window.loads = [];
    window.openidea = {
      onMessage(fn) { window.reply = res => fn(JSON.stringify(res)); },
      postMessage(text) {
        const msg = JSON.parse(text);
        const send = data => queueMicrotask(() => reply({...msg, ...data}));
        if (msg.op === "token-status") send({configured:true});
        if (msg.op === "repositories") {
          if (msg.page === 1) send({repositories:[{name:"team/demo"}],next:true});
          else window.finishPage = () => send({repositories:[{name:"team/second"}],next:false});
        }
        if (msg.op === "load") {
          loads.push(msg);
          const data = {target:msg.repository, selection:msg.repository, defaultTarget:"", rows:[]};
          if (window.hold) window.finishLoad = () => send(data);
          else send(data);
        }
      }
    };
  });
  await page.goto(pathToFileURL(resolve(__dirname,"../web/index.html")).href);
  await page.click("#refs");
  await page.click("#pick");
  await page.waitForSelector("#repository-select button");
  return page;
}

test("分页返回时保留正在点击的仓库按钮",async t => {
  const page = await setup(t);
  await page.click("#more-repositories");
  await page.locator("#repository-select button").first().hover();
  await page.mouse.down();
  await page.evaluate(() => finishPage());
  await page.mouse.up();
  await page.waitForFunction(() => loads.at(-1).repository === "team/demo" && !document.querySelector("#refresh").disabled);
});

test("切换时即使之前的加载没有返回也能选择仓库，迟到的结果不会覆盖选择",async t => {
  const page = await setup(t);
  await page.click("#cancel-pick");
  await page.evaluate(() => window.hold=true);
  await page.click("#refresh");
  await page.evaluate(() => window.hold=false);
  await page.click("#pick");
  await page.click("#repository-select button");
  await page.waitForFunction(() => loads.at(-1).repository === "team/demo" && !document.querySelector("#refresh").disabled);
  await page.evaluate(() => finishLoad());
  assert.equal(await page.textContent("#pick"),"team/demo");
});

test("仓库图标可打开弹窗，授权列表失效后重新选择同一仓库可以恢复",async t => {
  const page = await setup(t);
  await page.evaluate(() => window.hold=true);
  await page.click("#repository-select button");
  await page.evaluate(() => {
    window.hold=false;
    const request=loads.at(-1);
    reply({...request, selection:request.repository, target:"", expiredSelection:true, rows:[],error:"仓库列表已更新"});
  });
  await page.click("#pick svg");
  await page.fill("#search","demo");
  await page.press("#search","Enter");
  await page.waitForFunction(() => loads.filter(m => m.repository === "team/demo").length === 2);
  assert.equal(await page.textContent("#pick"),"team/demo");
});
