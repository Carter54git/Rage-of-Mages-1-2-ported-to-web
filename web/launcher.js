import "./audio.js";
import { attachPointerLock } from "./pointer.js";
import { mount, openProfile } from "./fs.js";

const launcher = document.querySelector("#launcher");
const buttons = [...document.querySelectorAll("[data-edition]")];
const loading = document.querySelector("#loading");
const progress = document.querySelector("#progress");
const status = document.querySelector("#status");
const display = document.querySelector("#display");
const footer = document.querySelector("footer");

display.value = localStorage.getItem("againrom-display") === "classic" ? "classic" : "adaptive";
display.onchange = () => localStorage.setItem("againrom-display", display.value);

async function response(url) {
  const result = await fetch(url);
  if (!result.ok) throw new Error(`${url} (HTTP ${result.status})`);
  return result;
}

let editionsRequest;
function editions() {
  editionsRequest ??= response("editions.json").then(result => result.json()).catch(error => {
    editionsRequest = undefined;
    throw error;
  });
  return editionsRequest;
}

function report(message, fraction) {
  loading.hidden = false;
  status.textContent = message;
  if (fraction === undefined) progress.removeAttribute("value");
  else progress.value = fraction;
}

async function hostedFiles(edition, catalog) {
  const root = "game-data/" + edition + "/";
  const manifestResponse = await fetch(root + "manifest.json");
  if (manifestResponse.status === 404) throw new Error("Файлы игры отсутствуют на сервере.");
  if (!manifestResponse.ok) throw new Error("Asset manifest: HTTP " + manifestResponse.status);
  const manifest = await manifestResponse.json();
  const allowed = new Set([...catalog.required, ...catalog.optional]);
  const files = manifest.files.filter(file => allowed.has(file.name));
  const names = new Set(files.map(file => file.name));
  const missing = catalog.required.filter(name => !names.has(name));
  if (missing.length) throw new Error("Отсутствуют файлы: " + missing.join(", "));
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const assets = new Map();
  let completed = 0;
  for (const { name, size } of files) {
    const label = "Загрузка " + name;
    report(label, completed / total);
    const file = await response(root + name);
    let loaded = 0;
    const blob = await new Response(file.body.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        loaded += chunk.byteLength;
        report(label, Math.min(1, (completed + loaded) / total));
        controller.enqueue(chunk);
      },
    }))).blob();
    if (blob.size !== size) throw new Error("Неполный файл: " + name);
    assets.set(name, blob);
    completed += size;
  }
  return assets;
}

async function play(edition) {
  againromAudio.unlock().catch(error => console.error("Web Audio", error));
  for (const control of [...buttons, display]) control.disabled = true;
  let runtimeStarted = false;
  let profile;
  let canvasObserver;
  let detachPointerLock;
  try {
    await navigator.locks.request("againrom-" + edition, { ifAvailable: true }, async lock => {
      if (!lock) throw new Error("Эта игра уже открыта в другой вкладке.");
      report("Подготовка " + edition + "…");
      const catalog = await editions();
      const assets = await hostedFiles(edition, catalog[edition]);
      report("Запуск AgainROM…");
      const go = new Go();
      go.argv = ["againrom", "-assets", "/game", "-saves", "/profile/saves", "-window"];
      go.env.HOME = "/profile";
      go.env.AGAINROM_DISPLAY = display.value;
      profile = await openProfile(edition);
      const wasm = await response("againrom.wasm");
      const type = wasm.headers.get("content-type")?.split(";")[0].trim();
      const { instance } = type === "application/wasm"
        ? await WebAssembly.instantiateStreaming(wasm, go.importObject)
        : await WebAssembly.instantiate(await wasm.arrayBuffer(), go.importObject);
      await mount(assets, profile);
      let exitCode = 0;
      go.exit = code => { exitCode = code; };
      canvasObserver = new MutationObserver(() => {
        const canvas = document.querySelector("canvas");
        if (!canvas) return;
        canvasObserver.disconnect();
        detachPointerLock = attachPointerLock(canvas);
        launcher.hidden = true;
        footer.hidden = true;
        document.body.classList.add("running", display.value);
      });
      canvasObserver.observe(document.body, { childList: true, subtree: true });
      runtimeStarted = true;
      await go.run(instance);
      if (exitCode !== 0) throw new Error("The engine exited with code " + exitCode + ".");
      report("Игра завершена.", 1);
    });
  } catch (error) {
    console.error(error);
    report(error.message, 0);
  } finally {
    canvasObserver?.disconnect();
    detachPointerLock?.();
    profile?.close();
    if (runtimeStarted) {
      document.querySelectorAll("canvas").forEach(canvas => canvas.remove());
      document.body.className = "";
      launcher.hidden = false;
      footer.hidden = false;
      for (const button of buttons) {
        button.disabled = false;
        button.onclick = () => location.reload();
      }
    } else {
      for (const control of [...buttons, display]) control.disabled = false;
    }
  }
}

for (const button of buttons) button.onclick = () => play(button.dataset.edition);
