const form = document.querySelector('#generatorForm');
const promptInput = document.querySelector('#prompt');
const durationInput = document.querySelector('#duration');
const ratioInput = document.querySelector('#ratio');
const generateButton = document.querySelector('#generateButton');
const canvas = document.querySelector('#canvas');
const video = document.querySelector('#video');
const status = document.querySelector('#status');
const progressBar = document.querySelector('#progressBar');
const download = document.querySelector('#download');

let currentUrl = '';

form.addEventListener('submit', async event => {
  event.preventDefault();
  generateButton.disabled = true;
  download.hidden = true;
  video.hidden = true;
  canvas.hidden = false;
  status.textContent = 'Making your video…';
  progressBar.style.width = '0%';
  if (currentUrl) URL.revokeObjectURL(currentUrl);

  try {
    const result = await window.FreeVideoGenerator.generate({
      canvas,
      prompt: promptInput.value,
      duration: Number(durationInput.value),
      ratio: ratioInput.value,
      onProgress(progress) {
        progressBar.style.width = `${Math.round(progress * 100)}%`;
      },
    });

    currentUrl = URL.createObjectURL(result.blob);
    video.src = currentUrl;
    video.hidden = false;
    canvas.hidden = true;
    download.href = currentUrl;
    download.download = `free-video.${result.type.includes('mp4') ? 'mp4' : 'webm'}`;
    download.hidden = false;
    status.textContent = `Done! ${result.plan.subject} ${result.plan.action} · ${(result.blob.size / 1024 / 1024).toFixed(1)} MB`;
    await video.play().catch(() => {});
  } catch (error) {
    status.textContent = error.message || 'Video generation failed. Try Chrome.';
  } finally {
    generateButton.disabled = false;
  }
});
