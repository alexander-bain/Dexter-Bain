# Free Video Maker

A browser-only prompt-to-video generator. It records animated Canvas scenes with `MediaRecorder`, so it needs no paid API, server, account, or uploaded data.

The generator is also available as a small browser API:

```js
const result = await window.FreeVideoGenerator.generate({
  canvas: document.querySelector('canvas'),
  prompt: 'A spaceship flies through a purple galaxy',
  duration: 6,
  ratio: 'landscape',
  onProgress(progress) {
    console.log(progress);
  },
});

const videoUrl = URL.createObjectURL(result.blob);
```

Chrome is recommended. The output is MP4 when the browser supports MP4 recording and WebM otherwise.
