const form = document.querySelector('#generatorForm');
const promptInput = document.querySelector('#prompt');
const captionInput = document.querySelector('#caption');
const durationInput = document.querySelector('#duration');
const ratioInput = document.querySelector('#ratio');
const generateButton = document.querySelector('#generateButton');
const canvas = document.querySelector('#canvas');
const video = document.querySelector('#video');
const emptyHint = document.querySelector('#emptyHint');
const status = document.querySelector('#status');
const resultLabel = document.querySelector('#resultLabel');
const progressBar = document.querySelector('#progressBar');
const download = document.querySelector('#download');
const promptCount = document.querySelector('#promptCount');
const captionCount = document.querySelector('#captionCount');
const storageKey = 'free-video-maker-draft-v1';

let currentUrl = '';
let hasResult = false;

const shapeNames = {
  landscape: 'Wide',
  square: 'Square',
  portrait: 'Tall',
};

function formatSize(bytes) {
  if (bytes < 1024) return `${Math.max(1, bytes)} bytes`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function safeName(text) {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'scene';
}

function draftCaption() {
  return captionInput.value.trim() || promptInput.value.trim();
}

function updateCounts() {
  promptCount.textContent = `${promptInput.value.length} of 220`;
  captionCount.textContent = `${captionInput.value.length} of 120`;
}

function saveDraft() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      prompt: promptInput.value,
      caption: captionInput.value,
      duration: durationInput.value,
      ratio: ratioInput.value,
    }));
  } catch {}
}

function restoreDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (!draft) return;
    promptInput.value = String(draft.prompt || '').slice(0, 220);
    captionInput.value = String(draft.caption || '').slice(0, 120);
    if (['4', '6', '8'].includes(String(draft.duration))) durationInput.value = String(draft.duration);
    if (shapeNames[draft.ratio]) ratioInput.value = draft.ratio;
  } catch {}
}

function showDraftPreview() {
  if (hasResult || !promptInput.value.trim()) return;
  emptyHint.hidden = true;
  canvas.hidden = false;
  window.FreeVideoGenerator.preview(canvas, promptInput.value.trim(), ratioInput.value, .5, draftCaption());
  canvas.setAttribute('aria-label', `${shapeNames[ratioInput.value]} draft animation preview`);
}

function noteDraftChanged() {
  updateCounts();
  saveDraft();
  promptInput.setCustomValidity('');
  if (hasResult) {
    status.textContent = 'Edits ready. Make video to update the result.';
  } else {
    showDraftPreview();
  }
}

restoreDraft();
updateCounts();
showDraftPreview();

[promptInput, captionInput, durationInput, ratioInput].forEach(control => {
  control.addEventListener('input', noteDraftChanged);
  control.addEventListener('change', noteDraftChanged);
});

document.querySelectorAll('.example').forEach(button => {
  button.addEventListener('click', () => {
    promptInput.value = button.dataset.prompt;
    captionInput.value = button.dataset.caption;
    noteDraftChanged();
    promptInput.focus();
  });
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const prompt = promptInput.value.trim();
  if (!prompt) {
    promptInput.setCustomValidity('Describe a scene before making the video.');
    promptInput.reportValidity();
    promptInput.focus();
    status.textContent = 'Please describe a scene.';
    return;
  }
  promptInput.setCustomValidity('');
  const caption = draftCaption();
  const ratio = ratioInput.value;
  const shape = shapeNames[ratio];
  const duration = Number(durationInput.value);

  generateButton.disabled = true;
  emptyHint.hidden = true;
  video.hidden = true;
  canvas.hidden = false;
  status.textContent = `Making your ${shape} video…`;
  progressBar.style.width = '0%';
  if (currentUrl) URL.revokeObjectURL(currentUrl);

  try {
    const result = await window.FreeVideoGenerator.generate({
      canvas,
      prompt,
      caption,
      duration,
      ratio,
      onProgress(progress) {
        progressBar.style.width = `${Math.round(progress * 100)}%`;
      },
    });

    currentUrl = URL.createObjectURL(result.blob);
    const extension = result.type.includes('mp4') ? 'mp4' : 'webm';
    const size = formatSize(result.blob.size);
    const sceneName = `${result.plan.colorName} ${result.plan.subject}`;
    video.src = currentUrl;
    video.setAttribute('aria-label', `${shape} ${sceneName} preview`);
    video.hidden = false;
    canvas.hidden = true;
    download.href = currentUrl;
    download.download = `${safeName(sceneName)}-${ratio}.${extension}`;
    download.textContent = `Download ${extension.toUpperCase()} · ${size}`;
    download.setAttribute('aria-label', `Download ${shape} ${sceneName} video, ${extension.toUpperCase()}, ${size}`);
    download.hidden = false;
    resultLabel.textContent = `${shape} · ${duration} seconds · ${sceneName} · ${size}`;
    resultLabel.hidden = false;
    status.textContent = 'Video finished.';
    hasResult = true;
    await video.play().catch(() => {});
  } catch (error) {
    status.textContent = error.message || 'Video generation failed. Try Chrome.';
  } finally {
    generateButton.disabled = false;
  }
});

window.FreeVideoApp = { formatSize, safeName };
