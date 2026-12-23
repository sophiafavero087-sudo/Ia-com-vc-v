
const chooseVideo = document.getElementById("chooseVideo");
const videoFile = document.getElementById("videoFile");
const preview = document.getElementById("preview");
const fileInfo = document.getElementById("fileInfo");
const cuts = document.getElementById("cuts");
const generate = document.getElementById("generate");
const progressBox = document.getElementById("progressBox");
const barFill = document.getElementById("barFill");
const statusText = document.getElementById("status");
const downloadArea = document.getElementById("downloadArea");

let selectedFile = null;
let videoDuration = 0;
let selectedCut = 0;
let ffmpeg = null;
let processing = false;

chooseVideo.addEventListener("click", () => {
  videoFile.click();
});

videoFile.addEventListener("change", () => {
  const file = videoFile.files?.[0];
  if (!file) return;

  if (!file.type.startsWith("video/")) {
    alert("Selecione um arquivo de vídeo.");
    return;
  }

  selectedFile = file;
  preview.src = URL.createObjectURL(file);
  preview.hidden = false;
  fileInfo.textContent = "Vídeo: " + file.name;

  generate.disabled = true;
  downloadArea.innerHTML = "";
  cuts.innerHTML = "<p>Carregando informações do vídeo...</p>";

  preview.onloadedmetadata = () => {
    videoDuration = preview.duration;

    if (!Number.isFinite(videoDuration) || videoDuration < 10) {
      cuts.innerHTML = "<p>O vídeo precisa ter pelo menos 10 segundos.</p>";
      selectedFile = null;
      return;
    }

    if (videoDuration > 600) {
      cuts.innerHTML = "<p>O vídeo ultrapassa o limite de 10 minutos.</p>";
      selectedFile = null;
      return;
    }

    createCuts();
    generate.disabled = false;
    generate.textContent = "GERAR CORTE VERTICAL";
  };

  preview.onerror = () => {
    fileInfo.textContent = "Não foi possível abrir a prévia do vídeo.";
  };
});

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);

  return String(minutes).padStart(2, "0") + ":" +
    String(secs).padStart(2, "0");
}

function createCuts() {
  cuts.innerHTML = "";
  const segment = videoDuration / 10;

  for (let i = 0; i < 10; i++) {
    const button = document.createElement("button");

    button.type = "button";
    button.textContent =
      "CORTE " + (i + 1) + " • " +
      formatTime(i * segment) + " – " +
      formatTime((i + 1) * segment);

    button.addEventListener("click", () => {
      selectedCut = i;
      updateCutButtons();
    });

    cuts.appendChild(button);
  }

  updateCutButtons();
}

function updateCutButtons() {
  [...cuts.querySelectorAll("button")].forEach((button, index) => {
    button.style.border = index === selectedCut
      ? "2px solid #e53950"
      : "1px solid #777";

    button.style.fontWeight =
      index === selectedCut ? "bold" : "normal";
  });
}

async function loadEngine() {
  if (ffmpeg) return;

  statusText.textContent = "Carregando motor de edição...";

  if (!window.FFmpegWASM?.FFmpeg) {
    throw new Error(
      "Biblioteca FFmpeg não encontrada. Confira o carregamento no index.html."
    );
  }

  const { FFmpeg } = window.FFmpegWASM;
  ffmpeg = new FFmpeg();

  ffmpeg.on("log", ({ message }) => {
    console.log("FFmpeg:", message);
  });

  ffmpeg.on("progress", ({ progress }) => {
    const percent = Math.max(
      0,
      Math.min(100, Math.round(progress * 100))
    );

    barFill.style.width = percent + "%";
    statusText.textContent = "Processando: " + percent + "%";
  });

  const coreBase =
    "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd";

  const ffmpegBase =
    "https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/umd";

  statusText.textContent = "Baixando arquivos do motor...";

  const [coreResponse, wasmResponse, workerResponse] =
    await Promise.all([
      fetch(coreBase + "/ffmpeg-core.js"),
      fetch(coreBase + "/ffmpeg-core.wasm"),
      fetch(ffmpegBase + "/814.ffmpeg.js")
    ]);

  if (!coreResponse.ok) {
    throw new Error("Não foi possível baixar ffmpeg-core.js.");
  }

  if (!wasmResponse.ok) {
    throw new Error("Não foi possível baixar ffmpeg-core.wasm.");
  }

  if (!workerResponse.ok) {
    throw new Error("Não foi possível baixar o Worker 814.ffmpeg.js.");
  }

  const coreBlob = await coreResponse.blob();
  const wasmBlob = await wasmResponse.blob();
  const workerBlob = await workerResponse.blob();

  const coreURL = URL.createObjectURL(
    new Blob([coreBlob], { type: "text/javascript" })
  );

  const wasmURL = URL.createObjectURL(wasmBlob);

  const classWorkerURL = URL.createObjectURL(
    new Blob([workerBlob], { type: "text/javascript" })
  );

  try {
    await ffmpeg.load({
      coreURL,
      wasmURL,
      classWorkerURL
    });

    statusText.textContent = "Motor de edição carregado!";
  } catch (error) {
    ffmpeg = null;
    throw error;
  }
}

generate.addEventListener("click", async () => {
  if (!selectedFile || processing) return;

  processing = true;
  generate.disabled = true;
  progressBox.hidden = false;
  barFill.style.width = "0%";
  downloadArea.innerHTML = "";

  try {
    await loadEngine();

    statusText.textContent = "Preparando vídeo...";

    const inputName = "video_original.mp4";
    const outputName = "corte_vertical.mp4";

    await ffmpeg.writeFile(
      inputName,
      new Uint8Array(await selectedFile.arrayBuffer())
    );

    const segment = videoDuration / 10;
    const start = selectedCut * segment;

    statusText.textContent = "Gerando seu corte...";

    const result = await ffmpeg.exec([
      "-ss", String(start),
      "-i", inputName,
      "-t", String(segment),
      "-vf",
      "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280",
      "-c:v", "libx264",
      "-preset", "ultrafast",
      "-crf", "28",
      "-c:a", "aac",
      "-b:a", "128k",
      "-movflags", "+faststart",
      outputName
    ]);

    if (result !== 0) {
      throw new Error("FFmpeg encerrou com código " + result);
    }

    const data = await ffmpeg.readFile(outputName);

    if (!data || data.length === 0) {
      throw new Error("O arquivo de corte foi gerado vazio.");
    }

    const blob = new Blob([data], {
      type: "video/mp4"
    });

    const downloadURL = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = downloadURL;
    link.download = "corte-ai-v4.mp4";
    link.textContent = "⬇ BAIXAR MEU CORTE MP4";
    link.className = "primary";

    downloadArea.appendChild(link);

    barFill.style.width = "100%";
    statusText.textContent = "Corte concluído! Seu vídeo está pronto.";

  } catch (error) {
    console.error("ERRO COMPLETO DO CORTE:", error);

    statusText.textContent =
      "ERRO: " + (error.message || String(error));

    alert(
      "ERRO REAL DO CORTE:\n\n" +
      (error.stack || error.message || String(error))
    );

  } finally {
    processing = false;
    generate.disabled = false;
  }
});
